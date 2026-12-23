# Browser CI impact, shadow phase (DOT-225)

The standalone PR workflow reports proposed test groups in the GitHub Actions job summary. It does not modify CI, releases, or which tests run. The current full browser suite remains authoritative.

| Group | Intended coverage |
| --- | --- |
| smoke | Site opens, enters Explore, and returns to Clean |
| clean | Navigation, portfolio, Mini Dotan and contact interactions |
| mode | Glass switch, gestures, portal, reduced motion and navigation |
| room | Motion, physics, lighting, audio, whiteboard and reset |
| stations | Computer, arcade and whiteboard as integrated interactive stations |
| privacy-seo | Consent, loading of analytics, metadata and crawlable content |

Changed paths are compared against the PR merge base. One change may recommend several groups. Shared, unknown, or unavailable inputs recommend all groups. Before enabling filtering, map each test to runnable groups (including specs spanning more than one group), compare shadow recommendations with full-run outcomes on representative PRs, and keep a scheduled full run plus full fallback for shared or unknown files. No browser gate is relaxed in this phase.
