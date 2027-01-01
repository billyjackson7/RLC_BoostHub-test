# The codes and our Discord bot

Neve hands out the codes. Nobody keeps a list any more: a code is made at the moment somebody needs one, and the server
throws it away some weeks after it was used up. This page is what the bot and the server agree on. What a code is, and
everything about decals and packages, is in [DECAL-CODES.md](DECAL-CODES.md).

## Asking

`POST <DECALS_URL>` with `content-type: application/json` and the header `x-boosthub-bot: <DECALS_WORD>`. The body is
`{ "v": 1, "do": "...", ... }`. The answer is always JSON: `{ "v": 1, "ok": true, ... }` or `{ "v": 1, "ok": false, "why": "..." }`.

| why | what it means |
| --- | --- |
| `admin` | the word is wrong or not set on the server |
| `bad` | something in the question is not as described here |
| `item` | there is no such decal or drop |
| `enough` | today's limit; `left` says how many still go: `{ one, open }` |
| `trouble`, no JSON at all, no answer | the server is asleep or down. Nothing was handed out; try again later |

`make` is never repeated by itself after a timeout: the first one may have worked. `list` shows what was made.

### `bot.catalog`: what there is

```json
{ "groups": [{ "id": "decals", "name": "Decals", "count": 26 }, { "id": "drops", "name": "Drops", "count": 2 }],
  "items": [{ "id": "5a1f6728430f0134", "group": "decals", "kind": "design", "name": "Vortex", "about": "", "cars": ["Octane"],
              "everybody": false, "picture": "5a1f6728430f0134-0123456789ab.jpg", "size": 7700000,
              "players": 12, "free": 95, "many": 1 }],
  "left": { "one": 200, "open": 10 }, "once": 25, "traffic": { "mb": 840, "of": 5000 } }
```

- **Show the groups that come, do not write them into the bot.** Goal explosions appear by themselves (`explosions`) once the
  first one is on the server.
- `everybody: true`: every player has it already (it ships with BoostHub). Say so; a code for it is worth nothing.
- `players`: how many got it. `free`: codes for one player nobody used. `many`: codes for more than one that still work.
- `traffic`: what this month's codes made players download, in MB, and what the server may send. `null`: it does not matter,
  the packages lie somewhere else. Warn from 70 percent on, and before an open code while it is not `null`:
  one player who redeems is `size` bytes.
- `picture` is a file name or `null`. It changes when the picture does, so keep pictures by this name.

### `bot.picture`: `{ "item": "<id>" }`

Gives `{ "file": "...", "url": "https://...", "type": "image/jpeg" }`. The address works for ten minutes: fetch the picture,
keep it, and send it to Discord as an attachment (`attachment://...` in the embed). Never put the address into an embed.

### `bot.make`: new codes

```json
{ "item": "5a1f6728430f0134", "count": 1, "players": 1, "hours": null, "note": "bug report", "by": { "id": "123", "name": "slipz" } }
```

| | `players` | `hours` | `count` |
| --- | --- | --- | --- |
| one code, one player | `1` | `null` | 1 to 25 |
| everybody, no end | `"unlimited"` | `null` | 1 to 5 |
| everybody, until a time | `"unlimited"` | 1 to 8760 | 1 to 5 |
| the first 100 players | 2 to 100000 | `null` or 1 to 8760 | 1 to 5 |

A code for one player can have `hours` too. `by` is who asked for it (Discord's id and name), `note` is up to 80 letters. Every player can
use a code once, whatever it is for. Gives
`{ "codes": ["BHD-...."], "item": { "id", "name" }, "players": 1, "until": null, "left": { "one": 199, "open": 10 } }`;
`until` is a time as `2027-01-02T18:00:00.000Z` (for Discord: `<t:seconds:R>`).

A day (UTC) allows 200 codes for one player and 10 open ones (for more than one). The bot's word lies on another PC than ours:
this is all somebody who stole it could make.

**A code for one player is in this answer and nowhere else**, the server keeps only its hash. Never write one into a log.

### `bot.list`: what is out there

`{ "live": true, "item": "<id>", "by": "<Discord id>", "max": 50 }`, everything optional. Only codes the bot made, newest first
(at most 100). `live`: only those that still work.

```json
{ "codes": [{ "hash": "...", "code": "BHD-...", "end": "7K2P", "item": "5a1f...", "name": "Vortex", "players": "unlimited", "taken": 34,
              "made": "2026-12-31", "until": "2027-01-02T18:00:00.000Z", "note": "stream", "by": { "id": "123", "name": "slipz" }, "is": "free" }] }
```

`code` is there for open codes only (they are posted in public anyway); of one for a single player only its last four letters, `end`, are known.

### `bot.look`: which codes in this text are still good?

`{ "text": "<a whole message, up to 20000 letters>" }`. Gives a row for each code in it, in the order of the text, at most 200, like
those of `list`. `is`: `free`, `used` (nobody else can use it), `ended`, `off` or `unknown`. `typos`: how many look like a code but have a mistake.
This also works for the old lists.

### `bot.switch`: `{ "hashes": ["..."], "off": true }` or `{ "text": "...", "off": true }`

At most 20 codes. Gives `changed`. Off: nobody can redeem it, and who did cannot fetch it again on a new PC. `off: false` undoes it.

### `{ "do": "ping" }`

Three times a day, without the header. It keeps the free server awake.

## What it should look like in Discord

One command, `/code`. Every step changes the same message, and only the one who asked sees it (ephemeral).

1. **What for?** A button or a menu for every group: Decals, Drops, later Goal Explosions. Beside them *Active codes* and *Check codes*.
2. **Leafing through.** An embed with the name, the big picture and "For: Octane"; `everybody` is said here. Below: ◀ ▶ with "3 / 26",
   a menu to jump to one (Discord allows 25 entries, so in pages), **Choose**, Back.
3. **What kind of code?** *One player* · *Unlimited* · *Unlimited with a time limit* · *A number of players*. Then how many (1, 5, 10, 25)
   or how long (1 hour, 24 hours, 3 days, 7 days, 30 days, own), and a note if they like.
4. **Sure?** One line that says it all: "10 codes for Vortex, each for one player". For open codes with the warning about `traffic`.
5. **The codes**, one a line in a code block to copy, and a button that makes an announcement to post for an open one.

*Active codes*: the rows of `bot.list` with how many used it, the time left, who made it, and a button to switch it off. *Check codes*: a
field to paste a message into, and the same as *Apps > Check codes* on any message.

**Who may:** a list of people and roles in the bot's settings, now ikwy, slipz and the role Developer; more can be added without
a new version. Checked at **every** click, not only at the command. Everybody else reads that it is for the team.
