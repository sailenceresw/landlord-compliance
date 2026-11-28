-- Lock down function execution.
--
-- Postgres grants EXECUTE on new functions to PUBLIC, and Supabase also
-- grants it to anon and authenticated by default, so the "revoke ... from
-- anon" lines in the security migration had no effect. Every function in
-- public is reachable at /rest/v1/rpc/<name>, so start from nothing and
-- grant back only what signed-in users need. service_role keeps its grants.

alter function public.touch_updated_at() set search_path = '';
alter function public.try_uuid(text) set search_path = '';

revoke execute on function
  public.is_org_member(uuid),
  public.can_access_landlord(uuid),
  public.can_access_property(uuid),
  public.property_org(uuid),
  public.landlord_org(uuid),
  public.try_uuid(text),
  public.audit_row(),
  public.touch_updated_at(),
  public.log_event(text, text, uuid, jsonb),
  public.create_organisation(text, public.organisation_type),
  public.accept_invite(uuid)
from public, anon, authenticated;

-- Row-level security policies on tables and storage call these as the
-- signed-in user. Each only answers questions about the caller's own access.
grant execute on function
  public.is_org_member(uuid),
  public.can_access_landlord(uuid),
  public.can_access_property(uuid),
  public.landlord_org(uuid),
  public.try_uuid(text)
to authenticated;

-- RPCs the app calls. Each checks auth.uid() itself.
grant execute on function
  public.create_organisation(text, public.organisation_type),
  public.accept_invite(uuid),
  public.log_event(text, text, uuid, jsonb)
to authenticated;

-- property_org, audit_row and touch_updated_at stay private: they run only
-- inside triggers and SECURITY DEFINER functions, which do not need the
-- caller to hold EXECUTE.
