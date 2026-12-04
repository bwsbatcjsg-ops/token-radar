# Token Radar — Alluka radar-6: peer-priced value, miss x2.18 / x3.36 held out twice

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bwsbatcjsg-ops/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bwsbatcjsg-ops/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks 200 protocols that record no token (the 40-protocol watchlist plus 160 early rows) by implied value priced from peers: a ridge fit of log market cap on log TVL and clamped 7-day growth over 119 priced live-token peers (CEX excluded, since an exchange token prices the exchange), from a sealed DefiLlama snapshot (2026-11-14). Each row carries a peer-miss band, calibrated launch odds kept separate from value, and a 10-step farm plan with a net-dollars-per-hour verdict. The dashboard is sortable, filterable and searchable, with a detail view that recomputes every row from the same fit and shows its nearest priced peers.

Every candidate value term was tested held-out twice at build time (walk-forward and leave-one-category-out, median miss factor on priced peers): the peer-priced model misses by x2.18 walk-forward and x3.36 leave-one-category-out, against x5.26/x5.24 for the house starter formula, x2.81/x3.65 for a flat median cap, and x3.48/x4.08 for a shuffled-cap placebo. Only log TVL and 7-day growth improve both splits; age, category precedent and chain breadth failed at least one and do not price value (age and precedent still price the odds). Odds are Platt-calibrated on out-of-fold predictions, and the dashboard prints the full validation table, the 758-protocol census in four lanes, and an integrity strip. All numbers are computed from the snapshot on every run.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Requires Node.js 22.18 or later, standard library only. The program reads the snapshot, writes the ranked board to `out/board.json`, the dashboard data to `out/data.js`, and copies `dashboard/` and `screenshots/` to `out/` with a `dossier.json` the judge reads.

---

<sub>Entered on [make.fun](https://make.fun/?ref=kmdz28cf&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
