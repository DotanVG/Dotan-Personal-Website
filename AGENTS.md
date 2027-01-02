## Ponytail / Minimal Senior Dev Mode

- Prefer deletion over addition.
- Prefer existing code, stdlib, browser/native APIs, and installed dependencies before adding new code or dependencies.
- Avoid new abstractions unless there are at least two real implementations or a clear current need.
- Keep diffs small.
- Do not add scaffolding "for later".
- Never simplify away security, trust-boundary validation, accessibility basics, or data-loss prevention.
- For deliberate shortcuts, add a comment with the format:
  // ponytail: [shortcut], upgrade when [specific condition]
- For non-trivial logic, add the smallest runnable check or test that would fail if the logic breaks.

## Project memory

`MEMORY.md` in the root holds what the owner decided about this project, and why. No tool loads it for you.

- **Read it** before you change design, gameplay, wording, tools or release steps, and before you ask the owner something it may answer. The owner's newest message wins over a line there. A `said` line wins over your own preference, and an `inferred` line is only a hint.
- **Write to it** when the owner picks, rejects or corrects something, or says "always" or "never" about this project. Add one line in the same PR as the work: `- **Decision.** Why. (said YYYY-MM-DD, source)`. Use `inferred` when you concluded it yourself.
- **Keep it small.** When a decision changes, edit its line. Delete what is no longer true. Over 40 lines, merge or drop before you add.
- **Leave out** what the code, Git or Linear already shows, task status, secrets, and anything about people's private lives. This repository is public, so write only what fits a public page. Preferences that are not about this project do not belong here.
