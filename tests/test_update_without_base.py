"""A Base download that returns a web page must not stop a scraper run: the matches it scrapes are still written."""
import argparse

import pytest

from cricket_data import cli


def _args(tmp_path, scraper):
    return argparse.Namespace(data_dir=tmp_path / "data", zip=None, dataset="recent.zip", provisional_days=7, enable_scraper=scraper,
                              backfill_batch_size=0, backfill_priority="", incomplete_retry_days=90)


def _no_base(dataset):
    raise RuntimeError("Base download failed: File is not a zip file")


class _Scrape:
    fetched = False

    def __init__(self, **_):
        self.scraper = argparse.Namespace(scrapers=[], failures=[], conflict_log=[])

    def fetch(self, since):
        _Scrape.fetched = True
        return []


def test_a_scraper_run_goes_on_and_reports_the_base_failure(tmp_path, monkeypatch):
    monkeypatch.setattr(cli, "download", _no_base)
    monkeypatch.setattr(cli, "ScraperSource", _Scrape)
    monkeypatch.setattr(cli, "load_extra_sources", lambda: [])
    (tmp_path / "data").mkdir()  # a checkout always has it
    assert cli._cmd_update(_args(tmp_path, True), browser=None) == 1  # exit 1 with a named source: the workflow's "optional source failure"
    assert _Scrape.fetched
    report = (tmp_path / "data" / "scraper_run_report.json").read_text(encoding="utf-8")
    assert '"base"' in report


def test_the_daily_update_still_fails_without_base(tmp_path, monkeypatch):
    monkeypatch.setattr(cli, "download", _no_base)
    with pytest.raises(RuntimeError, match="Base download failed"):
        cli._cmd_update(_args(tmp_path, False), browser=None)
