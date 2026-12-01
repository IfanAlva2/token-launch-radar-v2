# token-launch-radar-v2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/IfanAlva2/token-launch-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/IfanAlva2/token-launch-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar, version 2: it reads a frozen DefiLlama snapshot, ranks every pre-token protocol by an implied launch value, and hands in a static dashboard with a concrete farm plan for each one.

## The model (radar-3)

Implied value follows only from the snapshot's own figures, one function for every protocol:

```
implied = round(tvl x categoryMultiple x growthMult x maturityMult)
```

- **categoryMultiple** — the market's own price per dollar of TVL for the protocol's category: the median mcap / TVL of the snapshot's live-token protocols in that category (at least 3 of them, else the global median), clamped to 0.05–1.00. A flat multiple misprices every kind of protocol the same way; the market does not.
- **growthMult** — a saturating tilt, `1 + 0.50 x g / (|g| + 30)` where `g` is the seven-day TVL change in per cent. A week's move matters, but the more extreme it is, the less each extra point counts, so one freak week can never decide the board.
- **maturityMult** — `0.70 + 0.30 x age / (age + 365)`, where age is the days since the protocol was first listed. It rewards survival with no token, then flattens.

No protocol name is special-cased. A protocol "records no token" in its DefiLlama record; that is not proof it has none.

## The dashboard

A static page, no network: a sortable, filterable board of the 197 launch candidates (the 40-protocol watchlist plus every other launch candidate in the snapshot), a live-token view kept apart, a per-protocol detail view with the model's breakdown, a factor bar chart and a farm plan, a model calculator to try the arithmetic on any figures, a side-by-side comparison of two protocols, a watchlist-only focus view, top movers, and a CSV export of the filtered board.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=nybv12xe&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
