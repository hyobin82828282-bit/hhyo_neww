-- Supabase > SQL Editor 에서 한 번 실행 (여러 번 실행해도 안전)

-- 1) 결제 금액 열 + 권한
alter table public.outbound_raw add column if not exists paid_amount numeric;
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
         (tracking_no, line_no, order_id, out_date, channel, receiver, item_name, qty, paid_amount)
  select  tracking_no, line_no, order_id, out_date, channel, receiver, item_name, qty, paid_amount
    from jsonb_populate_recordset(null::public.outbound_raw, rows);

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.replace_outbound(jsonb) from public, anon, authenticated;
grant execute on function public.replace_outbound(jsonb) to service_role;
