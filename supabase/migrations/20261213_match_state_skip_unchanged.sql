-- apply_match_state rewrote every listed match's row on every call (once a minute), changed or not: about 1.3 million updates of 600 rows. A row is now written only when
-- something in it changed, or when its updated_at is 5 minutes old. The age matters: api/state.js reports the newest updated_at and the site ignores the table once that is
-- 20 minutes old (STATE_MAX_AGE_MS), so this is the writer's heartbeat. Same signature, grants and answer; `upserted` now counts the rows actually written.
-- Roll back: run the `create or replace function` statement of 20261031b_match_state_writer.sql again.
create or replace function public.apply_match_state(token text, upserts jsonb default '[]'::jsonb, phases jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok boolean; n_up int := 0; n_ph int := 0;
begin
  select exists (select 1 from private.match_state_writer w where w.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex')) into ok;
  if not ok then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.match_state as m (match_key, a, b, fmt, series, venue, start_utc, phase, session, summary, scores, updated_at)
  select n.match_key, n.a, n.b, n.fmt, n.series, n.venue, n.start_utc, n.phase, n.session, n.summary, n.scores, now()
  from (
    select r.match_key, r.a, r.b, coalesce(r.fmt, '') as fmt, coalesce(r.series, '') as series, coalesce(r.venue, '') as venue, r.start_utc, r.phase,
      coalesce(r.session, '') as session, coalesce(r.summary, '') as summary, coalesce(r.scores, '[]'::jsonb) as scores
    from jsonb_to_recordset(upserts) as r(match_key text, a text, b text, fmt text, series text, venue text, start_utc timestamptz, phase text, session text, summary text, scores jsonb)
  ) n
  where not exists (
    select 1 from public.match_state s
    where s.match_key = n.match_key and s.updated_at > now() - interval '5 minutes'
      and (s.a, s.b, s.fmt, s.series, s.venue, s.start_utc, s.phase, s.session, s.summary, s.scores)
        is not distinct from (n.a, n.b, n.fmt, n.series, n.venue, n.start_utc, n.phase, n.session, n.summary, n.scores)
  )
  on conflict (match_key) do update set a = excluded.a, b = excluded.b, fmt = excluded.fmt, series = excluded.series, venue = excluded.venue, start_utc = excluded.start_utc,
    phase = excluded.phase, session = excluded.session, summary = excluded.summary, scores = excluded.scores, updated_at = now();
  get diagnostics n_up = row_count;
  update public.match_state m set phase = p.phase, updated_at = now()
  from jsonb_to_recordset(phases) as p(match_key text, phase text) where m.match_key = p.match_key and p.phase in ('upcoming', 'live', 'final');
  get diagnostics n_ph = row_count;
  return jsonb_build_object('upserted', n_up, 'phased', n_ph);
end $$;
