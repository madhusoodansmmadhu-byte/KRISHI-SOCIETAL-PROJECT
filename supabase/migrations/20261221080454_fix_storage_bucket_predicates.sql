drop policy if exists "kc small farmer storage buyer select" on storage.objects;
drop policy if exists "kc farmer storage buyer select" on storage.objects;

create policy "kc small farmer storage buyer select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-small-farmer-images'
  and public.current_profile_role() = 'buyer'
  and exists (
    select 1
    from public.produce_images pi
    join public.produce_listings l on l.id = pi.listing_id
    where pi.bucket_id = objects.bucket_id
      and pi.object_path = objects.name
      and l.status = 'active'
  )
);

create policy "kc farmer storage buyer select" on storage.objects for select to authenticated
using (
  bucket_id = 'krishiconnect-farmer-images'
  and public.current_profile_role() = 'buyer'
  and exists (
    select 1
    from public.produce_images pi
    join public.harvest_estimates e on e.id = pi.harvest_estimate_id
    where pi.bucket_id = objects.bucket_id
      and pi.object_path = objects.name
      and e.listing_status = 'active'
      and (e.visibility = 'publish_now' or e.actual_harvested_quantity > 0)
  )
);