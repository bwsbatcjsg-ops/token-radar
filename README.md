# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bwsbatcjsg-ops/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bwsbatcjsg-ops/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks 200 pre-token protocols by implied value under the radar-5 model — log-compressed TVL, saturating maturity, category precedent and fitted launch odds — with a 10-step farm plan and a net-dollars-per-hour verdict for each, from a sealed DefiLlama snapshot (2026-11-14). The dashboard is sortable, filterable and searchable, with a detail view that recomputes every row from the same function.

Radar-5 keeps the radar-4 model, validated held-out twice at build time (walk-forward and leave-one-category-out): the 7-day growth term was dropped after it hurt the ranking on both splits, per-category TVL exponents were tested and rejected, and market cap was checked and not used as a target. Implied value is a range from the leave-one-category-out odds models, and the dashboard prints the full validation table, the 758-protocol census and an integrity strip.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Requires Node.js 22.18 or later, standard library only. The program reads the snapshot, writes the ranked board to `out/board.json`, the dashboard data to `out/data.js`, and copies `dashboard/` and `screenshots/` to `out/` with a `dossier.json` the judge reads.

---

<sub>Entered on [make.fun](https://make.fun/?ref=kmdz28cf&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
