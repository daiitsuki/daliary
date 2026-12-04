-- Migration: Add Multiple Timetables per User (max 5, active flag, duplicate RPC)

-- 1. Create public.timetables table
CREATE TABLE IF NOT EXISTS public.timetables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 30),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timetables_couple_id
  ON public.timetables(couple_id);

CREATE INDEX IF NOT EXISTS idx_timetables_owner_id
  ON public.timetables(owner_id);

-- Enforce at most 1 active (representative) timetable per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_timetables_one_active_per_owner
  ON public.timetables(owner_id)
  WHERE (is_active = true);

-- Keep updated_at fresh using existing timetable trigger function
DROP TRIGGER IF EXISTS timetables_updated_at ON public.timetables;
CREATE TRIGGER timetables_updated_at
  BEFORE UPDATE ON public.timetables
  FOR EACH ROW EXECUTE FUNCTION public.handle_timetable_updated_at();

-- 2. Enforce max 5 timetables per user & auto-activate first timetable
CREATE OR REPLACE FUNCTION public.handle_timetable_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.owner_id::text));

  SELECT count(*) INTO v_count
  FROM public.timetables
  WHERE owner_id = NEW.owner_id;

  IF v_count >= 5 THEN
    RAISE EXCEPTION '시간표는 최대 5개까지 만들 수 있습니다.';
  END IF;

  IF v_count = 0 THEN
    NEW.is_active := true;
  END IF;

  NEW.name := trim(NEW.name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS timetables_before_insert ON public.timetables;
CREATE TRIGGER timetables_before_insert
  BEFORE INSERT ON public.timetables
  FOR EACH ROW EXECUTE FUNCTION public.handle_timetable_before_insert();

-- Promote another timetable if the active one is deleted
CREATE OR REPLACE FUNCTION public.handle_timetable_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_next_id uuid;
BEGIN
  IF OLD.is_active THEN
    SELECT id INTO v_next_id
    FROM public.timetables
    WHERE owner_id = OLD.owner_id
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_next_id IS NOT NULL THEN
      UPDATE public.timetables
      SET is_active = true
      WHERE id = v_next_id;
    END IF;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS timetables_after_delete ON public.timetables;
CREATE TRIGGER timetables_after_delete
  AFTER DELETE ON public.timetables
  FOR EACH ROW EXECUTE FUNCTION public.handle_timetable_after_delete();

-- 3. Add timetable_id to timetable_blocks & backfill existing data
ALTER TABLE public.timetable_blocks
  ADD COLUMN IF NOT EXISTS timetable_id uuid REFERENCES public.timetables(id) ON DELETE CASCADE;

INSERT INTO public.timetables (couple_id, owner_id, name, is_active)
SELECT DISTINCT ON (b.writer_id) b.couple_id, b.writer_id, '기본 시간표', true
FROM public.timetable_blocks b
WHERE b.timetable_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.timetables t WHERE t.owner_id = b.writer_id
  )
ORDER BY b.writer_id, b.created_at ASC;

UPDATE public.timetable_blocks b
SET timetable_id = COALESCE(
  (
    SELECT t.id
    FROM public.timetables t
    WHERE t.owner_id = b.writer_id AND t.is_active = true
    LIMIT 1
  ),
  (
    SELECT t.id
    FROM public.timetables t
    WHERE t.owner_id = b.writer_id
    ORDER BY t.created_at ASC
    LIMIT 1
  )
)
WHERE b.timetable_id IS NULL;

ALTER TABLE public.timetable_blocks
  ALTER COLUMN timetable_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_timetable_blocks_timetable_id
  ON public.timetable_blocks(timetable_id);

-- 4. Grants & RLS policies
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.timetables TO authenticated, service_role;

