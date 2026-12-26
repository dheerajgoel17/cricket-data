-- Ad catalogue: one slot below written blog stories (site/src/lib/ad-slots.ts).
insert into public.ad_slots (id, label, size_note, path_hint) values
  ('blog_article_end', 'Blog article end', 'Full-bleed strip, about 1.75 × row height, square corners (GIF/PNG/WebP).', '/blog/:slug')
on conflict (id) do update set label = excluded.label, size_note = excluded.size_note, path_hint = excluded.path_hint;
