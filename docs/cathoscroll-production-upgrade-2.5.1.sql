-- CathoScroll 2.5.1 existing-production database hardening.
-- Apply this complete script AFTER the 2.5.1 application is deployed and verified.
-- Before deployment, run docs/cathoscroll-production-prepare-2.5.1.sql to grant
-- service_role access without interrupting the currently deployed client caller.
-- This final script revokes client execution only after the new server caller is live.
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
CREATE OR REPLACE FUNCTION public.get_public_general_topic_page(feed_cursor jsonb DEFAULT NULL::jsonb, page_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- AQA-style pseudocode:
-- 1. Reject an invalid page size or malformed/oversized continuation cursor.
-- 2. For a new feed, initialise each published category with served=0 and offset=0.
-- 3. Score every published topic once for this page using recent opt-in feed
--    signals, likes, bookmarks, comments, recency decay and an exploration bonus.
-- 4. Sort each category's topics by score, then use the cursor to select the
--    next topic from the least-served category.
-- 5. After two consecutive topics from one category, prefer another category
--    when one has an available topic.
-- 6. Advance only the selected category's served count and offset, then return
--    the page and a bounded cursor for the next request.
--
-- Approximate complexity: O(T log T + P*C*(log T + log C)) time and O(T+C)
-- space, where T is published topics, P is the page limit (maximum 50), and C
-- is published categories (maximum 200). The per-slot category selection uses
-- indexed topic-ID lookups instead of rescanning each category's ranked array.
-- Indexed aggregate reads affect practical cost but are not expanded here.
DECLARE
  state jsonb;
  categories jsonb;
  ranked_topics jsonb := '{}'::jsonb;
  chosen record;
  items jsonb := '[]'::jsonb;
  last_category text;
  streak integer;
  item_count integer := 0;
  initial_page boolean := feed_cursor IS NULL OR feed_cursor = 'null'::jsonb;
BEGIN
  IF page_limit IS NULL OR page_limit < 1 OR page_limit > 50 THEN
    RAISE EXCEPTION 'Invalid general-feed page size' USING ERRCODE = '22023';
  END IF;

  IF initial_page THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'served', 0, 'offset', 0) ORDER BY c.slug), '[]'::jsonb)
    INTO categories FROM public.categories c WHERE c.is_published;
    state := jsonb_build_object('categories', categories, 'last', NULL, 'streak', 0);
  ELSE
    state := feed_cursor;
  END IF;

  IF jsonb_typeof(state) IS DISTINCT FROM 'object'
     OR NOT (state ?& ARRAY['categories','last','streak'])
     OR octet_length(state::text) > 32768
     OR jsonb_typeof(state->'categories') IS DISTINCT FROM 'array'
     OR jsonb_array_length(state->'categories') > 200
     OR jsonb_typeof(state->'streak') IS DISTINCT FROM 'number'
     OR coalesce(state->>'streak','') !~ '^[0-2]$'
     OR (state->'last' <> 'null'::jsonb AND (
       jsonb_typeof(state->'last') IS DISTINCT FROM 'string'
       OR state->>'last' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       OR length(state->>'last') > 100
     )) THEN
    RAISE EXCEPTION 'Invalid general-feed cursor' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(state->'categories') a(entry)
    WHERE jsonb_typeof(entry) IS DISTINCT FROM 'object'
      OR NOT (entry ?& ARRAY['slug','served','offset'])
      OR jsonb_typeof(entry->'slug') IS DISTINCT FROM 'string'
      OR entry->>'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      OR length(entry->>'slug') > 100
      OR jsonb_typeof(entry->'served') IS DISTINCT FROM 'number'
      OR coalesce(entry->>'served','') !~ '^[0-9]{1,9}$'
      OR jsonb_typeof(entry->'offset') IS DISTINCT FROM 'number'
      OR coalesce(entry->>'offset','') !~ '^[0-9]{1,9}$'
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(state->'categories') a(entry)
    GROUP BY entry->>'slug' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Invalid general-feed category cursor' USING ERRCODE = '22023';
  END IF;

  categories := state->'categories';
  last_category := state->>'last';
  streak := (state->>'streak')::integer;

  -- Compute each topic score once per requested page, not once per feed slot.
  SELECT coalesce(jsonb_object_agg(category_slug, topic_ids), '{}'::jsonb)
  INTO ranked_topics
  FROM (
    SELECT category_slug,
      jsonb_agg(topic_id ORDER BY rank_score DESC, order_index, topic_id) AS topic_ids
    FROM (
      SELECT t.id AS topic_id, t.category_slug, t.order_index,
        (
          coalesce((
            SELECT sum(
              d.viewable_impressions * exp(-greatest(0, current_date-d.event_date)::numeric / 45.0)
              + d.impressions * 0.12 * exp(-greatest(0, current_date-d.event_date)::numeric / 45.0)
              + d.completions * 2.0 * exp(-greatest(0, current_date-d.event_date)::numeric / 45.0)
              + least(d.active_duration_ms, 3600000)::numeric / 60000.0 * 0.18
                * exp(-greatest(0, current_date-d.event_date)::numeric / 45.0)
              - d.skips * 0.35 * exp(-greatest(0, current_date-d.event_date)::numeric / 45.0)
            )
            FROM (
              SELECT d.event_date,d.viewable_impressions,d.impressions,d.completions,d.active_duration_ms,d.skips,d.entity_id
              FROM catho_private.feed_analytics_daily d
            ) d
            WHERE d.entity_id=t.id AND d.event_date >= current_date-89
          ),0)
          + ln(1 + (SELECT count(*) FROM public.topic_likes l WHERE l.topic_id=t.id)) * 1.2
          + ln(1 + (SELECT count(*) FROM public.bookmarks b WHERE b.topic_id=t.id)) * 1.0
          + ln(1 + (SELECT count(*) FROM public.comments cm WHERE cm.topic_id=t.id
            AND cm.parent_id IS NULL AND cm.is_deleted=false)) * 0.8
          + 2.0 / sqrt(1 + coalesce((
            SELECT sum(d.viewable_impressions) FROM (
              SELECT d.event_date,d.viewable_impressions,d.impressions,d.completions,d.active_duration_ms,d.skips,d.entity_id
              FROM catho_private.feed_analytics_daily d
            ) d
            WHERE d.entity_id=t.id AND d.event_date >= current_date-89
          ),0))
        )::numeric AS rank_score
      FROM public.topics t
      JOIN public.categories c ON c.slug=t.category_slug AND c.is_published
      WHERE t.is_published
    ) scored
    GROUP BY category_slug
  ) grouped_topics;

  WHILE item_count < page_limit LOOP
    SELECT a.ordinality::integer - 1 AS position, a.entry,
      t.id, t.slug, t.order_index, t.question, t.answer, t.explanation,
      t.catechism_paragraphs, t.catechism_text, t.scripture_reference,
      t.scripture_text, c.name AS category_name, c.slug AS category_slug
    INTO chosen
    FROM jsonb_array_elements(categories) WITH ORDINALITY a(entry, ordinality)
    JOIN public.categories c ON c.slug=a.entry->>'slug' AND c.is_published
    JOIN public.topics t
      ON t.id = ((ranked_topics -> c.slug) ->> ((a.entry ->> 'offset')::integer))
     AND t.category_slug = c.slug
     AND t.is_published
    ORDER BY
      CASE WHEN streak >= 2 AND c.slug=last_category THEN 1 ELSE 0 END,
      (a.entry->>'served')::integer,
      c.slug
    LIMIT 1;

    IF NOT FOUND THEN EXIT; END IF;

    items := items || jsonb_build_array(jsonb_build_object(
      'id',chosen.id,'slug',chosen.slug,'category',chosen.category_name,
      'categorySlug',chosen.category_slug,
      'question',chosen.question,'answer',chosen.answer,'explanation',chosen.explanation,
      'catechism',jsonb_build_object(
        'paragraphs',coalesce(chosen.catechism_paragraphs,ARRAY[]::text[]),
        'text',chosen.catechism_text
      ),
      'scripture',jsonb_build_object(
        'reference',chosen.scripture_reference,'text',chosen.scripture_text
      )
    ));

    categories := jsonb_set(categories,ARRAY[chosen.position::text],
      chosen.entry || jsonb_build_object(
        'served',(chosen.entry->>'served')::integer+1,
        'offset',(chosen.entry->>'offset')::integer+1
      ));

    IF chosen.category_slug=last_category THEN
      streak:=least(streak+1,2);
    ELSE
      last_category:=chosen.category_slug;
      streak:=1;
    END IF;
    item_count:=item_count+1;
  END LOOP;

  RETURN jsonb_build_object(
    'topics',items,
    'nextCursor',CASE WHEN item_count=page_limit THEN
      jsonb_build_object('categories',categories,'last',last_category,'streak',streak)
      ELSE NULL END
  );
END;
$function$;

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
