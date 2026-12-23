from cricket_site.build import journal_dates, journal_paths


def test_every_story_has_a_sitemap_date():
    dates = journal_dates()
    stories = [p for p in journal_paths() if p.startswith("/blog/") and "tipster-report" not in p]
    assert stories and set(stories) <= set(dates)
    assert dates["/blog/bbl16-pitches-first-innings-scores"] == "2026-12-23"
