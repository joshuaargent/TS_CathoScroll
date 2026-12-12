-- HISTORICAL CathoScroll moderation undo/redo production upgrade.
-- Applied to the existing production database on 2026-12-03 and retained as
-- an audit/review record. Do NOT rerun against the current production project.
-- Fresh installations must use docs/cathoscroll-database-bootstrap.sql.
-- Scope: report review actions (dismiss/resolve/hide). Ban and appeal decisions
-- are intentionally not reversible through this stack because they can affect
-- multiple comments and concurrent moderation decisions.
BEGIN;

CREATE TABLE IF NOT EXISTS catho_private.admin_moderation_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id uuid NOT NULL,  -- Retained as an audit identifier; must not block account deletion.
  action_type text NOT NULL CHECK (action_type = 'comment_report_review'),
  report_id bigint NOT NULL,
  before_report jsonb NOT NULL,
  after_report jsonb NOT NULL,
  comment_id bigint,
  before_comment_deleted boolean,
  after_comment_deleted boolean,
  undone_at timestamptz,
  undone_by uuid,
  redone_at timestamptz,
  redone_by uuid,
  redo_invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- History stores actor UUIDs as immutable audit identifiers. Foreign keys with
-- ON DELETE RESTRICT would prevent an administrator account from being deleted.
ALTER TABLE catho_private.admin_moderation_history
  DROP CONSTRAINT IF EXISTS admin_moderation_history_actor_user_id_fkey,
  DROP CONSTRAINT IF EXISTS admin_moderation_history_undone_by_fkey,
  DROP CONSTRAINT IF EXISTS admin_moderation_history_redone_by_fkey;

ALTER TABLE catho_private.admin_moderation_history
  ADD COLUMN IF NOT EXISTS redo_invalidated_at timestamptz;

CREATE INDEX IF NOT EXISTS admin_moderation_history_actor_stack_idx
  ON catho_private.admin_moderation_history(actor_user_id, id DESC);

