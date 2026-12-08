-- CathoScroll 2.5.1 existing-production database hardening.
-- Run this complete script in the Supabase SQL Editor as one transaction.
-- It is safe to rerun: it changes function code and execute privileges only.
-- It does not delete, reset, or rewrite user data.
-- Requires the 2.4.0/2.5.0 schema generation and both functions below.

BEGIN;

DO $upgrade_preflight$
BEGIN
  IF pg_catalog.to_regprocedure('public.get_public_general_topic_page(jsonb,integer)') IS NULL THEN
    RAISE EXCEPTION 'Missing public.get_public_general_topic_page(jsonb,integer); apply the supported prior schema upgrade first.';
  END IF;
  IF pg_catalog.to_regprocedure('public.get_user_analytics_consent(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Missing public.get_user_analytics_consent(uuid); apply the supported prior schema upgrade first.';
  END IF;
END;
$upgrade_preflight$;

-- The ranked feed is an expensive SECURITY DEFINER query. Clients must use
-- /api/content/general-feed, where trusted-IP rate limiting is enforced.
ALTER FUNCTION public.get_public_general_topic_page(jsonb,integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_general_topic_page(jsonb,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_general_topic_page(jsonb,integer) TO service_role;

-- Keep the displayed Personalisation state aligned with the active consent
-- version. An old or reset consent row must not be reported as enabled.
CREATE OR REPLACE FUNCTION public.get_user_analytics_consent(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_consent catho_private.user_analytics_consents%ROWTYPE;
  v_personalization_enabled boolean := false;
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users AS account WHERE account.id = p_user_id) THEN
    RAISE EXCEPTION 'Invalid account for analytics consent lookup' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.to_regclass('catho_private.user_personalization_consents') IS NOT NULL THEN
    SELECT coalesce(pc.enabled AND pc.consent_version = '2026-11-22-v7', false) INTO v_personalization_enabled
    FROM (SELECT p_user_id AS user_id) AS actor
    LEFT JOIN catho_private.user_personalization_consents AS pc ON pc.user_id = actor.user_id;
  END IF;
  SELECT * INTO v_consent
  FROM catho_private.user_analytics_consents AS consent
  WHERE consent.user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'serviceImprovement', false,
      'sponsorMeasurement', false,
      'updatedAt', NULL,
      'version', 3,
      'exists', false,
      'personalizationEnabled', v_personalization_enabled
    );
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'serviceImprovement', v_consent.service_improvement,
    'sponsorMeasurement', v_consent.sponsor_measurement,
    'updatedAt', v_consent.updated_at,
    'version', v_consent.consent_version,
    'exists', true,
    'personalizationEnabled', v_personalization_enabled
  );
END;
$function$;
ALTER FUNCTION public.get_user_analytics_consent(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_user_analytics_consent(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_analytics_consent(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
