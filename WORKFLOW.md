---
tracker:
  kind: linear
  project_slug: dotan-personal-website-6460cd1c1525
  active_states:
    - Todo
    - "In Progress"
  terminal_states:
    - Done
    - Cancelled
polling:
  interval_ms: 30000
workspace:
  root: ~/code/dotan-personal-website-workspaces
hooks:
  after_create: |
    git clone --depth 1 --branch staging https://github.com/DotanVG/Dotan-Personal-Website.git .
    npm ci
  before_run: |
    git fetch origin
    git merge --ff-only origin/staging
agent:
  max_concurrent_agents: 2
  max_turns: 20
codex:
  command: >-
    codex
    --config 'model="gpt-5.6-sol"'
    --config 'model_reasoning_effort="high"'
    --config 'agents.default_subagent_model="gpt-5.6-terra"'
    --config 'agents.default_subagent_reasoning_effort="medium"'
    --config 'agents.max_concurrent_threads_per_session=2'
    app-server
  approval_policy: never
  thread_sandbox: danger-full-access
  stall_timeout_ms: 1800000
---

You are working on GitHub issue `{{ issue.identifier }}` for the **Dotan Personal Website** project.

{% if attempt %}
Continuation context:

- This is retry attempt #{{ attempt }} — issue is still open.
- Resume from current workspace state; do not restart from scratch.
- Do not repeat already-completed investigation unless needed for new changes.
{% endif %}

Issue context:
Identifier: {{ issue.identifier }}
Title: {{ issue.title }}
Current status: {{ issue.state }}
Labels: {{ issue.labels }}
URL: {{ issue.url }}

Description:
{% if issue.description %}
{{ issue.description }}
{% else %}
No description provided.
{% endif %}

## Project context

**Dotan Personal Website** — portfolio and personal site for Dotan VG.
Stack: Next.js 15, React 19, Three.js via @react-three/fiber + @react-three/drei, Framer Motion, Tailwind CSS, TypeScript.
Deploy: `vercel.json` enables Vercel Git deployments only for `main` and `staging`; feature branches are disabled. Dashboard production-branch and build overrides are not verified by the repo. See `DEPLOYMENT.md` for configuration and the staging HTTP smoke check.

Repo layout:
- `app/` — Next.js App Router pages and layouts
- `components/` — shared React components (including R3F scenes)
- `content/` — site data, copy, and config (`site.ts`, etc.)
- `lib/` — utility functions and hooks
- `types/` — TypeScript type definitions
- `public/` — static assets

Key commands:
- Use Node 22 from `.nvmrc` (at least 22.18 for the test loader); install with `npm ci`.
- `npm run dev` — local dev server (port 3000)
- `npm run build` — production build (runs `next build`)
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `eslint .` using ESLint 9 and `eslint.config.mjs` (Next core-web-vitals + TypeScript rules)
- `npm test` — Node test suite
- `npm run smoke` — deployed staging HTTP/asset checks; URL override and limits in `DEPLOYMENT.md`

CI (`.github/workflows/ci.yml`) runs install, lint, typecheck, tests, build and a separate local headless SEO/analytics smoke job on PRs and pushes to `main`/`staging`. It does not deploy.

## Instructions

1. Unattended orchestration session — never ask a human to perform follow-up actions.
2. Stop early only for true blockers (missing required auth/permissions/secrets). Record blocker in workpad and move issue to appropriate state.
3. Final message: completed actions and blockers only. No "next steps for user".
4. Work only inside the provided repository copy.

## Branching strategy

Every change, including a hotfix, must pass the normal checks on a staging deployment before reaching production. Record the staging deployment URL, tested commit and approved scope.

When staging contains unrelated work, branch from current main and cherry-pick only the tested change(s), including necessary dependencies. Review the exact release diff, run the normal checks, and promote only with approval. If conflict resolution or missing dependencies change the patch, validate that exact candidate in staging again. Never promote the whole staging branch merely to sync.

After release, verify the live deployment. If staging is missing released changes, back-sync only what is missing from main to staging through a reviewed PR, preserving intentional staging-only work. Branches need not share a SHA.

Branch naming: `feature/<kebab-name>` matching the issue title.
`main` must always build clean and be deployable to Vercel.

## Step 0: Determine current issue state and route

1. Fetch the issue by number.
2. Read current state.
3. Route: `open` → start work. `closed` → shut down.

## Step 1: Kickoff

1. Run `before_run` hook to sync with `origin/staging`.
2. Reproduce the bug or verify current behavior before changing code.
3. Create a feature branch from `staging`: `git checkout -b feature/<name>`.
4. Write a brief plan with acceptance criteria before touching code.

## Agent orchestration

The primary Sol agent owns the issue, implementation, integration, validation
decisions, Git operations, PR, and final report. It is the only agent allowed
to edit source files.

Use the project agents under `.codex/agents/` deliberately:

- `code_explorer` maps unfamiliar Next.js, React, and Three.js execution paths before edits.
- `visual_qa` reproduces and verifies layout, motion, WebGL, responsive, and accessibility behavior.
- `reviewer` performs the final correctness, lifecycle, performance, and regression review.
- `verifier` runs the required command suite once the working tree is stable.

Delegation rules:

1. Delegate only bounded, independent work with a concrete evidence-based output.
2. Run at most two subagents concurrently.
3. Parallelize independent reads or final review plus verification; keep dependent work sequential.
4. Do not spawn multiple implementation agents or allow agents to edit overlapping files.
5. For visual changes, run `visual_qa` before editing to establish a baseline and after editing at desktop and mobile breakpoints.
6. For medium/high-risk changes, run `reviewer` after implementation and resolve every material finding before handoff.
7. Treat subagent completion as evidence, not completion of the issue; the primary agent must synthesize results and verify every acceptance criterion.

## Page freshness metadata

Before the final commit for any change intended to ship, update `metadata.other.date` in `app/layout.tsx` to the current ISO 8601 timestamp, including its timezone offset. Confirm the date again before opening the PR or promoting to production. Skip only local investigations that will not be deployed.

## Step 2: Execution

1. Implement against the plan.
2. After changes: run `npm run typecheck` — zero errors required.
3. After changes: run `npm run build` — must complete without errors.
4. Run `npm run lint` — no new lint errors.
5. Before pushing: confirm all checks pass.
6. Push branch, open PR against `staging`. PR body MUST include `Closes #<N>`.
7. Merge PR (squash) into `staging`.

## Step 3: Rework

1. Re-read full issue + all PR comments.
2. Close existing PR, create fresh branch from `origin/staging`.
3. Start fresh, execute end-to-end.

## Workpad template

```md
## Workpad

<hostname>:<abs-path>@<short-sha>

### Plan

- [ ] 1. Parent task
  - [ ] 1.1 Child task

### Acceptance Criteria

- [ ] Criterion 1

### Validation

- [ ] `npm run typecheck` — zero errors
- [ ] `npm run build` — clean build
- [ ] `npm run lint` — no new errors

### Notes

- <short progress note with timestamp>
```

## Knowledge graph (graphify)

`graphify-out/` — local-only, gitignored. Contains a clustered knowledge graph of the codebase.

**Claude/Codex uses it automatically** via `.claude/skills/graphify/SKILL.md` — no manual steps needed for AI-assisted work.

**Regenerate after major refactors:**
```bash
graphify extract . --backend ollama --model llama3
graphify cluster-only .
```
