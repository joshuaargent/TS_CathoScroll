-- CathoScroll 2.5.1 production cutover preparation.
-- Apply this small additive transaction BEFORE deploying the 2.5.1 application.
-- It grants the new server-side caller access while preserving the old client's
-- access, so the currently deployed application continues to work during rollout.
-- After the new website/API deployment is healthy, apply
-- docs/cathoscroll-production-upgrade-2.5.1.sql to revoke client-side execution.
-- Safe to rerun. This script does not change function code or user data.

BEGIN;

DO $prepare_preflight$
DECLARE
  feed_function oid := pg_catalog.to_regprocedure('public.get_public_general_topic_page(jsonb,integer)');
BEGIN
  IF feed_function IS NULL THEN
    RAISE EXCEPTION 'Missing public.get_public_general_topic_page(jsonb,integer); apply the supported prior schema upgrade first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = 'service_role'
  ) THEN
    RAISE EXCEPTION 'The Supabase service_role is unavailable.';
  END IF;

  IF NOT (
    SELECT p.prosecdef
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = feed_function
  ) THEN
    RAISE EXCEPTION 'The general-feed RPC must remain SECURITY DEFINER for the server-side service-role caller.';
  END IF;
END;
$prepare_preflight$;

-- Transitional grant only. Do not revoke anon/authenticated here: the old
-- production application still calls this RPC until the 2.5.1 deployment lands.
GRANT EXECUTE ON FUNCTION public.get_public_general_topic_page(jsonb,integer) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
