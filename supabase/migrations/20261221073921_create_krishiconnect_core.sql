create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  legacy_id text unique,
  role text not null check (role in ('small-farmer', 'farmer', 'buyer')),
  full_name text not null,
  mobile text,
  email text,
  address jsonb not null default '{}'::jsonb,
  role_details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.farms (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  farm_code text not null,
  name text not null,
  location jsonb not null default '{}'::jsonb,
  area numeric(12,3) check (area > 0),
  area_unit text,
  management_type text,
  crops text[] not null default '{}',
  season text,
  sowing_date date,
  expected_harvest_date date,
  image_id text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.produce_listings (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  category_id text not null,
  crop_id text not null,
  produce_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  grade text not null,
  harvest_date date,
  expected_price_per_kg numeric(14,2) check (expected_price_per_kg is null or expected_price_per_kg >= 0),
  selling_preference text,
  description text not null default '',
  farm_location jsonb not null default '{}'::jsonb,
  source text,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.produce_images (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid references public.produce_listings(id) on delete set null,
  farm_id uuid references public.farms(id) on delete set null,
  harvest_estimate_id uuid,
  bucket_id text not null,
  object_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  unique (bucket_id, object_path)
);

create table public.harvest_estimates (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  farm_id uuid not null references public.farms(id) on delete restrict,
  category_id text not null,
  crop_id text not null,
  crop_name text not null,
  variety text not null default '',
  estimated_total_quantity numeric(14,3) not null check (estimated_total_quantity > 0),
  unit text not null,
  estimated_grades jsonb not null default '[]'::jsonb,
  actual_harvested_quantity numeric(14,3) not null default 0 check (actual_harvested_quantity >= 0),
  actual_grades jsonb not null default '[]'::jsonb,
  sold_quantity numeric(14,3) not null default 0 check (sold_quantity >= 0),
  expected_harvest_date date,
  expected_harvest_end_date date,
  actual_harvest_date date,
  crop_condition text,
  expected_price_per_kg numeric(14,2) check (expected_price_per_kg is null or expected_price_per_kg >= 0),
  visibility text not null default 'private_until_harvest'
    check (visibility in ('private_until_harvest', 'publish_now')),
  harvest_status text not null default 'estimated',
  listing_status text not null default 'active' check (listing_status in ('active', 'paused', 'closed')),
  notes text not null default '',
  source text,
  image_id uuid references public.produce_images(id) on delete set null,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.produce_images
  add constraint produce_images_harvest_estimate_id_fkey
  foreign key (harvest_estimate_id) references public.harvest_estimates(id) on delete set null;

create table public.harvest_logs (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  estimate_id uuid not null references public.harvest_estimates(id) on delete cascade,
  farm_id uuid not null references public.farms(id) on delete restrict,
  farm_name text not null default '',
  crop_id text not null,
  crop_name text not null,
  estimated_quantity numeric(14,3) not null check (estimated_quantity >= 0),
  actual_harvested_quantity numeric(14,3) not null check (actual_harvested_quantity >= 0),
  delta_from_estimate numeric(14,3) not null,
  unit text not null,
  harvest_status text not null,
  actual_harvest_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.combined_listings (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  category_id text not null,
  crop_id text not null,
  crop_name text not null,
  display_unit text not null,
  total_estimated_quantity numeric(14,3) not null check (total_estimated_quantity > 0),
  total_estimated_kg numeric(14,3) not null check (total_estimated_kg > 0),
  total_actual_quantity numeric(14,3) not null default 0 check (total_actual_quantity >= 0),
  total_actual_kg numeric(14,3) not null default 0 check (total_actual_kg >= 0),
  grade_summary_kg jsonb not null default '[]'::jsonb,
  expected_harvest_dates text[] not null default '{}',
  expected_price_per_kg numeric(14,2) check (expected_price_per_kg is null or expected_price_per_kg >= 0),
  visibility text not null default 'private_until_harvest'
    check (visibility in ('private_until_harvest', 'publish_now')),
  harvest_status text not null,
  listing_status text not null default 'active' check (listing_status in ('active', 'paused', 'closed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.combined_listing_contributions (
  id uuid primary key default gen_random_uuid(),
  combined_listing_id uuid not null references public.combined_listings(id) on delete cascade,
  estimate_id uuid not null references public.harvest_estimates(id) on delete restrict,
  farm_id uuid not null references public.farms(id) on delete restrict,
  farm_name text not null default '',
  farm_location jsonb not null default '{}'::jsonb,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  quantity_kg numeric(14,3) not null check (quantity_kg > 0),
  is_actual_stock boolean not null default false,
  expected_harvest_date date,
  grade_breakdown jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (combined_listing_id, estimate_id)
);

create table public.buyer_requests (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  buyer_profile_id uuid not null references public.profiles(id) on delete restrict,
  seller_profile_id uuid not null references public.profiles(id) on delete restrict,
  listing_kind text not null check (listing_kind in ('small_farmer', 'farmer_individual', 'farmer_combined')),
  produce_listing_id uuid references public.produce_listings(id) on delete restrict,
  harvest_estimate_id uuid references public.harvest_estimates(id) on delete restrict,
  combined_listing_id uuid references public.combined_listings(id) on delete restrict,
  requested_quantity numeric(14,3) not null check (requested_quantity > 0),
  requested_unit text not null,
  requested_quantity_kg numeric(14,3) not null check (requested_quantity_kg > 0),
  expected_price_per_unit numeric(14,2) check (expected_price_per_unit is null or expected_price_per_unit >= 0),
  price_unit text,
  agreed_quantity numeric(14,3) check (agreed_quantity is null or agreed_quantity > 0),
  agreed_unit text,
  agreed_quantity_kg numeric(14,3) check (agreed_quantity_kg is null or agreed_quantity_kg > 0),
  agreed_price_per_unit numeric(14,2) check (agreed_price_per_unit is null or agreed_price_per_unit >= 0),
  agreed_price_unit text,
  fulfilment_preference text,
  buyer_message text not null default '',
  status text not null default 'submitted'
    check (status in ('submitted', 'counteroffer', 'accepted', 'confirmed', 'completed', 'rejected', 'cancelled')),
  stock_reserved boolean not null default false,
  latest_offer_by text check (latest_offer_by in ('buyer', 'seller')),
  latest_offered_quantity numeric(14,3),
  latest_offered_unit text,
  latest_offered_price_per_unit numeric(14,2),
  latest_offered_price_unit text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buyer_request_listing_reference check (
    (listing_kind = 'small_farmer' and produce_listing_id is not null and harvest_estimate_id is null and combined_listing_id is null)
    or (listing_kind = 'farmer_individual' and produce_listing_id is null and harvest_estimate_id is not null and combined_listing_id is null)
    or (listing_kind = 'farmer_combined' and produce_listing_id is null and harvest_estimate_id is null and combined_listing_id is not null)
  )
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  request_id uuid not null references public.buyer_requests(id) on delete cascade,
  actor_profile_id uuid not null references public.profiles(id) on delete restrict,
  actor_role text not null check (actor_role in ('buyer', 'seller')),
  action text not null,
  quantity numeric(14,3) check (quantity is null or quantity > 0),
  unit text,
  price_per_unit numeric(14,2) check (price_per_unit is null or price_per_unit >= 0),
  message text not null default '',
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  request_id uuid not null unique references public.buyer_requests(id) on delete restrict,
  buyer_profile_id uuid not null references public.profiles(id) on delete restrict,
  seller_profile_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'completed', 'cancelled')),
  agreed_quantity numeric(14,3) not null check (agreed_quantity > 0),
  agreed_unit text not null,
  agreed_quantity_kg numeric(14,3) not null check (agreed_quantity_kg > 0),
  agreed_price_per_unit numeric(14,2) check (agreed_price_per_unit is null or agreed_price_per_unit >= 0),
  agreed_price_unit text,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  listing_kind text not null check (listing_kind in ('small_farmer', 'farmer_individual', 'farmer_combined')),
  produce_listing_id uuid references public.produce_listings(id) on delete restrict,
  harvest_estimate_id uuid references public.harvest_estimates(id) on delete restrict,
  combined_listing_id uuid references public.combined_listings(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null,
  quantity_kg numeric(14,3) not null check (quantity_kg > 0),
  price_per_unit numeric(14,2) check (price_per_unit is null or price_per_unit >= 0),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  owner_profile_id uuid not null references public.profiles(id) on delete cascade,
  event_key text not null,
  type text not null,
  title_key text not null,
  body_key text not null,
  params jsonb not null default '{}'::jsonb,
  link_url text not null default '',
  ref_id text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_profile_id, event_key)
);

create index profiles_auth_user_id_idx on public.profiles(auth_user_id);
create index farms_owner_profile_id_idx on public.farms(owner_profile_id);
create index produce_listings_owner_status_idx on public.produce_listings(owner_profile_id, status);
create index produce_images_listing_idx on public.produce_images(listing_id);
create index harvest_estimates_owner_status_idx on public.harvest_estimates(owner_profile_id, listing_status);
create index harvest_estimates_farm_idx on public.harvest_estimates(farm_id);
create index combined_contributions_estimate_idx on public.combined_listing_contributions(estimate_id);
create index buyer_requests_buyer_idx on public.buyer_requests(buyer_profile_id, status);
create index buyer_requests_seller_idx on public.buyer_requests(seller_profile_id, status);
create index offers_request_idx on public.offers(request_id, created_at);
create index orders_buyer_idx on public.orders(buyer_profile_id, status);
create index orders_seller_idx on public.orders(seller_profile_id, status);
create index notifications_owner_read_idx on public.notifications(owner_profile_id, read, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger farms_set_updated_at before update on public.farms
for each row execute function public.set_updated_at();
create trigger produce_listings_set_updated_at before update on public.produce_listings
for each row execute function public.set_updated_at();
create trigger harvest_estimates_set_updated_at before update on public.harvest_estimates
for each row execute function public.set_updated_at();
create trigger combined_listings_set_updated_at before update on public.combined_listings
for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
for each row execute function public.set_updated_at();

create function public.prevent_profile_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.auth_user_id is distinct from new.auth_user_id
    or old.legacy_id is distinct from new.legacy_id
    or old.role is distinct from new.role then
    raise exception 'profile identity fields cannot be changed';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_identity before update on public.profiles
for each row execute function public.prevent_profile_identity_change();

alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.produce_listings enable row level security;
alter table public.produce_images enable row level security;
alter table public.harvest_estimates enable row level security;
alter table public.harvest_logs enable row level security;
alter table public.combined_listings enable row level security;
alter table public.combined_listing_contributions enable row level security;
alter table public.buyer_requests enable row level security;
alter table public.offers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.notifications enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated
using (auth_user_id = auth.uid());
create policy profiles_insert_own on public.profiles for insert to authenticated
with check (auth_user_id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated
using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

create policy farms_select_own on public.farms for select to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_insert_own on public.farms for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_update_own on public.farms for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy farms_delete_own on public.farms for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy produce_select_visible on public.produce_listings for select to authenticated
using (
  status = 'active'
  or exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
);
create policy produce_insert_own on public.produce_listings for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_update_own on public.produce_listings for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_delete_own on public.produce_listings for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy produce_images_select_visible on public.produce_images for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.produce_listings l where l.id = listing_id and l.status = 'active')
);
create policy produce_images_insert_own on public.produce_images for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_images_update_own on public.produce_images for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy produce_images_delete_own on public.produce_images for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy estimates_select_visible on public.harvest_estimates for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  or (listing_status = 'active' and (visibility = 'publish_now' or actual_harvested_quantity > 0))
);
create policy estimates_insert_own on public.harvest_estimates for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy estimates_update_own on public.harvest_estimates for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy estimates_delete_own on public.harvest_estimates for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy harvest_logs_select_own on public.harvest_logs for select to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_insert_own on public.harvest_logs for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_update_own on public.harvest_logs for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy harvest_logs_delete_own on public.harvest_logs for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy combined_select_visible on public.combined_listings for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid())
  or (listing_status = 'active' and (visibility = 'publish_now' or total_actual_kg > 0))
);
create policy combined_insert_own on public.combined_listings for insert to authenticated
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy combined_update_own on public.combined_listings for update to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));
create policy combined_delete_own on public.combined_listings for delete to authenticated
using (exists (select 1 from public.profiles p where p.id = owner_profile_id and p.auth_user_id = auth.uid()));

