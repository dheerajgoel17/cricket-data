# Fancy.cash

**Live cricket scores, player and ground stats, and a downloadable match dataset.**

[Open Fancy.cash](https://fancy.cash) · [Download for Android](https://github.com/dheerajgoel17/cricket-data/releases/latest) · [Documentation](#documentation)

## Introduction

Follow a match live, then look back at how a player, team or ground has performed in similar games. This repository contains the website, Android app, dataset and tools that power Fancy.cash.

## About the project

- **Matches:** Follow scores, playing XIs and ball-by-ball updates.
- **Players and markets:** Compare listed lines and odds with historical hit rates for player, team and match markets, where data is available.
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

The data is licensed separately under [CC BY-SA 4.0](DATA_LICENSE.md), with attribution and share-alike requirements. The software is source-available under the [Functional Source License](LICENSE).
