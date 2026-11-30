create table dining.staff_details (
 restaurant_id uuid not null, user_id uuid not null, name text not null check(length(name) between 2 and 80),
 mobile text not null default '', contact_email text not null default '',
 primary key(restaurant_id,user_id), foreign key(restaurant_id,user_id) references dining.staff on delete cascade
);
alter table dining.staff_details enable row level security;
revoke all on dining.staff_details from public,anon,authenticated;

create table dining.registrations (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users,
 details jsonb not null, status text not null default 'pending_payment' check(status in ('pending_payment','active','cancelled')),
 monthly_price integer not null default 49900 check(monthly_price=49900), currency text not null default 'INR' check(currency='INR'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id)
);
alter table dining.registrations enable row level security;
revoke all on dining.registrations from public,anon,authenticated;

create function public.dining_registration(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); data jsonb:=payload->'details'; branch jsonb; saved dining.registrations;
begin
 if actor is null then raise exception 'Sign in to register your restaurant' using errcode='42501'; end if;
 if action='get' then
  select * into saved from dining.registrations where owner_id=actor;
  if not found then return '{}'; end if;
 elsif action='save' then
  if jsonb_typeof(data) is distinct from 'object' or octet_length(data::text)>100000 then raise exception 'Check registration details'; end if;
  if data->>'type' is null or data->>'type' not in ('restaurant','company') or
    coalesce(length(btrim(data->>'owner_name')),0) not between 2 and 100 or
    coalesce(length(data->>'email'),0)>254 or coalesce(data->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or
    coalesce(data->>'mobile','') !~ '^\+?[0-9 ()-]{8,20}$' then raise exception 'Enter owner name, a valid email and mobile number'; end if;
  if data->>'type'='company' and coalesce(length(btrim(data->>'company_name')),0) not between 2 and 120 then raise exception 'Enter the company name'; end if;
  if jsonb_typeof(data->'branches') is distinct from 'array' or jsonb_array_length(data->'branches') not between 1 and 100 then raise exception 'Add between 1 and 100 restaurant branches'; end if;
  if data->>'type'='restaurant' and jsonb_array_length(data->'branches')<>1 then raise exception 'Choose company registration for multiple branches'; end if;
  for branch in select value from jsonb_array_elements(data->'branches') loop
   if coalesce(length(btrim(branch->>'name')),0) not between 2 and 100 or
     coalesce(length(btrim(branch->>'address')),0) not between 5 and 300 or
     coalesce(length(btrim(branch->>'city')),0) not between 2 and 80 or
     coalesce(length(btrim(branch->>'state')),0) not between 2 and 80 or
     coalesce(branch->>'pincode','') !~ '^[1-9][0-9]{5}$' then raise exception 'Complete each branch name and Indian address'; end if;
  end loop;
  if coalesce(data->>'gstin','')<>'' and data->>'gstin' !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then raise exception 'Check the optional GSTIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
  if exists(select 1 from dining.registrations where owner_id=actor and status<>'pending_payment') then raise exception 'This registration can no longer be edited'; end if;
  insert into dining.registrations(owner_id,details) values(actor,data)
   on conflict(owner_id) do update set details=excluded.details,updated_at=now() returning * into saved;
 else raise exception 'Unknown registration action'; end if;
 return jsonb_build_object('id',saved.id,'details',saved.details,'status',saved.status,'monthly_price',saved.monthly_price,'currency',saved.currency,'payment_available',false);
end $$;
revoke all on function public.dining_registration(text,jsonb) from public,anon,authenticated;
grant execute on function public.dining_registration(text,jsonb) to authenticated;

-- Narrow directory API: no existing ordering function is replaced.
create function public.dining_staff_directory(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r uuid:=(payload->>'restaurant')::uuid; target uuid:=(payload->>'user_id')::uuid; label text:=btrim(payload->>'name');
begin
 if actor is null or not exists(select 1 from dining.staff where restaurant_id=r and user_id=actor and active and role='manager') then
  raise exception 'Restaurant manager access required' using errcode='42501';
 end if;
 if action='list' then
  return coalesce((select jsonb_agg(to_jsonb(d)-'restaurant_id') from dining.staff_details d where d.restaurant_id=r),'[]');
 end if;
 if target is null or not exists(select 1 from dining.staff where restaurant_id=r and user_id=target) then
  raise exception 'Staff membership required' using errcode='42501';
 end if;
 if action='save' then
  if label is null or length(label) not between 2 and 80 or length(coalesce(payload->>'mobile',''))>20 or length(coalesce(payload->>'contact_email',''))>254 then
   raise exception 'Check staff contact details';
  end if;
  insert into dining.staff_details(restaurant_id,user_id,name,mobile,contact_email)
   values(r,target,label,coalesce(payload->>'mobile',''),coalesce(payload->>'contact_email',''))
   on conflict(restaurant_id,user_id) do update set name=excluded.name,mobile=excluded.mobile,contact_email=excluded.contact_email;
  perform dining.log(r,'staff_details',target);
 elsif action='log_reset' then
  if target=actor then raise exception 'Use your own account password flow'; end if;
  perform dining.log(r,'staff_password_reset',target);
 else raise exception 'Unknown staff directory action'; end if;
 return '{}';
end $$;
revoke all on function public.dining_staff_directory(text,jsonb) from public,anon,authenticated;
grant execute on function public.dining_staff_directory(text,jsonb) to authenticated;