create policy contributions_select_visible on public.combined_listing_contributions for select to authenticated
using (
  exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and (p.auth_user_id = auth.uid() or (c.listing_status = 'active' and (c.visibility = 'publish_now' or c.total_actual_kg > 0)))
  )
);
create policy contributions_insert_own on public.combined_listing_contributions for insert to authenticated
with check (
  exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);
create policy contributions_update_own on public.combined_listing_contributions for update to authenticated
using (
  exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);
create policy contributions_delete_own on public.combined_listing_contributions for delete to authenticated
using (
  exists (
    select 1 from public.combined_listings c
    join public.profiles p on p.id = c.owner_profile_id
    where c.id = combined_listing_id and p.auth_user_id = auth.uid()
  )
);

create policy requests_select_party on public.buyer_requests for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
);
create policy requests_insert_buyer on public.buyer_requests for insert to authenticated
with check (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
);
create policy requests_update_party on public.buyer_requests for update to authenticated
using (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
)
with check (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
);

create policy offers_select_party on public.offers for select to authenticated
using (
  exists (
    select 1 from public.buyer_requests r
    join public.profiles b on b.id = r.buyer_profile_id
    join public.profiles s on s.id = r.seller_profile_id
    where r.id = request_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);
create policy offers_insert_party on public.offers for insert to authenticated
with check (
  exists (
    select 1 from public.buyer_requests r
    join public.profiles b on b.id = r.buyer_profile_id
    join public.profiles s on s.id = r.seller_profile_id
    where r.id = request_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);

create policy orders_select_party on public.orders for select to authenticated
using (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
);
create policy orders_insert_party on public.orders for insert to authenticated
with check (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
);
create policy orders_update_party on public.orders for update to authenticated
using (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
)
with check (
  exists (select 1 from public.profiles p where p.id = buyer_profile_id and p.auth_user_id = auth.uid())
  or exists (select 1 from public.profiles p where p.id = seller_profile_id and p.auth_user_id = auth.uid())
);

create policy order_items_select_party on public.order_items for select to authenticated
using (
  exists (
    select 1 from public.orders o
    join public.profiles b on b.id = o.buyer_profile_id
    join public.profiles s on s.id = o.seller_profile_id
    where o.id = order_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);
create policy order_items_insert_party on public.order_items for insert to authenticated
with check (
  exists (
    select 1 from public.orders o
    join public.profiles b on b.id = o.buyer_profile_id
    join public.profiles s on s.id = o.seller_profile_id
    where o.id = order_id and (b.auth_user_id = auth.uid() or s.auth_user_id = auth.uid())
  )
);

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

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('krishiconnect-small-farmer-images', 'krishiconnect-small-farmer-images', false, 8388608, array['image/jpeg','image/png','image/webp']),
  ('krishiconnect-farmer-images', 'krishiconnect-farmer-images', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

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
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'krishiconnect-small-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage update" on storage.objects for update to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'krishiconnect-small-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc small farmer storage delete" on storage.objects for delete to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy "kc farmer storage select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'krishiconnect-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage update" on storage.objects for update to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'krishiconnect-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);
create policy "kc farmer storage delete" on storage.objects for delete to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and (storage.foldername(name))[2] = auth.uid()::text
);