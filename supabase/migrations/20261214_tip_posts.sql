-- Every tipster post as it was read: the full text, its image, and when it was edited or deleted.
-- The poller writes it with the service role. RLS is on with no policy, so anon and authenticated can neither read nor write:
-- posts from private channels stay private. Images go to the private bucket `tip-media`.
create table if not exists public.tip_posts (
  id text primary key,                    -- the same id a tip from this post carries (tg:<channel>:<message>)
  source text not null default 'telegram',
  tipster_key text not null,
  channel text not null,
  message_id bigint not null,
  posted_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  text text not null default '',          -- the text as first read
  image_path text,                        -- tip-media/<path> when the post had an image
  edited_at timestamptz,                  -- the channel's own edit time
  edited_text text,                       -- the text after that edit
  deleted_seen_at timestamptz,            -- the first read that no longer found the post
  rule text,                              -- what the edit or delete rule decided: use_edit, keep_original, grade, review
  updated_at timestamptz not null default now()
);
create index if not exists tip_posts_tipster on public.tip_posts (tipster_key, posted_at desc);
alter table public.tip_posts enable row level security;

insert into storage.buckets (id, name, public)
values ('tip-media', 'tip-media', false)
on conflict (id) do nothing;
