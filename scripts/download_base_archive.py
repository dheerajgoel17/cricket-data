"""Fetch and validate a Base archive before publishing it to a workflow cache.

usage: scripts/download_base_archive.py TARGET [DATASET]  (DATASET defaults to all_json.zip)
"""

import shutil
import sys
from pathlib import Path

from cricket_data.cricsheet import download


def main() -> None:
    target = Path(sys.argv[1])
    dataset = sys.argv[2] if len(sys.argv) > 2 else "all_json.zip"
    target.parent.mkdir(parents=True, exist_ok=True)
    archive = download(dataset, retries=4, backoff=20)
    try:
        shutil.move(archive, target)
    finally:
        archive.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
