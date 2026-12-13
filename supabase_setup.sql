-- Supabase > SQL Editor 에서 한 번 실행 (여러 번 실행해도 안전)

-- 1) 결제 금액 열 + 권한
alter table public.outbound_raw add column if not exists paid_amount numeric;
alter table public.outbound_raw add column if not exists item_code text;   -- 상품코드 (클레임 품목코드용)
grant select, insert, update, delete on public.outbound_raw to service_role;
grant usage, select on all sequences in schema public to service_role;  -- id 자동번호용

-- 2) 송장 단위 '지우고 다시 넣기'를 한 번에 처리하는 함수
--    함수 안은 하나의 트랜잭션: 중간에 실패하면 지운 것도 전부 취소되어 기존 데이터가 그대로 남음
create or replace function public.replace_outbound(rows jsonb)
returns integer
language plpgsql
as $$
declare
  n integer;
begin
  delete from public.outbound_raw o
   where o.tracking_no in (
     select r.tracking_no from jsonb_populate_recordset(null::public.outbound_raw, rows) r);

  insert into public.outbound_raw
         (tracking_no, line_no, order_id, out_date, channel, receiver, item_name, item_code, qty, paid_amount)
  select  tracking_no, line_no, order_id, out_date, channel, receiver, item_name, item_code, qty, paid_amount
    from jsonb_populate_recordset(null::public.outbound_raw, rows);

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.replace_outbound(jsonb) from public, anon, authenticated;
grant execute on function public.replace_outbound(jsonb) to service_role;

-- 웹페이지 송장 조회용: 로그인한 사람만 읽기 (쓰기는 실행.bat 의 service_role 만)
alter table public.outbound_raw enable row level security;
drop policy if exists outbound_read on public.outbound_raw;
create policy outbound_read on public.outbound_raw for select to authenticated using (true);
revoke all on public.outbound_raw from anon;
grant select on public.outbound_raw to authenticated;
create index if not exists outbound_raw_tracking_no on public.outbound_raw (tracking_no);

-- 3) 웹페이지(docs/index.html) 데이터 저장용: 클레임·입고·차량출고 등 모든 화면 데이터
create table if not exists public.docs (
  col text not null,          -- 예: claims, inbound, uploads/abc/parts
  id  text not null,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
alter table public.docs enable row level security;
-- 로그인한 사람만 읽고 쓰기 (anon 키만으로는 아무것도 못 봄)
drop policy if exists docs_auth on public.docs;
create policy docs_auth on public.docs for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.docs to authenticated;

create or replace function public.doc_update(p_col text, p_id text, p_patch jsonb)
returns void language sql security invoker as $$
  update public.docs set data = data || p_patch, updated_at = now()
   where col = p_col and id = p_id;
$$;
grant execute on function public.doc_update(text, text, jsonb) to authenticated;

-- 실시간 공유 (다른 PC에서 바꾸면 바로 반영)
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;
