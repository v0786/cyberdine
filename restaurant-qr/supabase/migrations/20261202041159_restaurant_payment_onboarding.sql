-- Extend private registration; no restaurant access or payment state is provisioned here.
create or replace function public.dining_registration(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); data jsonb:=payload->'details'; branch jsonb; cleaned_branches jsonb:='[]'; payments jsonb; consent jsonb; saved dining.registrations;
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
  -- Only collect setup preferences; account connection and verification belong to
  -- a future trusted gateway integration. Never accept payment state from callers.
  if coalesce(data->>'business_type','') not in ('sole_proprietor','partnership','llp','private_limited','other') then
   raise exception 'Choose your business structure'; end if;
  if coalesce(length(data->>'company_name'),0)>120 then raise exception 'Company name is too long'; end if;
  if data->>'mobile' !~ '^(\+91[ -]?)?[6-9][0-9]{9}$' then raise exception 'Enter a valid Indian mobile number'; end if;
  payments:=data->'payments'; consent:=data->'consent';
  if jsonb_typeof(payments) is distinct from 'object' or
     coalesce(payments->>'gateway','') not in ('not_yet','razorpay','cashfree','other') or
     coalesce(payments->>'settlement_scope','') not in ('company','branch') then
   raise exception 'Choose your restaurant payment setup'; end if;
  if data->>'type'='restaurant' and payments->>'settlement_scope'<>'company' then
   raise exception 'Separate payment accounts require company registration'; end if;
  if payments->>'gateway'<>'not_yet' and
    (coalesce(length(payments->>'account_email'),0)>254 or coalesce(payments->>'account_email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then
   raise exception 'Enter the gateway account email'; end if;
  if jsonb_typeof(consent) is distinct from 'object' or
     consent->'authorized' is distinct from 'true'::jsonb or
     consent->'direct_settlement' is distinct from 'true'::jsonb or
     consent->'subscription' is distinct from 'true'::jsonb then
   raise exception 'Confirm the registration and payment acknowledgements'; end if;
  for branch in select value from jsonb_array_elements(data->'branches') loop
   if coalesce(branch->>'contact_mobile','')<>'' and branch->>'contact_mobile' !~ '^(\+91[ -]?)?[6-9][0-9]{9}$' then
    raise exception 'Check each restaurant mobile number'; end if;
   if coalesce(branch->>'fssai','')<>'' and branch->>'fssai' !~ '^[0-9]{14}$' then
    raise exception 'FSSAI number must contain 14 digits'; end if;
   if coalesce(branch->>'tables','')<>'' and branch->>'tables' !~ '^[1-9][0-9]{0,2}$' then
    raise exception 'Enter a table count between 1 and 999'; end if;
   cleaned_branches:=cleaned_branches || jsonb_build_array(jsonb_build_object(
    'name',btrim(branch->>'name'),'address',btrim(branch->>'address'),
    'city',btrim(branch->>'city'),'state',btrim(branch->>'state'),'pincode',branch->>'pincode',
    'contact_mobile',coalesce(branch->>'contact_mobile',''),'tables',coalesce(branch->>'tables',''),
    'fssai',coalesce(branch->>'fssai','')));
  end loop;
  -- Whitelist fields. Do not persist API keys, bank details or forged verified flags.
  data:=jsonb_build_object('type',data->>'type','company_name',btrim(coalesce(data->>'company_name','')),
   'business_type',data->>'business_type','owner_name',btrim(data->>'owner_name'),
   'email',btrim(data->>'email'),'mobile',data->>'mobile','gstin',coalesce(data->>'gstin',''),
   'branches',cleaned_branches,'payments',jsonb_build_object('gateway',payments->>'gateway',
    'account_email',case when payments->>'gateway'='not_yet' then '' else btrim(payments->>'account_email') end,
    'settlement_scope',payments->>'settlement_scope'),
   'consent',jsonb_build_object('authorized',true,'direct_settlement',true,'subscription',true,
    'version','2026-12-02','accepted_at',now()));
  perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
  if exists(select 1 from dining.registrations where owner_id=actor and status<>'pending_payment') then raise exception 'This registration can no longer be edited'; end if;
  insert into dining.registrations(owner_id,details) values(actor,data)
   on conflict(owner_id) do update set details=excluded.details,updated_at=now() returning * into saved;
 else raise exception 'Unknown registration action'; end if;
 return jsonb_build_object('id',saved.id,'details',saved.details,'status',saved.status,'monthly_price',saved.monthly_price,'currency',saved.currency,'payment_available',false,'payment_setup_status','not_connected','subscription_status',case when saved.status='active' then 'active' else 'pending' end);
end $$;
revoke all on function public.dining_registration(text,jsonb) from public,anon,authenticated;
grant execute on function public.dining_registration(text,jsonb) to authenticated;

