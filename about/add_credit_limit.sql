-- Run once in the Supabase SQL Editor for an existing QuickBill project.
alter table shops
  add column if not exists credit_limit numeric
  check (credit_limit is null or credit_limit >= 0);

grant update (phone, upi_id, credit_limit) on shops to authenticated;

drop policy if exists shops_owner_update_settings on shops;
create policy shops_owner_update_settings on shops
  for update to authenticated
  using (
    exists (
      select 1 from shop_members
      where shop_id = id and user_id = auth.uid() and role = 'owner'
    )
  )
  with check (
    exists (
      select 1 from shop_members
      where shop_id = id and user_id = auth.uid() and role = 'owner'
    )
  );
