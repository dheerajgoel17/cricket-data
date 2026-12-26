-- Ad catalogue: one slot, the in-content TipRun places (site/src/lib/ad-slots.ts).
insert into public.ad_slots (id, label, size_note, path_hint) values
  ('tiprun_places', 'TipRun places (in content)', 'Full-bleed strip, about 1.75 × row height, square corners (GIF/PNG/WebP).', 'in-content sponsor places')
on conflict (id) do update set label = excluded.label, size_note = excluded.size_note, path_hint = excluded.path_hint;
