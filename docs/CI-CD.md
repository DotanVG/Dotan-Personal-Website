# Dotan’s Personal Site: CI/CD

![CI/CD flow for Dotan’s Personal Site](ci-cd.svg)

> Snapshot: 2026-12-19. Inspected `staging` at `a9907026bfe7`. This page describes the observed process; it does not define new checks or deploy rules.

## What runs and where

### Trigger

- Pull request, or push to staging or main.

### CI · three parallel jobs

- Ubuntu + Node 22: install, lint, typecheck, unit tests, build.
- Two browser shards boot Next.js locally; smoke + Playwright.
- Chromium and selected WebKit tests, not a physical iPhone.

### CD · staging

- Vercel builds and deploys the staging branch.

### CD · production

- Separate release PR to main → Vercel publishes the live site.

## Operational notes

See `tests/`, `scripts/smoke.mjs` and the 11 named specs in `package.json` under `test:e2e:smoke`. Coverage includes consent, Arcade layout, mode gestures and Mini Dotan. The reviewed branches did not enforce required checks; treat green CI as an operating rule, not a technical lock. The actual iPhone check is manual. itch.io and Kamario are not deployment targets for this repo.

GitHub checks are separate from Vercel. Feature PRs do not auto-deploy.

## Source of truth

- [`.github/workflows/ci.yml`](https://github.com/DotanVG/Dotan-Personal-Website/blob/staging/.github/workflows/ci.yml)
- [`netlify.toml`](https://github.com/DotanVG/Dotan-Personal-Website/blob/staging/netlify.toml)
- [`package.json`](https://github.com/DotanVG/Dotan-Personal-Website/blob/staging/package.json)
- [`vercel.json`](https://github.com/DotanVG/Dotan-Personal-Website/blob/staging/vercel.json)
- [GitHub Actions history](https://github.com/DotanVG/Dotan-Personal-Website/actions)
