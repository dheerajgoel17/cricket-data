# Data licence and attribution

The match data and the people and venue registers are derived from **Cricsheet**, the base
ball-by-ball dataset. Cricsheet publishes its match data and registers under the
[Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1.0/)
(ODC-By 1.0); its XML data is under CC BY 4.0. Read the current, authoritative terms on
Cricsheet's licensing page (linked from the dataset root configured as `BASE_DATA_URL`).

The derived files here are distributed under ODC-By 1.0. If you use or redistribute them:

1. **Attribute** Cricsheet and this project, and link to the licence.
2. Indicate that the data was changed. This project reshapes ball-by-ball records into per-match and
   per-player summaries and adds computed columns (for example `points`).
3. Keep Cricsheet's notices with any copy of its data.

This notice does not replace Cricsheet's licence; its current terms govern its data. The source code
(`src/`, `tests/`, scripts, workflows, `site/`) is source-available under the Functional Source
License; see `LICENSE`. Data in `data/provisional/` comes from contributor-supplied sources and is
temporary: it is deleted once the base dataset publishes the match.
