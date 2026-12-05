-- Migration: Add Recurring Schedules Support (Schema, Occurrence Matcher, RPCs, Cron & Trigger Updates)

-- 1. Extend public.schedules with recurrence & exception columns
ALTER TABLE public.schedules
  ADD COLUMN IF NOT EXISTS recurrence_type text,
  ADD COLUMN IF NOT EXISTS recurrence_interval integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS recurrence_days_of_week smallint[],
  ADD COLUMN IF NOT EXISTS recurrence_end_date date,
  ADD COLUMN IF NOT EXISTS excluded_dates date[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS parent_schedule_id uuid REFERENCES public.schedules(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS original_date date;

ALTER TABLE public.schedules
  DROP CONSTRAINT IF EXISTS schedules_recurrence_type_check,
  ADD CONSTRAINT schedules_recurrence_type_check
    CHECK (recurrence_type IS NULL OR recurrence_type IN ('daily', 'weekly', 'monthly', 'yearly'));

ALTER TABLE public.schedules
  DROP CONSTRAINT IF EXISTS schedules_recurrence_interval_check,
  ADD CONSTRAINT schedules_recurrence_interval_check
    CHECK (recurrence_interval >= 1);

ALTER TABLE public.schedules
  DROP CONSTRAINT IF EXISTS schedules_recurrence_days_check,
  ADD CONSTRAINT schedules_recurrence_days_check
    CHECK (
      recurrence_days_of_week IS NULL
      OR (cardinality(recurrence_days_of_week) > 0 AND recurrence_days_of_week <@ ARRAY[0,1,2,3,4,5,6]::smallint[])
    );

ALTER TABLE public.schedules
  DROP CONSTRAINT IF EXISTS schedules_recurrence_end_after_start,
  ADD CONSTRAINT schedules_recurrence_end_after_start
    CHECK (recurrence_end_date IS NULL OR recurrence_end_date >= start_date);

CREATE INDEX IF NOT EXISTS idx_schedules_parent_schedule_id
  ON public.schedules(parent_schedule_id)
  WHERE parent_schedule_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_schedules_unique_exception_per_date
  ON public.schedules(parent_schedule_id, original_date)
  WHERE parent_schedule_id IS NOT NULL AND original_date IS NOT NULL;

-- 2. Single source of truth: determine if a schedule (single or recurring) occurs on target_date
CREATE OR REPLACE FUNCTION public.schedule_occurs_on(
  s public.schedules,
  target_date date
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_duration integer;
  v_offset integer;
  v_occ_start date;
  v_days smallint[];
  v_occ_dow smallint;
  v_start_week date;
  v_occ_week date;
  v_week_diff integer;
  v_months_diff integer;
  v_years_diff integer;
  v_last_day integer;
  v_expected_day integer;
BEGIN
  IF s.recurrence_type IS NULL THEN
    RETURN target_date >= s.start_date AND target_date <= s.end_date;
  END IF;

  IF target_date < s.start_date THEN
    RETURN false;
  END IF;

  v_duration := GREATEST(0, s.end_date - s.start_date);

  FOR v_offset IN 0 .. v_duration LOOP
    v_occ_start := target_date - v_offset;

    IF v_occ_start < s.start_date THEN
      CONTINUE;
    END IF;

    IF s.recurrence_end_date IS NOT NULL AND v_occ_start > s.recurrence_end_date THEN
      CONTINUE;
    END IF;

    IF s.excluded_dates IS NOT NULL AND v_occ_start = ANY(s.excluded_dates) THEN
      CONTINUE;
    END IF;

    IF s.recurrence_type = 'daily' THEN
      IF ((v_occ_start - s.start_date) % s.recurrence_interval) = 0 THEN
        RETURN true;
      END IF;

    ELSIF s.recurrence_type = 'weekly' THEN
      v_days := COALESCE(s.recurrence_days_of_week, ARRAY[EXTRACT(DOW FROM s.start_date)::smallint]);
      v_occ_dow := EXTRACT(DOW FROM v_occ_start)::smallint;

      IF v_occ_dow = ANY(v_days) THEN
        v_start_week := s.start_date - EXTRACT(DOW FROM s.start_date)::integer;
        v_occ_week := v_occ_start - v_occ_dow::integer;
        v_week_diff := (v_occ_week - v_start_week) / 7;

        IF v_week_diff >= 0 AND (v_week_diff % s.recurrence_interval) = 0 THEN
          RETURN true;
        END IF;
      END IF;

    ELSIF s.recurrence_type = 'monthly' THEN
      v_months_diff :=
        (EXTRACT(YEAR FROM v_occ_start)::integer - EXTRACT(YEAR FROM s.start_date)::integer) * 12
        + (EXTRACT(MONTH FROM v_occ_start)::integer - EXTRACT(MONTH FROM s.start_date)::integer);

      IF v_months_diff >= 0 AND (v_months_diff % s.recurrence_interval) = 0 THEN
        v_last_day := EXTRACT(DAY FROM (date_trunc('month', v_occ_start)::date + INTERVAL '1 month - 1 day'))::integer;
        v_expected_day := LEAST(EXTRACT(DAY FROM s.start_date)::integer, v_last_day);

        IF EXTRACT(DAY FROM v_occ_start)::integer = v_expected_day THEN
          RETURN true;
        END IF;
      END IF;

    ELSIF s.recurrence_type = 'yearly' THEN
      v_years_diff := EXTRACT(YEAR FROM v_occ_start)::integer - EXTRACT(YEAR FROM s.start_date)::integer;

      IF v_years_diff >= 0
        AND (v_years_diff % s.recurrence_interval) = 0
        AND EXTRACT(MONTH FROM v_occ_start)::integer = EXTRACT(MONTH FROM s.start_date)::integer
      THEN
        v_last_day := EXTRACT(DAY FROM (date_trunc('month', v_occ_start)::date + INTERVAL '1 month - 1 day'))::integer;
        v_expected_day := LEAST(EXTRACT(DAY FROM s.start_date)::integer, v_last_day);

        IF EXTRACT(DAY FROM v_occ_start)::integer = v_expected_day THEN
          RETURN true;
        END IF;
      END IF;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

-- 3. Home TodayScheduleCard RPC (RLS-enforced via SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.get_schedules_for_date(
  p_couple_id uuid,
  p_date date
)
RETURNS SETOF public.schedules
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT s.*
  FROM public.schedules s
  WHERE s.couple_id = p_couple_id
    AND public.schedule_occurs_on(s, p_date)
  ORDER BY s.created_at ASC;
$$;

-- 4. Update daily schedule notification cron function to evaluate recurring schedules
CREATE OR REPLACE FUNCTION public.send_daily_schedule_notifications()
RETURNS void AS $$
DECLARE
    v_today date;
    v_schedule record;
    v_user record;
    v_settings record;
BEGIN
    v_today := (now() AT TIME ZONE 'Asia/Seoul')::date;

    FOR v_schedule IN
        SELECT
            s.id AS schedule_id,
            s.couple_id,
            s.title,
            s.start_date
        FROM public.schedules s
        WHERE public.schedule_occurs_on(s, v_today)
    LOOP
        FOR v_user IN
            SELECT id AS user_id
            FROM public.profiles
            WHERE couple_id = v_schedule.couple_id
        LOOP
            SELECT * INTO v_settings
            FROM public.notification_settings
            WHERE user_id = v_user.user_id;

            IF v_settings IS NULL OR v_settings.notify_schedule_trip = true THEN
                IF NOT EXISTS (
                    SELECT 1
                    FROM public.notifications
                    WHERE user_id = v_user.user_id
                      AND couple_id = v_schedule.couple_id
                      AND type = 'daily_schedule'
                      AND (metadata->>'schedule_id') = v_schedule.schedule_id::text
                      AND (created_at AT TIME ZONE 'Asia/Seoul')::date = v_today
                ) THEN
                    INSERT INTO public.notifications (
                        user_id,
                        couple_id,
                        type,
                        title,
                        content,
                        metadata
                    ) VALUES (
                        v_user.user_id,
                        v_schedule.couple_id,
                        'daily_schedule',
                        '오늘의 일정',
                        '[' || v_schedule.title || '] 일정이 있는 날이에요!',
                        jsonb_build_object(
                            'schedule_id', v_schedule.schedule_id,
                            'url', '/calendar?date=' || TO_CHAR(v_today, 'YYYY-MM-DD')
                        )
                    );
                END IF;
            END IF;
        END LOOP;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Allow atomic RPCs to suppress per-row schedule trigger and emit 1 accurate notification
CREATE OR REPLACE FUNCTION public.handle_notification_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
    v_partner_id uuid;
    v_my_nickname text;
    v_couple_id uuid;
    v_title text;
    v_content text;
    v_type text;
    v_url text;
    v_metadata jsonb;
    v_settings record;
    v_should_notify boolean;
BEGIN
    IF (TG_TABLE_NAME = 'schedules') AND current_setting('app.skip_schedule_notification', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- 1. Sender Info
    SELECT nickname, couple_id INTO v_my_nickname, v_couple_id
    FROM public.profiles WHERE id = auth.uid();

    -- 2. Partner (Recipient)
    SELECT id INTO v_partner_id FROM public.profiles
    WHERE couple_id = v_couple_id AND id != auth.uid() LIMIT 1;

    IF v_partner_id IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

    -- 3. Settings Check
    SELECT * INTO v_settings FROM public.notification_settings WHERE user_id = v_partner_id;

    IF v_settings IS NULL THEN
        v_should_notify := TRUE;
    ELSE
        v_should_notify := v_settings.is_enabled;
    END IF;

    IF v_should_notify = FALSE THEN RETURN COALESCE(NEW, OLD); END IF;

    v_should_notify := FALSE;
    v_url := '/home';
    v_metadata := NULL;

    -- CASE 1: Answers (-> notify_communication)
    IF (TG_TABLE_NAME = 'answers') THEN
        IF v_settings IS NULL OR v_settings.notify_communication THEN
            v_type := 'question_answered';
            v_title := '오늘의 질문';
            v_content := v_my_nickname || '님이 오늘의 질문에 답변했어요!';
            v_url := '/home';
            v_should_notify := TRUE;
        END IF;

    -- CASE 1.5: Drawing Answers (-> notify_communication)
    ELSIF (TG_TABLE_NAME = 'drawing_answers') THEN
        IF v_settings IS NULL OR v_settings.notify_communication THEN
            v_type := 'drawing_answered';
            v_title := '오늘의 드로잉 질문';
            v_content := v_my_nickname || '님이 오늘의 드로잉 질문에 답변했어요!';
            v_url := '/home';
            v_should_notify := TRUE;
        END IF;

    -- CASE 2: Schedules (-> notify_schedule_trip)
    ELSIF (TG_TABLE_NAME = 'schedules') THEN
        IF v_settings IS NULL OR v_settings.notify_schedule_trip THEN
            v_type := 'schedule_change';
            v_title := '일정 변경';
            IF (TG_OP = 'INSERT') THEN
                v_content := v_my_nickname || '님이 ' || TO_CHAR(NEW.start_date, 'MM') || '월 일정을 추가했어요!';
                v_url := '/calendar?date=' || TO_CHAR(NEW.start_date, 'YYYY-MM-DD');
            ELSIF (TG_OP = 'UPDATE') THEN
                v_content := v_my_nickname || '님이 ' || TO_CHAR(NEW.start_date, 'MM') || '월 일정을 수정했어요!';
                v_url := '/calendar?date=' || TO_CHAR(NEW.start_date, 'YYYY-MM-DD');
            ELSIF (TG_OP = 'DELETE') THEN
                v_content := v_my_nickname || '님이 ' || TO_CHAR(OLD.start_date, 'MM') || '월 일정을 삭제했어요!';
                v_url := '/calendar?date=' || TO_CHAR(OLD.start_date, 'YYYY-MM-DD');
            END IF;
            v_should_notify := TRUE;
        END IF;

    -- CASE 3: Places (-> notify_schedule_trip)
    ELSIF (TG_TABLE_NAME = 'places') THEN
        IF NEW.status = 'wishlist' AND (v_settings IS NULL OR v_settings.notify_schedule_trip) THEN
            v_type := 'place_added';
            v_title := '새로운 장소 발견';
            v_content := v_my_nickname || '님이 새로운 가고 싶은 곳을 추가했어요!';
            v_url := '/places?tab=wishlist';
            v_should_notify := TRUE;
        END IF;

    -- CASE 4: Visits (-> notify_visit_verified)
    ELSIF (TG_TABLE_NAME = 'visits') THEN
        IF v_settings IS NULL OR v_settings.notify_visit_verified THEN
            v_type := 'visit_verified';
            v_title := '방문 인증 완료';
            v_content := NEW.region || '의 방문 인증이 완료되었어요!';
            v_url := '/places?tab=memory&visitId=' || NEW.id;
            v_should_notify := TRUE;
        END IF;

    -- CASE 5: Point History
    ELSIF (TG_TABLE_NAME = 'point_history') THEN
        IF NEW.type = 'level_up' AND (v_settings IS NULL OR v_settings.notify_game_activity) THEN
            v_type := 'level_up';
            v_title := '레벨 업! 🎉';
            v_content := '커플 레벨이 올랐어요! 축하합니다!';
            v_url := '/home';
            v_should_notify := TRUE;
        ELSIF NEW.type LIKE 'purchase_%' AND (v_settings IS NULL OR v_settings.notify_game_activity) THEN
            v_type := 'item_purchased';
            v_title := '아이템 구매';
            v_content := v_my_nickname || '님이 ' || REPLACE(NEW.description, ' 구매', '') || '을 구매하였습니다.';
            v_url := '/home';
            v_should_notify := TRUE;
        ELSIF NEW.type LIKE 'game_reward_%' AND (v_settings IS NULL OR v_settings.notify_game_activity) THEN
            v_type := 'game_reward';
            v_title := '게임 미션 달성';
            v_content := v_my_nickname || '님이 ' || REPLACE(NEW.description, '게임 보상: ', '') || ' 포인트를 획득했어요!';
            v_url := '/games';
            v_should_notify := TRUE;
        END IF;

    -- CASE 6: Trips (-> notify_schedule_trip)
    ELSIF (TG_TABLE_NAME = 'trips') THEN
        IF v_settings IS NULL OR v_settings.notify_schedule_trip THEN
            v_type := 'trip_change';
            v_url := '/places?tab=plans&tripId=' || NEW.id;

            IF (TG_OP = 'INSERT') THEN
                v_title := '새로운 여행 계획';
                v_content := v_my_nickname || '님이 새로운 여행을 추가했어요!';
            ELSIF (TG_OP = 'UPDATE') THEN
                v_title := '여행 계획 업데이트';
                v_content := v_my_nickname || '님이 여행 계획을 수정했어요!';
            ELSIF (TG_OP = 'DELETE') THEN
                v_title := '여행 계획 삭제';
                v_content := v_my_nickname || '님이 여행 계획을 삭제했어요!';
                v_url := '/places?tab=plans';
            END IF;

            v_should_notify := TRUE;
        END IF;

    -- CASE 7: Visit Comments
    ELSIF (TG_TABLE_NAME = 'visit_comments') THEN
        IF v_settings IS NULL OR v_settings.is_enabled THEN
            v_type := 'comment_added';
            v_title := '새로운 댓글';
            v_content := '추억 피드에 새로운 댓글이 달렸어요!';
            v_url := '/places?tab=memory&visitId=' || NEW.visit_id;
            v_metadata := jsonb_build_object('url', v_url, 'visit_id', NEW.visit_id, 'comment_id', NEW.id);
            v_should_notify := TRUE;
        END IF;

    -- CASE 8: Profiles Avatar Update
    ELSIF (TG_TABLE_NAME = 'profiles') THEN
        IF TG_OP = 'UPDATE' AND OLD.avatar_url IS DISTINCT FROM NEW.avatar_url AND NEW.avatar_url IS NOT NULL THEN
            IF v_settings IS NULL OR v_settings.is_enabled THEN
                v_type := 'profile_updated';
                v_title := '프로필 변경';
                v_content := '상대방이 프로필 사진을 변경했어요!';
                v_url := '/home';
                v_metadata := jsonb_build_object('url', v_url, 'profile_id', NEW.id);
                v_should_notify := TRUE;
            END IF;
        END IF;
    END IF;

    IF v_should_notify THEN
        IF v_metadata IS NULL THEN
            v_metadata := jsonb_build_object('url', v_url);
        END IF;

        INSERT INTO public.notifications (user_id, couple_id, type, title, content, metadata)
        VALUES (v_partner_id, v_couple_id, v_type, v_title, v_content, v_metadata);
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$function$;

-- 6. Partner notification helper derived strictly from auth.uid()
CREATE OR REPLACE FUNCTION public.notify_partner_schedule_action(
  p_action text,
  p_target_date date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid;
  v_my_nickname text;
  v_couple_id uuid;
  v_partner_id uuid;
  v_settings record;
  v_verb text;
  v_url text;
BEGIN
  v_sender_id := auth.uid();
  IF v_sender_id IS NULL THEN
    RETURN;
  END IF;

  SELECT nickname, couple_id INTO v_my_nickname, v_couple_id
  FROM public.profiles
  WHERE id = v_sender_id;

  IF v_couple_id IS NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_partner_id
  FROM public.profiles
  WHERE couple_id = v_couple_id AND id != v_sender_id
  LIMIT 1;

  IF v_partner_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_settings
  FROM public.notification_settings
  WHERE user_id = v_partner_id;

  IF v_settings IS NOT NULL AND (v_settings.is_enabled = FALSE OR v_settings.notify_schedule_trip = FALSE) THEN
    RETURN;
  END IF;

  v_verb := CASE p_action
    WHEN 'insert' THEN '추가했어요!'
    WHEN 'delete' THEN '삭제했어요!'
    ELSE '수정했어요!'
  END;

  v_url := '/calendar?date=' || TO_CHAR(p_target_date, 'YYYY-MM-DD');

  INSERT INTO public.notifications (user_id, couple_id, type, title, content, metadata)
  VALUES (
    v_partner_id,
    v_couple_id,
    'schedule_change',
    '일정 변경',
    COALESCE(v_my_nickname, '상대방') || '님이 ' || TO_CHAR(p_target_date, 'MM') || '월 일정을 ' || v_verb,
    jsonb_build_object('url', v_url)
  );
END;
$$;

-- 7. Unified atomic RPC for editing recurring schedule instances ('this' | 'future' | 'all')
CREATE OR REPLACE FUNCTION public.edit_recurring_schedule_instance(
  p_master_id uuid,
  p_original_date date,
  p_scope text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_couple_id uuid;
  v_master public.schedules%ROWTYPE;
  v_split_master public.schedules%ROWTYPE;
  v_title text;
  v_description text;
  v_start_date date;
  v_end_date date;
  v_viewer_category text;
  v_insert_category text;
  v_insert_color text;
  v_update_category text;
  v_update_color text;
  v_rec_type text;
  v_rec_interval integer;
  v_rec_days smallint[];
  v_rec_end_date date;
  v_has_prior boolean;
  v_pattern_changed boolean;
  v_new_excluded date[];
  v_effective_scope text;
BEGIN
  v_uid := auth.uid();
  v_couple_id := public.get_auth_couple_id();

  IF v_uid IS NULL OR v_couple_id IS NULL THEN
    RAISE EXCEPTION '인증 정보가 올바르지 않습니다.';
  END IF;

  IF p_scope NOT IN ('this', 'future', 'all') THEN
    RAISE EXCEPTION '지원하지 않는 수정 범위입니다.';
  END IF;

  SELECT * INTO v_master
  FROM public.schedules
  WHERE id = p_master_id AND couple_id = v_couple_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '일정을 찾을 수 없거나 이미 삭제되었어요.';
  END IF;

  v_title := COALESCE(NULLIF(trim(p_payload->>'title'), ''), v_master.title);
  v_description := COALESCE(p_payload->>'description', '');
  v_start_date := COALESCE((p_payload->>'start_date')::date, v_master.start_date);
  v_end_date := COALESCE((p_payload->>'end_date')::date, v_master.end_date);
  v_viewer_category := COALESCE(p_payload->>'viewer_category', 'couple');

  IF v_viewer_category NOT IN ('me', 'partner', 'couple') THEN
    v_viewer_category := 'couple';
  END IF;

  v_rec_type := NULLIF(p_payload->>'recurrence_type', '');
  v_rec_interval := GREATEST(1, COALESCE((p_payload->>'recurrence_interval')::integer, 1));

  IF v_rec_type = 'weekly' AND p_payload ? 'recurrence_days_of_week' AND jsonb_typeof(p_payload->'recurrence_days_of_week') = 'array' THEN
    SELECT ARRAY(
      SELECT DISTINCT elem::smallint
      FROM jsonb_array_elements_text(p_payload->'recurrence_days_of_week') AS elem
      ORDER BY 1
    ) INTO v_rec_days;
    IF v_rec_days IS NOT NULL AND cardinality(v_rec_days) = 0 THEN
      v_rec_days := NULL;
    END IF;
  ELSE
    v_rec_days := NULL;
  END IF;

  IF v_rec_type IS NOT NULL THEN
    v_rec_end_date := NULLIF(p_payload->>'recurrence_end_date', '')::date;
  ELSE
    v_rec_interval := 1;
    v_rec_days := NULL;
    v_rec_end_date := NULL;
  END IF;

  -- Category for newly inserted row (writer_id = v_uid)
  v_insert_category := v_viewer_category;
  v_insert_color := CASE v_insert_category
    WHEN 'me' THEN '#FDA4AF'
    WHEN 'partner' THEN '#7DD3FC'
    ELSE '#C4B5FD'
  END;

  -- Category for updating existing v_master row (preserve writer perspective)
  IF v_master.writer_id != v_uid AND v_viewer_category != 'couple' THEN
    v_update_category := CASE WHEN v_viewer_category = 'me' THEN 'partner' ELSE 'me' END;
  ELSE
    v_update_category := v_viewer_category;
  END IF;
  v_update_color := CASE v_update_category
    WHEN 'me' THEN '#FDA4AF'
    WHEN 'partner' THEN '#7DD3FC'
    ELSE '#C4B5FD'
  END;

  v_effective_scope := p_scope;

  IF p_scope = 'future' THEN
    IF p_original_date <= v_master.start_date THEN
      v_effective_scope := 'all';
    ELSE
      v_split_master := v_master;
      v_split_master.recurrence_end_date := p_original_date - 1;
      v_split_master.excluded_dates := ARRAY(
        SELECT d FROM unnest(COALESCE(v_master.excluded_dates, '{}')) AS d WHERE d < p_original_date
      );

      SELECT EXISTS (
        SELECT 1
        FROM generate_series(v_master.start_date, p_original_date - 1, INTERVAL '1 day') AS gs(d)
        WHERE public.schedule_occurs_on(v_split_master, gs.d::date)
      ) INTO v_has_prior;

      IF NOT v_has_prior THEN
        v_effective_scope := 'all';
      END IF;
    END IF;
  END IF;

  PERFORM set_config('app.skip_schedule_notification', 'on', true);

  IF v_effective_scope = 'this' THEN
    IF v_master.recurrence_type IS NULL
      OR (p_original_date = ANY(COALESCE(v_master.excluded_dates, '{}')))
      OR NOT public.schedule_occurs_on(v_master, p_original_date)
    THEN
      PERFORM set_config('app.skip_schedule_notification', 'off', true);
      RAISE EXCEPTION '이미 수정되거나 삭제된 일정이에요.';
    END IF;

    UPDATE public.schedules
    SET excluded_dates = array_append(COALESCE(excluded_dates, '{}'), p_original_date)
    WHERE id = v_master.id;

    INSERT INTO public.schedules (
      couple_id, writer_id, title, description, start_date, end_date,
      category, color, recurrence_type, recurrence_interval,
      recurrence_days_of_week, recurrence_end_date, excluded_dates,
      parent_schedule_id, original_date
    ) VALUES (
      v_master.couple_id, v_uid, v_title, v_description, v_start_date, v_end_date,
      v_insert_category, v_insert_color, NULL, 1,
      NULL, NULL, '{}',
      v_master.id, p_original_date
    );

    PERFORM public.notify_partner_schedule_action('update', v_start_date);

  ELSIF v_effective_scope = 'future' THEN
    UPDATE public.schedules
    SET
      recurrence_end_date = p_original_date - 1,
      excluded_dates = ARRAY(
        SELECT d FROM unnest(COALESCE(v_master.excluded_dates, '{}')) AS d WHERE d < p_original_date
      )
    WHERE id = v_master.id;

    DELETE FROM public.schedules
    WHERE parent_schedule_id = v_master.id
      AND original_date >= p_original_date;

    INSERT INTO public.schedules (
      couple_id, writer_id, title, description, start_date, end_date,
      category, color, recurrence_type, recurrence_interval,
      recurrence_days_of_week, recurrence_end_date, excluded_dates,
      parent_schedule_id, original_date
    ) VALUES (
      v_master.couple_id, v_uid, v_title, v_description, v_start_date, v_end_date,
      v_insert_category, v_insert_color, v_rec_type, v_rec_interval,
      v_rec_days, v_rec_end_date, '{}',
      NULL, NULL
    );

    PERFORM public.notify_partner_schedule_action('update', v_start_date);

  ELSE
    -- 'all'
    v_pattern_changed :=
      v_start_date IS DISTINCT FROM v_master.start_date
      OR v_rec_type IS DISTINCT FROM v_master.recurrence_type
      OR v_rec_interval IS DISTINCT FROM v_master.recurrence_interval
      OR v_rec_days IS DISTINCT FROM v_master.recurrence_days_of_week;

    IF v_pattern_changed THEN
      UPDATE public.schedules
      SET parent_schedule_id = NULL, original_date = NULL
      WHERE parent_schedule_id = v_master.id;

      v_new_excluded := '{}'::date[];
    ELSE
      IF v_rec_end_date IS NOT NULL THEN
        v_new_excluded := ARRAY(
          SELECT d FROM unnest(COALESCE(v_master.excluded_dates, '{}')) AS d WHERE d <= v_rec_end_date
        );
      ELSE
        v_new_excluded := COALESCE(v_master.excluded_dates, '{}');
      END IF;
    END IF;

    UPDATE public.schedules
    SET
      title = v_title,
      description = v_description,
      start_date = v_start_date,
      end_date = v_end_date,
      category = v_update_category,
      color = v_update_color,
      recurrence_type = v_rec_type,
      recurrence_interval = v_rec_interval,
      recurrence_days_of_week = v_rec_days,
      recurrence_end_date = v_rec_end_date,
      excluded_dates = v_new_excluded
    WHERE id = v_master.id;

    PERFORM public.notify_partner_schedule_action('update', p_original_date);
  END IF;

  PERFORM set_config('app.skip_schedule_notification', 'off', true);
END;
$$;

-- 8. Unified atomic RPC for deleting recurring schedule instances ('this' | 'future' | 'all')
CREATE OR REPLACE FUNCTION public.delete_recurring_schedule_instance(
  p_master_id uuid,
  p_original_date date,
  p_scope text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_couple_id uuid;
  v_master public.schedules%ROWTYPE;
  v_updated public.schedules%ROWTYPE;
  v_has_remaining boolean;
BEGIN
  v_couple_id := public.get_auth_couple_id();
  IF auth.uid() IS NULL OR v_couple_id IS NULL THEN
    RAISE EXCEPTION '인증 정보가 올바르지 않습니다.';
  END IF;

  IF p_scope NOT IN ('this', 'future', 'all') THEN
    RAISE EXCEPTION '지원하지 않는 삭제 범위입니다.';
  END IF;

  SELECT * INTO v_master
  FROM public.schedules
  WHERE id = p_master_id AND couple_id = v_couple_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '일정을 찾을 수 없거나 이미 삭제되었어요.';
  END IF;

  PERFORM set_config('app.skip_schedule_notification', 'on', true);

  IF p_scope = 'all' OR v_master.recurrence_type IS NULL THEN
    DELETE FROM public.schedules WHERE id = v_master.id;

  ELSIF p_scope = 'this' THEN
    IF (p_original_date = ANY(COALESCE(v_master.excluded_dates, '{}')))
      OR NOT public.schedule_occurs_on(v_master, p_original_date)
    THEN
      PERFORM set_config('app.skip_schedule_notification', 'off', true);
      RAISE EXCEPTION '이미 삭제된 일정이에요.';
    END IF;

    v_updated := v_master;
    v_updated.excluded_dates := array_append(COALESCE(v_master.excluded_dates, '{}'), p_original_date);

    IF v_master.recurrence_end_date IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM generate_series(v_master.start_date, v_master.recurrence_end_date, INTERVAL '1 day') AS gs(d)
        WHERE public.schedule_occurs_on(v_updated, gs.d::date)
      ) INTO v_has_remaining;

      IF NOT v_has_remaining THEN
        DELETE FROM public.schedules WHERE id = v_master.id;
      ELSE
        UPDATE public.schedules
        SET excluded_dates = v_updated.excluded_dates
        WHERE id = v_master.id;
      END IF;
    ELSE
      UPDATE public.schedules
      SET excluded_dates = v_updated.excluded_dates
      WHERE id = v_master.id;
    END IF;

  ELSIF p_scope = 'future' THEN
    IF p_original_date <= v_master.start_date THEN
      DELETE FROM public.schedules WHERE id = v_master.id;
    ELSE
      v_updated := v_master;
      v_updated.recurrence_end_date := p_original_date - 1;
      v_updated.excluded_dates := ARRAY(
        SELECT d FROM unnest(COALESCE(v_master.excluded_dates, '{}')) AS d WHERE d < p_original_date
      );

      SELECT EXISTS (
        SELECT 1
        FROM generate_series(v_master.start_date, p_original_date - 1, INTERVAL '1 day') AS gs(d)
        WHERE public.schedule_occurs_on(v_updated, gs.d::date)
      ) INTO v_has_remaining;

      IF NOT v_has_remaining THEN
        DELETE FROM public.schedules WHERE id = v_master.id;
      ELSE
        UPDATE public.schedules
        SET
          recurrence_end_date = v_updated.recurrence_end_date,
          excluded_dates = v_updated.excluded_dates
        WHERE id = v_master.id;

        DELETE FROM public.schedules
        WHERE parent_schedule_id = v_master.id
          AND original_date >= p_original_date;
      END IF;
    END IF;
  END IF;

  PERFORM public.notify_partner_schedule_action('delete', p_original_date);
  PERFORM set_config('app.skip_schedule_notification', 'off', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.schedule_occurs_on(public.schedules, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_schedules_for_date(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_partner_schedule_action(text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_recurring_schedule_instance(uuid, date, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_recurring_schedule_instance(uuid, date, text) TO authenticated;
