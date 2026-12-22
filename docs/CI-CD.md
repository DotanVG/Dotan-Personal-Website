# Dotan’s Personal Site: CI/CD

![CI/CD flow for Dotan’s Personal Site](ci-cd.svg)

> Snapshot: 2026-12-22 (Israel time). Verified against `main` at `26f9499` and `staging` at `82978f1`. This document describes the setup; it does not change release rules.

## CI · GitHub Actions checks the code

- **Trigger:** Pull requests, or pushes to `staging` and `main`. A newer run on the same ref cancels the older run.
- **Code checks:** Ubuntu + Node 22; `npm ci` → ESLint → TypeScript typecheck → Node tests → production build. The standard build refreshes project assets and GitHub project data first.
- **Browser checks:** In parallel with code checks, each shard installs Chromium and WebKit, makes a Next.js build, starts it on the runner, waits for HTTP readiness, runs `scripts/smoke.mjs`, and runs its slice of the configured `test:e2e:smoke` suite. **Four shards on main; two on staging**, from each branch’s workflow. This is not a test against Vercel or a physical iPhone.
- **Coverage:** Tests live in [`tests/`](../tests), [`scripts/`](../scripts) and [`e2e/`](../e2e). For the exact hosted browser list, see `test:e2e:smoke` in [`package.json`](../package.json). It covers SEO, consent, analytics, bubbles, Clean/Explore gestures and the room (Arcade, Whiteboard and Disco). The broader `test:e2e` command runs every spec; it is not the hosted command.

## CD · Vercel builds and publishes the site

| Branch | Deployment | Access |
| --- | --- | --- |
| `staging` | [Open Staging](https://dotanv-git-staging-dotanvgs-projects.vercel.app/) | Protected by Vercel login |
| `main` | [Open Production](https://dotanv.vercel.app/) | Public |

Shipping normally means verifying staging, then merging a release PR into `main`. Only these two branches are enabled for automatic Git deployments in [`vercel.json`](../vercel.json); a feature branch push does not publish the site. Vercel builds are distinct from GitHub Actions checks: a green Vercel build does not prove that browser tests passed. itch.io and Kamario host games, not this repository’s site.

## CI work in progress

- [#154](https://github.com/DotanVG/Dotan-Personal-Website/pull/154) proposes rebalancing the **full configured browser suite** across four parallel shards; it does not select tests by file.
- [#150](https://github.com/DotanVG/Dotan-Personal-Website/pull/150) proposes a **report-only** comparison: what a change-based selector would choose. It does not change which checks run. **Neither verified workflow filters tests based on changed files.**

## Sources

[Main workflow at 26f9499](https://github.com/DotanVG/Dotan-Personal-Website/blob/26f9499/.github/workflows/ci.yml) · [Staging workflow at 82978f1](https://github.com/DotanVG/Dotan-Personal-Website/blob/82978f1/.github/workflows/ci.yml) · [GitHub Actions runs](https://github.com/DotanVG/Dotan-Personal-Website/actions)
