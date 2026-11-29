from value_bets.tips_tg_public import parse_preview_html

FIXTURE = """
<div class="tgme_widget_message js-widget_message" data-post="demochannel/42">
  <div class="tgme_widget_message_text js-message_text">Kohli Over 24.5 runs @ 1.85</div>
  <a class="tgme_widget_message_date" href="https://example.invalid/demochannel/42">
    <time datetime="2026-11-29T10:00:00+00:00"></time>
  </a>
</div>
<div class="tgme_widget_message js-widget_message" data-post="demochannel/41">
  <div class="tgme_widget_message_text js-message_text">hello</div>
  <a class="tgme_widget_message_date" href="https://example.invalid/demochannel/41">
    <time datetime="2026-11-28T10:00:00+00:00"></time>
  </a>
</div>
"""


def test_parse_preview_html():
    posts = parse_preview_html(FIXTURE)
    assert len(posts) == 2
    assert posts[0]["id"] == "42"
    assert "Kohli" in posts[0]["text"]
    assert posts[0]["posted_at"].startswith("2026-11-29")