ALTER TABLE public.timetables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "couple members can select timetables" ON public.timetables;
CREATE POLICY "couple members can select timetables"
  ON public.timetables AS permissive FOR SELECT TO public
  USING (
    couple_id IN (
      SELECT profiles.couple_id
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "owner can insert timetables" ON public.timetables;
CREATE POLICY "owner can insert timetables"
  ON public.timetables AS permissive FOR INSERT TO public
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND couple_id IN (
      SELECT profiles.couple_id
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "owner can update timetables" ON public.timetables;
CREATE POLICY "owner can update timetables"
  ON public.timetables AS permissive FOR UPDATE TO public
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "owner can delete timetables" ON public.timetables;
CREATE POLICY "owner can delete timetables"
  ON public.timetables AS permissive FOR DELETE TO public
  USING (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "writer can insert timetable_blocks" ON public.timetable_blocks;
CREATE POLICY "writer can insert timetable_blocks"
  ON public.timetable_blocks AS permissive FOR INSERT TO public
  WITH CHECK (
    writer_id = (SELECT auth.uid())
    AND couple_id IN (
      SELECT profiles.couple_id
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.timetables t
      WHERE t.id = timetable_blocks.timetable_id
        AND t.owner_id = (SELECT auth.uid())
        AND t.couple_id = timetable_blocks.couple_id
    )
  );

DROP POLICY IF EXISTS "writer can update timetable_blocks" ON public.timetable_blocks;
CREATE POLICY "writer can update timetable_blocks"
  ON public.timetable_blocks AS permissive FOR UPDATE TO public
  USING (writer_id = (SELECT auth.uid()))
  WITH CHECK (
    writer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.timetables t
      WHERE t.id = timetable_blocks.timetable_id
        AND t.owner_id = (SELECT auth.uid())
    )
  );

-- 5. RPCs for atomic active switching & timetable duplication
CREATE OR REPLACE FUNCTION public.set_active_timetable(p_timetable_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT owner_id INTO v_owner_id
  FROM public.timetables
  WHERE id = p_timetable_id;

  IF v_owner_id IS NULL OR v_owner_id <> v_uid THEN
    RAISE EXCEPTION '권한이 없거나 존재하지 않는 시간표입니다.';
  END IF;

  UPDATE public.timetables
  SET is_active = false
  WHERE owner_id = v_uid
    AND is_active = true
    AND id <> p_timetable_id;

  UPDATE public.timetables
  SET is_active = true
  WHERE id = p_timetable_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_active_timetable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_active_timetable(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.duplicate_timetable(
  p_source_id uuid,
  p_new_name text,
  p_set_active boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_source public.timetables%ROWTYPE;
  v_count integer;
  v_new_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_source
  FROM public.timetables
  WHERE id = p_source_id;

  IF v_source.id IS NULL OR v_source.owner_id <> v_uid THEN
    RAISE EXCEPTION '복제할 본인 시간표를 찾을 수 없습니다.';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.timetables
  WHERE owner_id = v_uid;

  IF v_count >= 5 THEN
    RAISE EXCEPTION '시간표는 최대 5개까지 만들 수 있습니다.';
  END IF;

  IF p_set_active THEN
    UPDATE public.timetables
    SET is_active = false
    WHERE owner_id = v_uid AND is_active = true;
  END IF;

  INSERT INTO public.timetables (couple_id, owner_id, name, is_active)
  VALUES (v_source.couple_id, v_uid, trim(p_new_name), p_set_active)
  RETURNING id INTO v_new_id;

  INSERT INTO public.timetable_blocks (
    couple_id, writer_id, timetable_id, title, day_of_week,
    start_time, end_time, place_name, place_address, color, memo
  )
  SELECT
    v_source.couple_id, v_uid, v_new_id, title, day_of_week,
    start_time, end_time, place_name, place_address, color, memo
  FROM public.timetable_blocks
  WHERE timetable_id = p_source_id;

  RETURN v_new_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.duplicate_timetable(uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.duplicate_timetable(uuid, text, boolean) TO authenticated, service_role;

-- Protect trigger functions from direct REST execution
REVOKE EXECUTE ON FUNCTION public.handle_timetable_before_insert() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_timetable_after_delete() FROM PUBLIC;
