create or replace function public.current_profile_role()
returns text
language sql
stable
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.auth_user_id = auth.uid()
  limit 1;
$$;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
using (auth_user_id = auth.uid());
create policy profiles_insert_own on public.profiles for insert to authenticated
with check (auth_user_id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated
using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

drop policy if exists farms_select_own on public.farms;
drop policy if exists farms_insert_own on public.farms;
drop policy if exists farms_update_own on public.farms;
drop policy if exists farms_delete_own on public.farms;
create policy farms_select_own on public.farms for select to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_insert_own on public.farms for insert to authenticated
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_update_own on public.farms for update to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_delete_own on public.farms for delete to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists produce_select_visible on public.produce_listings;
drop policy if exists produce_insert_own on public.produce_listings;
drop policy if exists produce_update_own on public.produce_listings;
drop policy if exists produce_delete_own on public.produce_listings;
create policy produce_select_visible on public.produce_listings for select to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer')
  and (
    status = 'active'
    or exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  )
);
create policy produce_insert_own on public.produce_listings for insert to authenticated
with check (public.current_profile_role() = 'small-farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_update_own on public.produce_listings for update to authenticated
using (public.current_profile_role() = 'small-farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (public.current_profile_role() = 'small-farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_delete_own on public.produce_listings for delete to authenticated
using (public.current_profile_role() = 'small-farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists produce_images_select_visible on public.produce_images;
drop policy if exists produce_images_insert_own on public.produce_images;
drop policy if exists produce_images_update_own on public.produce_images;
drop policy if exists produce_images_delete_own on public.produce_images;
create policy produce_images_select_visible on public.produce_images for select to authenticated
using (
  (
    public.current_profile_role() in ('small-farmer', 'farmer')
    and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  )
  or (
    public.current_profile_role() = 'buyer'
    and exists (select 1 from public.produce_listings l where l.id = listing_id and l.status = 'active')
  )
);
create policy produce_images_insert_own on public.produce_images for insert to authenticated
with check (
  public.current_profile_role() in ('small-farmer', 'farmer')
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
);
create policy produce_images_update_own on public.produce_images for update to authenticated
using (
  public.current_profile_role() in ('small-farmer', 'farmer')
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
)
with check (
  public.current_profile_role() in ('small-farmer', 'farmer')
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
);
create policy produce_images_delete_own on public.produce_images for delete to authenticated
using (
  public.current_profile_role() in ('small-farmer', 'farmer')
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
);

drop policy if exists estimates_select_visible on public.harvest_estimates;
drop policy if exists estimates_insert_own on public.harvest_estimates;
drop policy if exists estimates_update_own on public.harvest_estimates;
drop policy if exists estimates_delete_own on public.harvest_estimates;
create policy estimates_select_visible on public.harvest_estimates for select to authenticated
using (
  public.current_profile_role() in ('farmer', 'buyer')
  and (
    exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
    or (listing_status = 'active' and (visibility = 'publish_now' or actual_harvested_quantity > 0))
  )
);
create policy estimates_insert_own on public.harvest_estimates for insert to authenticated
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy estimates_update_own on public.harvest_estimates for update to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy estimates_delete_own on public.harvest_estimates for delete to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists harvest_logs_select_own on public.harvest_logs;
drop policy if exists harvest_logs_insert_own on public.harvest_logs;
drop policy if exists harvest_logs_update_own on public.harvest_logs;
drop policy if exists harvest_logs_delete_own on public.harvest_logs;
create policy harvest_logs_select_own on public.harvest_logs for select to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_insert_own on public.harvest_logs for insert to authenticated
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_update_own on public.harvest_logs for update to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_delete_own on public.harvest_logs for delete to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists combined_select_visible on public.combined_listings;
drop policy if exists combined_insert_own on public.combined_listings;
drop policy if exists combined_update_own on public.combined_listings;
drop policy if exists combined_delete_own on public.combined_listings;
create policy combined_select_visible on public.combined_listings for select to authenticated
using (
  public.current_profile_role() in ('farmer', 'buyer')
  and (
    exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
    or (listing_status = 'active' and (visibility = 'publish_now' or total_actual_kg > 0))
  )
);
create policy combined_insert_own on public.combined_listings for insert to authenticated
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy combined_update_own on public.combined_listings for update to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy combined_delete_own on public.combined_listings for delete to authenticated
using (public.current_profile_role() = 'farmer'
  and exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists contributions_select_visible on public.combined_listing_contributions;
drop policy if exists contributions_insert_own on public.combined_listing_contributions;
drop policy if exists contributions_update_own on public.combined_listing_contributions;
drop policy if exists contributions_delete_own on public.combined_listing_contributions;
create policy contributions_select_visible on public.combined_listing_contributions for select to authenticated
using (
  public.current_profile_role() in ('farmer', 'buyer')
  and exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id
      and (
        p.auth_user_id = auth.uid()
        or (c.listing_status = 'active' and (c.visibility = 'publish_now' or c.total_actual_kg > 0))
      )
  )
);
create policy contributions_insert_own on public.combined_listing_contributions for insert to authenticated
with check (
  public.current_profile_role() = 'farmer'
  and exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);
create policy contributions_update_own on public.combined_listing_contributions for update to authenticated
using (
  public.current_profile_role() = 'farmer'
  and exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
)
with check (
  public.current_profile_role() = 'farmer'
  and exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);
create policy contributions_delete_own on public.combined_listing_contributions for delete to authenticated
using (
  public.current_profile_role() = 'farmer'
  and exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);

drop policy if exists requests_select_party on public.buyer_requests;
drop policy if exists requests_insert_buyer on public.buyer_requests;
drop policy if exists requests_update_party on public.buyer_requests;
create policy requests_select_party on public.buyer_requests for select to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
);
create policy requests_insert_buyer on public.buyer_requests for insert to authenticated
with check (
  public.current_profile_role() = 'buyer'
  and exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = seller_profile_id and p.role in ('small-farmer', 'farmer')
  )
);
create policy requests_update_party on public.buyer_requests for update to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
)
with check (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
);

