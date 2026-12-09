CREATE TABLE IF NOT EXISTS public.receipt_scan_usage (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    free_scans_used integer NOT NULL DEFAULT 0 CHECK (free_scans_used >= 0),
    reserved_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.receipt_scan_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.receipt_scan_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.receipt_scan_usage TO service_role;

-- Conditional row update is the atomic step: concurrent callers serialize on the row lock and re-check the predicate.
CREATE OR REPLACE FUNCTION public.reserve_free_receipt_scan(p_user_id uuid, p_limit integer, p_lock_seconds integer)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_used integer;
BEGIN
    INSERT INTO public.receipt_scan_usage (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
    UPDATE public.receipt_scan_usage
    SET reserved_at = pg_catalog.now(), updated_at = pg_catalog.now()
    WHERE user_id = p_user_id
        AND free_scans_used < p_limit
        AND (reserved_at IS NULL OR reserved_at < pg_catalog.now() - pg_catalog.make_interval(secs => p_lock_seconds));
    IF FOUND THEN RETURN 'reserved'; END IF;
    SELECT free_scans_used INTO v_used FROM public.receipt_scan_usage WHERE user_id = p_user_id;
    IF v_used >= p_limit THEN RETURN 'exhausted'; END IF;
    RETURN 'in_progress';
END;
$$;

CREATE OR REPLACE FUNCTION public.commit_free_receipt_scan(p_user_id uuid)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    UPDATE public.receipt_scan_usage
    SET free_scans_used = free_scans_used + 1, reserved_at = NULL, updated_at = pg_catalog.now()
    WHERE user_id = p_user_id AND reserved_at IS NOT NULL
    RETURNING free_scans_used;
$$;

CREATE OR REPLACE FUNCTION public.release_free_receipt_scan(p_user_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    UPDATE public.receipt_scan_usage SET reserved_at = NULL, updated_at = pg_catalog.now()
    WHERE user_id = p_user_id;
$$;

REVOKE ALL ON FUNCTION public.reserve_free_receipt_scan(uuid, integer, integer),
    public.commit_free_receipt_scan(uuid), public.release_free_receipt_scan(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_free_receipt_scan(uuid, integer, integer),
    public.commit_free_receipt_scan(uuid), public.release_free_receipt_scan(uuid)
    TO service_role;
