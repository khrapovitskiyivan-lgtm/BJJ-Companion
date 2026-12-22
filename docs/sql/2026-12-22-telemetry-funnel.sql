-- Расширение белого списка телеметрии воронки (P1):
-- technique_view, status_toggle, diary_form_open, quick_log_bot,
-- workout_action, channel_video_click.
-- Выполнить один раз в Supabase -> SQL Editor. Полный текущий whitelist (35 событий).

create or replace function public.bjj_track(p_device uuid, p_event text, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event not in (
    'app_open', 'onboarding_done', 'entry_saved', 'caught_logged', 'workout_run',
    'workout_filter', 'scenario_run', 'section_open', 'reco_click', 'note_saved',
    'consent', 'invite_created', 'invite_accepted', 'partner_opened',
    'pro_video_interest', 'review_opened', 'review_drill', 'partner_nudge',
    'favorite_toggle', 'level_up', 'glossary_open',
    'insight_shown', 'insight_click',
    'reverse_search', 'workout_theme', 'gap_shown', 'coach_shown',
    'struggle_logged', 'starter_open',
    'technique_view', 'status_toggle', 'diary_form_open',
    'quick_log_bot', 'workout_action', 'channel_video_click'
  ) then
    return;
  end if;
  insert into public.bjj_events (device_id, event, detail)
  values (p_device, p_event, left(p_detail, 32));
end;
$$;

-- Примеры проверки:
-- select detail, count(*) from public.bjj_events where event = 'technique_view' group by 1 order by 2 desc limit 20;
-- select event, coalesce(detail, ''), count(*) from public.bjj_events
-- where event in ('status_toggle', 'diary_form_open', 'quick_log_bot', 'workout_action', 'channel_video_click')
-- group by 1, 2 order by 1, 3 desc;
