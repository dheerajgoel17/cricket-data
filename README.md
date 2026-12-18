# Fancy.cash

**Cricket prop research and match analytics.**

[Open Fancy.cash](https://fancy.cash) · [Download for Android](https://github.com/dheerajgoel17/cricket-data/releases/latest) · [Documentation](#documentation)

## Introduction

Fancy.cash brings cricket player props, team and match markets, and live match coverage together. Compare listed runs, wickets and other lines with historical hit rates, filter by venue, opposition or batting position, and follow the action ball by ball where live coverage is available.

This repository contains the website, mobile app, downloadable match dataset and tools behind Fancy.cash.

## About the project

- **Matches:** Follow scores, playing XIs and ball-by-ball updates.
- **Player analysis:** Explore batting and bowling form, match logs and hit-rate splits by format, venue and opposition.
- **Team and match markets:** Research innings totals, powerplays and boundaries alongside the listed lines. Explore batting partnerships by opposition or venue.
- **Teams, leagues and grounds:** Explore recent results, season leaders and venue scoring patterns. Filter ground history by format and competition category.

## Cricket dataset

Browse [monthly compressed CSV files](data/) for men's and women's internationals, domestic matches and leagues. Match records include teams, venues, tosses and results. Player records include batting, bowling and fielding figures.

To inspect the data locally, clone this repository and run the following from its root with Python 3.10 or newer:

```bash
python -m pip install -e .
cricket-data stats
cricket-data query "Kohli"
```

See the [getting-started guide](docs/GETTING_STARTED.md) for SQLite export and CSV examples.

## Documentation

| If you want to… | Start here |
| --- | --- |
| Use the dataset or understand a column | [Getting started](docs/GETTING_STARTED.md) · [Data dictionary](docs/DATA_DICTIONARY.md) |
| Understand how the project fits together | [Project guide](docs/PROJECT_GUIDE.md) · [Provisional matches and player IDs](docs/PROVISIONAL.md) |
| Work on the site or mobile app | [Website](docs/SITE.md) · [Mobile app](docs/MOBILE.md) · [Design system](docs/DESIGN_SYSTEM.md) |
| Understand the markets pipeline | [Market data and analysis](docs/VALUE_BETS.md) |

## Contributing and licensing

Report a problem in [Issues](https://github.com/dheerajgoel17/cricket-data/issues) or read the [contribution guide](CONTRIBUTING.md) before submitting a patch.

The data is derived from Cricsheet and distributed under the [Open Data Commons Attribution License 1.0](DATA_LICENSE.md) (ODC-By 1.0), with attribution requirements. The software is source-available under the [Functional Source License](LICENSE).
