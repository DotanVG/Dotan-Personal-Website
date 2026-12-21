# DOT-226: preserve coverage, balance browser smoke

This change only reorganizes the browser tests and their CI runner. It does not select suites by impact, alter product code, change browser coverage, or skip tests. DOT-225 remains separate.

| CI shard | Browser spec groups |
|---|---|
| 1 | Room physics/disco; arcade picker; mode glass; analytics loading; SEO |
| 2 | Room navigation/glass; room whiteboard; consent |
| 3 | Room desk/depth; existing general room |
| 4 | Room cabinet input; bubble scroll/tail/rest; popup placement |

Prior file-count sharding was uneven (about 35.3 / 15.7 / 4.5 / 13.1 min on the reference trace). The five extracted domains use measured clusters as a rough guide, not runtime guarantees. Every CI job still runs the baseline HTTP smoke, then one explicit shard. Each job runs its browser cases sequentially, preserving resource isolation. `npm run test:e2e:smoke` runs all four groups; append `-- --shard 1` (number 1–4) to run a single group. Keep all four jobs required where applicable.

Verified locally without starting browser workloads: all moved test bodies and shared helpers match the original source, 34 test declarations exactly; no browser launch options changed; and the union of smoke specs matches the old list with just the five-way split. Syntax and diff checks passed. Staging-only assertions for disco music and stable touch on the embedded screen are preserved. Real CI must still prove every shard works, capture actual per-shard durations on comparable workers, and confirm lower slowest-shard time without increasing flake or runtime regressions.
