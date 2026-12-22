# Dotan Personal Website

<!-- deployment-links:begin -->
[![Open Production](https://img.shields.io/badge/Production-111827?style=for-the-badge&logo=vercel)](https://dotanv.vercel.app/) [![Open Staging](https://img.shields.io/badge/Staging-2563eb?style=for-the-badge&logo=vercel)](https://dotanv-git-staging-dotanvgs-projects.vercel.app/)

Staging requires authorized Vercel access.
<!-- deployment-links:end -->

Personal portfolio site for Dotan VG, built as a dual-mode experience:

- **Clean mode** presents a polished portfolio with cinematic motion, focused copy, and a structured view of experience and education.
- **Explore mode** is a 3D "man cave" room: an arcade cabinet that plays Dotan's games, a desk computer with his other projects, and a whiteboard with his career timeline.

[Live Demo](https://dotanv.vercel.app)

![Dotan Personal Website homepage preview](.github/assets/readme-homepage.png)

## Highlights

- Dual-mode portfolio experience with a quick toggle between **Clean** and **Explore**
- Interactive 3D scenes for the explore experience
- Responsive, animated UI for desktop and mobile
- Built as a modern App Router project with TypeScript

## Cookie consent

`public/consent.js` is the shared, UI-free consent core (copied into the game repos). The personal site shows the choice in Mini Dotan's speech bubble on the first visit. API and config: [`public/consent.md`](public/consent.md).

## Tech Stack

- Next.js 15
- React 19
- Three.js
- Tailwind CSS
- Framer Motion

## Explore mode

Open `/?mode=explore`. The room is built procedurally with React Three Fiber and drei (no model files).

| | Mouse / touch | Keyboard |
|---|---|---|
| Visit a station | Click or tap it, or its dock button | Tab or arrow keys |
| Open it | Click or tap | Enter |
| Close a game, then step back to the overview | Close / Overview buttons | Esc |

- `components/room/stations.ts`: station order, camera framing (pure, unit tested).
- `components/room/Room.tsx` and `textures.ts`: geometry, lights, materials, canvas textures.
- `components/room/Panels.tsx`: the DOM content pinned over each station (game picker and player, projects, career whiteboard), built only from `content/`.
- `components/room/games.ts`: arcade games. A game is embedded in an iframe only when its own `frame-ancestors` allows this site; otherwise it opens in a new tab. `next.config.ts` `frame-src` lists exactly these origins.
- Rendering tiers (`quality.ts`) step down DPR, shadows and anti-aliasing on slow devices; with reduced motion, camera moves are instant cuts and nothing animates by itself.
- `/llms-full.txt` is generated from `content/` at build time.

## Run Locally

Use Node 22 (`.nvmrc`), at least 22.18 for the test loader.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

Additional commands:

```bash
npm run typecheck
npm run lint
npm run build
npm test            # unit tests (Node >= 22.18)
npm run smoke       # HTTP GET checks of the documented staging preview and its assets
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for the smoke URL override, authentication
limits, deployment configuration and CI checks. Feature-branch Git deployments
are disabled; only `main` and `staging` are enabled in `vercel.json`.

Browser checks run against a production build (the site's CSP blocks the dev server's `eval`, so the dev server can't be used for this):

```bash
npm run build:e2e   # same as npm run build
npx next start -p 3300
npm run test:e2e    # Mini Dotan, consent, SEO, room navigation and fallbacks
node e2e/capture.mjs  # screenshots of every station + keyboard tour frames
```

Screenshots and reports land in `e2e/artifacts/` (or `E2E_OUT`).

## License

This repository does not currently include an open-source license. Unless a license is added, all rights are reserved.