drop policy if exists offers_select_party on public.offers;
drop policy if exists offers_insert_party on public.offers;
create policy offers_select_party on public.offers for select to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and exists (
    select 1 from public.buyer_requests r
    join public.profiles b on b.id = r.buyer_profile_id
    join public.profiles s on s.id = r.seller_profile_id
    where r.id = request_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);
create policy offers_insert_party on public.offers for insert to authenticated
with check (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and actor_profile_id = (
    select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1
  )
  and exists (
    select 1 from public.buyer_requests r
    join public.profiles b on b.id = r.buyer_profile_id
    join public.profiles s on s.id = r.seller_profile_id
    where r.id = request_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);

drop policy if exists orders_select_party on public.orders;
drop policy if exists orders_insert_party on public.orders;
drop policy if exists orders_update_party on public.orders;
create policy orders_select_party on public.orders for select to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
);
create policy orders_insert_party on public.orders for insert to authenticated
with check (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
);
create policy orders_update_party on public.orders for update to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
)
with check (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and (
    exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
  )
);

drop policy if exists order_items_select_party on public.order_items;
drop policy if exists order_items_insert_party on public.order_items;
create policy order_items_select_party on public.order_items for select to authenticated
using (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and exists (
    select 1 from public.orders o
    join public.profiles b on b.id = o.buyer_profile_id
    join public.profiles s on s.id = o.seller_profile_id
    where o.id = order_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);
create policy order_items_insert_party on public.order_items for insert to authenticated
with check (
  public.current_profile_role() in ('buyer', 'small-farmer', 'farmer')
  and exists (
    select 1 from public.orders o
    join public.profiles b on b.id = o.buyer_profile_id
    join public.profiles s on s.id = o.seller_profile_id
    where o.id = order_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);

drop policy if exists notifications_select_own on public.notifications;
drop policy if exists notifications_insert_party on public.notifications;
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy notifications_insert_party on public.notifications for insert to authenticated
with check (
  exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  or exists (
    select 1 from public.buyer_requests r
    join public.profiles b on b.id = r.buyer_profile_id
    join public.profiles s on s.id = r.seller_profile_id
    where r.id::text = ref_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);
create policy notifications_update_own on public.notifications for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

drop policy if exists "kc small farmer storage select" on storage.objects;
drop policy if exists "kc small farmer storage insert" on storage.objects;
drop policy if exists "kc small farmer storage update" on storage.objects;
drop policy if exists "kc small farmer storage delete" on storage.objects;
drop policy if exists "kc farmer storage select" on storage.objects;
drop policy if exists "kc farmer storage insert" on storage.objects;
drop policy if exists "kc farmer storage update" on storage.objects;
drop policy if exists "kc farmer storage delete" on storage.objects;

create policy "kc small farmer storage select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'small-farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'small-farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage update" on storage.objects for update to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'small-farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'small-farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage delete" on storage.objects for delete to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'small-farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy "kc small farmer storage buyer select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'buyer'
  and exists (
    select 1
    from public.produce_images pi
    join public.produce_listings l on l.id = pi.listing_id
    where pi.bucket_id = bucket_id
      and pi.object_path = name
      and l.status = 'active'
  )
);

create policy "kc farmer storage select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage update" on storage.objects for update to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage delete" on storage.objects for delete to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'farmer'
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy "kc farmer storage buyer select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'buyer'
  and exists (
    select 1
    from public.produce_images pi
    join public.harvest_estimates e on e.id = pi.harvest_estimate_id
    where pi.bucket_id = bucket_id
      and pi.object_path = name
      and e.listing_status = 'active'
      and (e.visibility = 'publish_now' or e.actual_harvested_quantity > 0)
  )
);

create or replace function public.quantity_to_kg(quantity numeric, unit text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case lower(trim(coalesce(unit, 'kg')))
    when 'kg' then quantity
    when 'quintal' then quantity * 100
    when 'quintals' then quantity * 100
    when 'tonne' then quantity * 1000
    when 'tonnes' then quantity * 1000
    when 'ton' then quantity * 1000
    else null
  end;
$$;

create or replace function public.reserve_buyer_request_stock(
  p_request_id uuid,
  p_target_status text,
  p_agreed_quantity numeric,
  p_agreed_unit text,
  p_agreed_quantity_kg numeric,
  p_agreed_price_per_unit numeric,
  p_agreed_price_unit text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request public.buyer_requests%rowtype;
  v_actor_profile_id uuid;
  v_base_kg numeric;
  v_reserved_kg numeric;
  v_committed_kg numeric;
  v_sold_kg numeric;
  v_available_kg numeric;
begin
  if p_target_status not in ('accepted', 'confirmed') then
    raise exception 'unsupported target status';
  end if;

  select p.id into v_actor_profile_id
  from public.profiles p
  where p.auth_user_id = auth.uid()
  limit 1;

  select * into v_request
  from public.buyer_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'request not found';
  end if;
  if v_actor_profile_id is distinct from v_request.buyer_profile_id
     and v_actor_profile_id is distinct from v_request.seller_profile_id then
    raise exception 'request access denied';
  end if;

  if p_target_status = 'accepted'
     and v_request.status not in ('submitted', 'counteroffer') then
    raise exception 'invalid accepted transition';
  end if;
  if p_target_status = 'confirmed'
     and v_request.status not in ('counteroffer', 'accepted') then
    raise exception 'invalid confirmed transition';
  end if;

  if v_request.listing_kind = 'small_farmer' then
    select public.quantity_to_kg(l.quantity, l.unit)
    into v_base_kg
    from public.produce_listings l
    where l.id = v_request.produce_listing_id
    for update;
    v_sold_kg := 0;
    v_committed_kg := 0;
  elsif v_request.listing_kind = 'farmer_individual' then
    select
      public.quantity_to_kg(
        case when e.actual_harvested_quantity > 0 then e.actual_harvested_quantity else e.estimated_total_quantity end,
        e.unit
      ),
      public.quantity_to_kg(e.sold_quantity, e.unit)
    into v_base_kg, v_sold_kg
    from public.harvest_estimates e
    where e.id = v_request.harvest_estimate_id
    for update;
    select coalesce(sum(c.quantity_kg), 0)
    into v_committed_kg
    from public.combined_listing_contributions c
    join public.combined_listings cl on cl.id = c.combined_listing_id
    where c.estimate_id = v_request.harvest_estimate_id
      and cl.listing_status in ('active', 'paused');
  elsif v_request.listing_kind = 'farmer_combined' then
    select case when cl.total_actual_kg > 0 then cl.total_actual_kg else cl.total_estimated_kg end
    into v_base_kg
    from public.combined_listings cl
    where cl.id = v_request.combined_listing_id
    for update;
    v_sold_kg := 0;
    v_committed_kg := 0;
  else
    raise exception 'unsupported listing kind';
  end if;

  select coalesce(sum(
    case
      when r.agreed_quantity_kg is not null then r.agreed_quantity_kg
      else r.requested_quantity_kg
    end
  ), 0)
  into v_reserved_kg
  from public.buyer_requests r
  where r.id <> v_request.id
    and r.stock_reserved = true
    and r.status in ('accepted', 'confirmed', 'completed')
    and (
      (v_request.listing_kind = 'small_farmer' and r.produce_listing_id = v_request.produce_listing_id)
      or (v_request.listing_kind = 'farmer_individual' and r.harvest_estimate_id = v_request.harvest_estimate_id)
      or (v_request.listing_kind = 'farmer_combined' and r.combined_listing_id = v_request.combined_listing_id)
    );

  v_available_kg := greatest(0, coalesce(v_base_kg, 0) - coalesce(v_sold_kg, 0) - coalesce(v_committed_kg, 0) - coalesce(v_reserved_kg, 0));
  if p_agreed_quantity_kg > v_available_kg + 0.001 then
    raise exception 'insufficient stock';
  end if;

  update public.buyer_requests
  set
    status = p_target_status,
    stock_reserved = true,
    agreed_quantity = p_agreed_quantity,
    agreed_unit = p_agreed_unit,
    agreed_quantity_kg = p_agreed_quantity_kg,
    agreed_price_per_unit = p_agreed_price_per_unit,
    agreed_price_unit = p_agreed_price_unit,
    updated_at = now()
  where id = p_request_id;

  return true;
end;
$$;