CREATE OR REPLACE FUNCTION public.admin_review_comment_report(
  target_report_id bigint,
  review_action text,
  reviewer_user_id uuid,
  review_note text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  report_before jsonb;
  report_after jsonb;
  target_comment_id bigint;
  comment_before boolean;
  comment_after boolean;
  current_status text;
  next_status text;
BEGIN
  IF review_action IS NULL OR review_action NOT IN ('dismiss', 'resolve', 'hide') THEN
    RAISE EXCEPTION 'Invalid report action' USING ERRCODE = '22023';
  END IF;
  IF review_note IS NOT NULL AND char_length(review_note) > 1000 THEN
    RAISE EXCEPTION 'Admin note is too long' USING ERRCODE = '22023';
  END IF;
  IF reviewer_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = reviewer_user_id
  ) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE = '42501';
  END IF;

  -- Serialize this administrator's history mutations across concurrent requests.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(reviewer_user_id::text, 0)
  );

  SELECT jsonb_build_object(
      'status', r.status, 'admin_note', r.admin_note,
      'reviewed_by', r.reviewed_by, 'reviewed_at', r.reviewed_at,
      'comment_id', r.comment_id
    ), r.comment_id, r.status
    INTO report_before, target_comment_id, current_status
    FROM public.comment_reports r
    WHERE r.id = target_report_id
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002'; END IF;
  IF current_status NOT IN ('pending', 'reviewing') THEN
    RAISE EXCEPTION 'Report has already been reviewed' USING ERRCODE = '23505';
  END IF;

  SELECT c.is_deleted INTO comment_before
    FROM public.comments c WHERE c.id = target_comment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reported comment not found' USING ERRCODE = 'P0002';
  END IF;

  IF review_action = 'hide' THEN
    UPDATE public.comments SET is_deleted = true WHERE id = target_comment_id;
  END IF;
  next_status := CASE WHEN review_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END;
  UPDATE public.comment_reports
    SET status = next_status,
        admin_note = NULLIF(btrim(review_note), ''),
        reviewed_by = reviewer_user_id,
        reviewed_at = now()
    WHERE id = target_report_id
    RETURNING jsonb_build_object(
      'status', comment_reports.status,
      'admin_note', comment_reports.admin_note,
      'reviewed_by', comment_reports.reviewed_by,
      'reviewed_at', comment_reports.reviewed_at,
      'comment_id', comment_reports.comment_id
    ) INTO report_after;
  SELECT c.is_deleted INTO comment_after FROM public.comments c WHERE c.id = target_comment_id;

  -- A new review permanently abandons this actor's undone redo branch.
  UPDATE catho_private.admin_moderation_history
    SET redo_invalidated_at = now()
    WHERE actor_user_id = reviewer_user_id AND undone_at IS NOT NULL
      AND redone_at IS NULL AND redo_invalidated_at IS NULL;

  INSERT INTO catho_private.admin_moderation_history
    (actor_user_id, action_type, report_id, before_report, after_report,
     comment_id, before_comment_deleted, after_comment_deleted)
  VALUES
    (reviewer_user_id, 'comment_report_review', target_report_id, report_before,
     report_after, target_comment_id, comment_before, comment_after);
  RETURN next_status;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_undo_redo_comment_report(
  p_actor_user_id uuid,
  p_direction text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  h catho_private.admin_moderation_history%ROWTYPE;
  desired_report jsonb;
  desired_deleted boolean;
  current_report jsonb;
  current_deleted boolean;
BEGIN
  IF p_direction IS NULL OR p_direction NOT IN ('undo', 'redo') THEN
    RAISE EXCEPTION 'Invalid history direction' USING ERRCODE = '22023';
  END IF;
  IF p_actor_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE = '42501';
  END IF;

  -- Use the same actor lock as review writes to preserve one linear history stack.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_actor_user_id::text, 0)
  );

  IF p_direction = 'undo' THEN
    SELECT * INTO h FROM catho_private.admin_moderation_history
      WHERE actor_user_id = p_actor_user_id AND undone_at IS NULL
      ORDER BY id DESC LIMIT 1 FOR UPDATE;
  ELSE
    SELECT * INTO h FROM catho_private.admin_moderation_history
      WHERE actor_user_id = p_actor_user_id AND undone_at IS NOT NULL
        AND redone_at IS NULL AND redo_invalidated_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM catho_private.admin_moderation_history newer WHERE newer.actor_user_id = p_actor_user_id AND newer.id > catho_private.admin_moderation_history.id AND newer.undone_at IS NULL)
      ORDER BY id ASC LIMIT 1 FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('changed', false, 'direction', p_direction); END IF;

  SELECT to_jsonb(r) INTO current_report FROM public.comment_reports r
    WHERE r.id = h.report_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report no longer exists' USING ERRCODE = 'P0002'; END IF;
  SELECT c.is_deleted INTO current_deleted FROM public.comments c
    WHERE c.id = h.comment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comment no longer exists' USING ERRCODE = 'P0002'; END IF;

  IF p_direction = 'undo' THEN
    desired_report := h.before_report;
    desired_deleted := h.before_comment_deleted;
    IF current_report->'status' IS DISTINCT FROM h.after_report->'status'
       OR current_report->'comment_id' IS DISTINCT FROM h.after_report->'comment_id'
       OR current_report->'admin_note' IS DISTINCT FROM h.after_report->'admin_note'
       OR current_report->'reviewed_by' IS DISTINCT FROM h.after_report->'reviewed_by'
       OR current_report->'reviewed_at' IS DISTINCT FROM h.after_report->'reviewed_at'
       OR current_deleted IS DISTINCT FROM h.after_comment_deleted THEN
      RAISE EXCEPTION 'Cannot undo: report or comment changed after this action' USING ERRCODE = '40001';
    END IF;
    UPDATE public.comment_reports SET
      status = desired_report->>'status',
      admin_note = desired_report->>'admin_note',
      reviewed_by = NULLIF(desired_report->>'reviewed_by','')::uuid,
      reviewed_at = NULLIF(desired_report->>'reviewed_at','')::timestamptz
      WHERE id = h.report_id;
    UPDATE public.comments SET is_deleted = desired_deleted WHERE id = h.comment_id;
    UPDATE catho_private.admin_moderation_history
      SET undone_at = now(), undone_by = p_actor_user_id, redone_at = NULL, redone_by = NULL WHERE id = h.id;
  ELSE
    desired_report := h.after_report;
    desired_deleted := h.after_comment_deleted;
    IF current_report->'status' IS DISTINCT FROM h.before_report->'status'
       OR current_report->'comment_id' IS DISTINCT FROM h.before_report->'comment_id'
       OR current_report->'admin_note' IS DISTINCT FROM h.before_report->'admin_note'
       OR current_report->'reviewed_by' IS DISTINCT FROM h.before_report->'reviewed_by'
       OR current_report->'reviewed_at' IS DISTINCT FROM h.before_report->'reviewed_at'
       OR current_deleted IS DISTINCT FROM h.before_comment_deleted THEN
      RAISE EXCEPTION 'Cannot redo: report or comment changed after undo' USING ERRCODE = '40001';
    END IF;
    UPDATE public.comment_reports SET
      status = desired_report->>'status',
      admin_note = desired_report->>'admin_note',
      reviewed_by = NULLIF(desired_report->>'reviewed_by','')::uuid,
      reviewed_at = NULLIF(desired_report->>'reviewed_at','')::timestamptz
      WHERE id = h.report_id;
    UPDATE public.comments SET is_deleted = desired_deleted WHERE id = h.comment_id;
    UPDATE catho_private.admin_moderation_history
      SET undone_at = NULL, undone_by = NULL, redone_at = now(), redone_by = p_actor_user_id WHERE id = h.id;
  END IF;
  RETURN jsonb_build_object('changed', true, 'direction', p_direction, 'reportId', h.report_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_undo_redo_comment_report(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_redo_comment_report(uuid, text) TO service_role;
REVOKE ALL ON TABLE catho_private.admin_moderation_history FROM PUBLIC, anon, authenticated, service_role;


-- Harden appeal approval: require the linked ban to still be active and update it
-- before marking the appeal approved. A stale appeal must not appear approved
-- while its restriction remains active.
CREATE OR REPLACE FUNCTION public.admin_review_comment_ban_appeal(
  target_appeal_id bigint, approve_appeal boolean, reviewer_user_id uuid,
  review_note text, restore_hidden_comments boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  target_user_id uuid; target_ban_id bigint; current_status text;
  next_status text; changed_ban_id bigint;
BEGIN
  IF approve_appeal IS NULL OR reviewer_user_id IS NULL
     OR (review_note IS NOT NULL AND char_length(review_note) > 1000)
     OR restore_hidden_comments IS NULL THEN
    RAISE EXCEPTION 'Invalid appeal decision' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = reviewer_user_id) THEN
    RAISE EXCEPTION 'Admin role required' USING ERRCODE = '42501';
  END IF;
  SELECT a.user_id, a.ban_id, a.status INTO target_user_id, target_ban_id, current_status
    FROM public.comment_ban_appeals a WHERE a.id = target_appeal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appeal not found' USING ERRCODE = 'P0002'; END IF;
  IF current_status <> 'pending' THEN
    RAISE EXCEPTION 'Appeal has already been reviewed' USING ERRCODE = '23505';
  END IF;
  next_status := CASE WHEN approve_appeal THEN 'approved' ELSE 'dismissed' END;
  IF approve_appeal THEN
    UPDATE public.user_comment_bans SET unbanned_at = now(), unbanned_by = reviewer_user_id,
      unban_reason = 'Appeal approved'
      WHERE id = target_ban_id AND user_id = target_user_id AND unbanned_at IS NULL
      RETURNING id INTO changed_ban_id;
    IF changed_ban_id IS NULL THEN
      RAISE EXCEPTION 'Appeal has no active linked restriction' USING ERRCODE = '40001';
    END IF;
    IF restore_hidden_comments THEN
      UPDATE public.comments AS comment SET is_deleted = hidden.was_deleted
        FROM public.user_comment_ban_hidden_comments AS hidden
        WHERE hidden.ban_id = target_ban_id AND hidden.comment_id = comment.id
          AND comment.is_deleted = true;
    END IF;
  END IF;
  UPDATE public.comment_ban_appeals SET status = next_status,
    admin_note = NULLIF(btrim(review_note), ''), reviewed_by = reviewer_user_id,
    reviewed_at = now() WHERE id = target_appeal_id;
  RETURN next_status;
END;
$function$;

COMMIT;
