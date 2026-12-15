-- Reviewed trade updates (loss cuts / booksets / exits) linked to a parent tip.
-- The leg is a normal tip row for settlement; this metadata identifies why it
-- was recorded without publishing the private source post.
alter table public.tips add column if not exists trade_leg jsonb;

comment on column public.tips.trade_leg is 'Reviewed trade-position metadata: type and evidence tags; the row remains linked by parent_id.';
