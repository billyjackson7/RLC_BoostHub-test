# For everyone who works on BoostHub, people and AI agents alike

Read this first, in every session. How to build and test is in [CONTRIBUTING.md](CONTRIBUTING.md), how to release in
[docs/RELEASING.md](docs/RELEASING.md).

## Before you build something new

Go through [docs/CHECKLIST.md](docs/CHECKLIST.md) before you start and before you say it is finished. Every new feature has
forgotten an old system so far: the forfeit, the scoreboard, the matches with friends, one of the three menus. The list names
them all, and says what every kind of match does. A new kind of match gets its row there; the tests fail without it.

## When updates come out

- **Tuesday and Friday: the big updates.** Large new features go out on these two days, and only on these.
- **The other days: small updates, when there is something for one.** A small feature, or smaller bugs that break nothing.
- **Something is broken: at once.** When a bug breaks the game, or keeps people from really playing, the fix should be out
  within 30 minutes. Everything else waits for it. The only exception is the night: then it is the first thing in the morning.
- **Release during the day, never at night.** After a release somebody has to be there to see whether it broke something, and
  to put it right.

What this means for the work:

- A big feature that is finished on another day is kept for the next Tuesday or Friday.
- A fix for a broken game contains only the fix, on top of the version that is out. Nothing unfinished goes with it.
- After every release, look at the new issues and reports before starting anything else.
- A release is published only with the owner's go-ahead, also an urgent one: get it ready, test it, then ask.
