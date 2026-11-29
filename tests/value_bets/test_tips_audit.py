import io
import json

import pytest

from value_bets import tips_audit


def test_audit_counts_model_candidates_and_unreadable_posts(monkeypatch):
    def classify(texts, endpoint, token):
        assert texts == ["A 6 over runs 45 Yes [link]", "A won", "Green out at 1.55"]
        return ["fancy", "recap", "position_update"]

    monkeypatch.setattr(tips_audit, "_classify", classify)
    result = tips_audit.audit_posts([
        ("a", "A 6 over runs 45 Yes https://example.invalid/promo", False),
        ("a", "A won", True),
        ("b", "Green out at 1.55", False),
        ("b", "", False),
    ], "https://example.invalid", "secret")
    assert result["channels"]["a"]["model_only_supported_candidates"] == 1
    assert result["channels"]["a"]["parser_picks_flagged_for_review"] == 1
    assert result["channels"]["b"]["no_readable_text"] == 1
    assert result["channels"]["b"]["unclassified"] == 0
    assert "A won" not in str(result)


def test_classifier_requires_one_valid_label_per_input(monkeypatch):
    labels = [{"index": 0, "label": "fancy"}, {"index": 0, "label": "commentary"}]
    payload = {"output": [{"type": "message", "content": [{"type": "output_text", "text": json.dumps({"labels": labels})}]}]}
    monkeypatch.setattr(tips_audit.urllib.request, "urlopen", lambda *args, **kwargs: io.StringIO(json.dumps(payload)))
    with pytest.raises(tips_audit.AuditError, match="invalid_labels"):
        tips_audit._classify(["a", "b"], "https://example.invalid", "secret")
