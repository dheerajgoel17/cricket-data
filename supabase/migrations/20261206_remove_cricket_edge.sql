-- The Cricket Edge (x_the_cricket_edge) is removed from the platform at the maintainer's request:
-- its tips and its tipster row go, so it no longer appears in the feed or the leaderboard.
begin;
delete from public.tips where tipster_key = 'x_the_cricket_edge';
delete from public.tipsters where tipster_key = 'x_the_cricket_edge';
commit;
