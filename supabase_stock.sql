-- 재고·출고 테이블 (1단계) : Supabase > SQL Editor 에서 실행. 여러 번 실행해도 안전
-- 원칙: 쓰기는 service_role(실행.bat·xlwings), 읽기는 로그인한 사람(웹페이지)

-- 1) 출고(outbound_raw) 확장: 화주사 열 + 조회용 인덱스
alter table public.outbound_raw add column if not exists shipper text not null default '목우촌';
create index if not exists outbound_raw_date_shipper on public.outbound_raw (out_date, shipper);
create index if not exists outbound_raw_item_code   on public.outbound_raw (item_code);

-- replace_outbound: shipper 도 받도록 (안 보내면 '목우촌')
create or replace function public.replace_outbound(rows jsonb)
returns integer language plpgsql as $$
declare n integer;
begin
  delete from public.outbound_raw o
   where o.tracking_no in (
     select r.tracking_no from jsonb_populate_recordset(null::public.outbound_raw, rows) r);

  insert into public.outbound_raw
         (tracking_no, line_no, order_id, out_date, channel, receiver, item_name, item_code, qty, paid_amount, shipper)
  select  tracking_no, line_no, order_id, out_date, channel, receiver, item_name, item_code, qty, paid_amount,
          coalesce(shipper, '목우촌')
    from jsonb_populate_recordset(null::public.outbound_raw, rows);

  get diagnostics n = row_count;
  return n;
end; $$;
revoke all on function public.replace_outbound(jsonb) from public, anon, authenticated;
grant execute on function public.replace_outbound(jsonb) to service_role;

-- 2) 상품 마스터: 화주사+상품코드 1행
create table if not exists public.items (
  shipper    text not null,
  item_code  text not null,
  item_name  text,
  barcode    text,
  box_qty    integer,            -- 입수 (1박스당 낱개)
  temp_zone  text,               -- 상온/냉장/냉동
  active     boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (shipper, item_code)
);

-- 3) 로케이션재고 일별 스냅샷 (OMS 로케이션재고 엑셀 = 그날 상태)
create table if not exists public.stock_snapshot (
  id          bigint generated always as identity primary key,
  snap_date   date not null,
  shipper     text not null,
  item_code   text not null,
  item_name   text,
  location    text,
  lot_no      text,
  expire_date date,
  qty         integer not null default 0,   -- 재고수량 (전체)
  extra       jsonb not null default '{}',   -- 엑셀의 나머지 열 (열이 바뀌어도 안 깨짐)
  loaded_at   timestamptz not null default now()
);
alter table public.stock_snapshot add column if not exists avail_qty integer not null default 0;  -- 가용수량 (출고 가능)
create index if not exists stock_snapshot_day  on public.stock_snapshot (snap_date, shipper);
create index if not exists stock_snapshot_item on public.stock_snapshot (shipper, item_code);

-- 같은 날·같은 화주사는 통째로 교체 (한 트랜잭션: 실패하면 기존 그대로)
create or replace function public.replace_stock(p_date date, p_shipper text, rows jsonb)
returns integer language plpgsql as $$
declare n integer;
begin
  delete from public.stock_snapshot where snap_date = p_date and shipper = p_shipper;
  insert into public.stock_snapshot
         (snap_date, shipper, item_code, item_name, location, lot_no, expire_date, qty, avail_qty, extra)
  select p_date, p_shipper, r.item_code, r.item_name, r.location, r.lot_no, r.expire_date,
         coalesce(r.qty, 0), coalesce(r.avail_qty, 0), coalesce(r.extra, '{}')
    from jsonb_populate_recordset(null::public.stock_snapshot, rows) r
   where coalesce(r.item_code, '') <> '';
  get diagnostics n = row_count;
  return n;
end; $$;
revoke all on function public.replace_stock(date, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_stock(date, text, jsonb) to service_role;

-- 4) 권한: 로그인한 사람 읽기만, 쓰기는 service_role
alter table public.items          enable row level security;
alter table public.stock_snapshot enable row level security;
drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated using (true);
drop policy if exists stock_read on public.stock_snapshot;
create policy stock_read on public.stock_snapshot for select to authenticated using (true);
revoke all on public.items, public.stock_snapshot from anon;
grant select on public.items, public.stock_snapshot to authenticated;
grant select, insert, update, delete on public.items, public.stock_snapshot to service_role;

-- 5) 엑셀·웹에서 바로 읽는 뷰 (권한은 원본 테이블을 따름)
-- 화주사별 최신 재고 (상품 합계)
create or replace view public.v_stock_latest with (security_invoker = true) as
select s.shipper, s.snap_date, s.item_code,
       coalesce(i.item_name, max(s.item_name)) as item_name,
       sum(s.qty) as qty, min(s.expire_date) as nearest_expire,
       sum(s.avail_qty) as avail_qty
  from public.stock_snapshot s
  left join public.items i on i.shipper = s.shipper and i.item_code = s.item_code
 where s.snap_date = (select max(snap_date) from public.stock_snapshot x where x.shipper = s.shipper)
 group by s.shipper, s.snap_date, s.item_code, i.item_name;

-- 일자·화주사·상품별 출고 합계
create or replace view public.v_outbound_daily with (security_invoker = true) as
select out_date, shipper, item_code, item_name,
       sum(qty) as qty, count(distinct tracking_no) as parcels
  from public.outbound_raw
 group by out_date, shipper, item_code, item_name;

grant select on public.v_stock_latest, public.v_outbound_daily to authenticated, service_role;

