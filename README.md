# data-prices

Price files for every ERCOT resource node, hub and load zone, for the Chargeline v6 site. Data only, no code.

- `nodes/<YEAR>/<LOC>.ebp`: one EBP1 file per location and year (format: `data/price_files.py` on the code branches).
- `nodes/index.json`: years, last day covered, and every location with its kind, load zone and size.
- `nodes/stats_<YEAR>.json`: mean, std, p5, p95, negative-price share and 2-hour spread per location.

Written by `python -m scripts.export_node_prices --year <YEAR> --out .data-prices`. Source: ERCOT public API archive (NP6-905-CD real time, NP4-190-CD day ahead).
