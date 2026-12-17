"""Per-tipster settings: one data file, config/tipsters.json, read here and by site/packages/engine/tipster-settings.js.

A tipster's verified habits (a terse run line, a market spelt another way, a private transcript, a sheet) are flags on its entry,
described under "_settings" in the file, never a tipster key written into the code."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

CONFIG = Path(__file__).resolve().parents[2] / "config" / "tipsters.json"


@lru_cache(maxsize=1)
def tipsters() -> dict[str, dict[str, Any]]:
    data = json.loads(CONFIG.read_text(encoding="utf-8"))
    return {t["tipster_key"]: t for t in data.get("tipsters") or []}


def setting(tipster_key: Any, name: str, default: Any = None) -> Any:
    return tipsters().get(str(tipster_key or ""), {}).get(name, default)


def keys_with(name: str) -> list[str]:
    """The tipsters whose entry sets this flag, in file order."""
    return [key for key, t in tipsters().items() if t.get(name)]
