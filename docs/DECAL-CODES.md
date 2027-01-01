# Codes for special decals

A special decal is a decal of ours that is not in BoostHub and not in this repository. Somebody gets it with a code. A code
is for one player, or for as many as we say, and each player can use it once. The decal is then in all of that player's careers.

For players there is one place for every code: the game menu (**F10**, or Start on the controller) > **Redeem a code**, the
same in all three menus. It takes decals, drops, the recovery word, codes for versions and a friend's code. The buttons at the
decals and the drops open the same window.

## Give five codes away

Once everything is set up (below), for a decal that is packed and uploaded:

```powershell
node scripts/decal-codes.js make "<decal>" 5 supporters
```

This prints five codes, `BHD-XXXX-XXXX-XXXX-XXXX-XXXX`. Send each to one person, in a **private message**. A code posted
in a public channel belongs to whoever is fastest: good for a giveaway, bad for a thank-you.

| | |
| --- | --- |
| one code for many | `make "<decal>" 1 giveaway --players 100`: the first 100 players, each once. Fine to post in a channel |
| codes that run out | `make "<decal>" 5 giveaway --until 2027-01-31` (that day still counts) |
| who has used theirs | `list`, or `list supporters` |
| a code went to the wrong person | `off <code>` (and `on <code>`), as long as it is not used |
| somebody lost theirs, or their PC and the recovery word | `replace <code>`: prints a new one, the old one goes off |

The script writes down every code with its label. It does not know who has which one: use the label for that
(`make "<decal>" 1 "bug 123"`).

## The bot

Our Discord bot makes the codes: `/code`, leaf through the pictures, choose, and say for whom: one player, a number of
players, everybody, everybody until a time. So there is no list to keep and nothing to cross out. It also knows which codes are
out there and says of any message which codes in it are still good. How the two talk is in [CODES-BOT.md](CODES-BOT.md).

```powershell
node scripts/decal-codes.js bot                        # once: makes the bot's word, writes bot.env, prints GIFTS_BOT
node scripts/decal-codes.js picture all C:\path\to\pictures   # <id>.jpg for each decal; or picture "<decal>" file.jpg
node scripts/decal-codes.js names                      # after every upload: names, cars and pictures for the bot
```

The server needs the migrations up to `20261231210000_gifts_neve.sql` and the function deployed again. The SHA-256 of the two
words are its secrets `GIFTS_ADMIN` and `GIFTS_BOT`, or rows in `gifts.words` (`admin`, `bot`): **one of the two has to be there
before the function is deployed**, or this script is locked out. The bot needs the two lines of `bot.env`. Its word can look, make
codes (200 a day for one player, 10 open ones) and switch them; packages, keys and names it cannot reach.

**Used up codes go by themselves.** 45 days after a code was used up or ended it is deleted; that the player has the decal is
kept apart from it (`gifts.owned`), so the recovery word still works. A code that was switched off stays, or whoever used it would get
the decal back.

## The packages somewhere else

What runs out on the free plan is not the codes but the traffic: every redeemed decal is a download of 4 to 13 MB, and 5 GB a month
are about 700 of them. A code without a limit can use that up in an evening. The packages are sealed (the key comes with the code),
so they may lie in public:

```powershell
node scripts/decal-codes.js mirror C:\path\to\folder     # every package under its name on the server
```

Put them where a file is given **without being sent on to another address** (BoostHub refuses that): raw.githubusercontent.com or
GitHub Pages do, the files of a GitHub release do not. The address goes into the server's secret `GIFTS_FILES`. A package that is
not there comes from the server as before, so nothing breaks when one is forgotten.

## A new decal

```powershell
node scripts/decal-codes.js pack "C:\path\to\the design's folder"
node scripts/decal-codes.js upload "<decal>"
```

`pack` takes a design's folder (what belongs in it: `core/plugins/car-presets/decal-designs.js`) or one still picture of
2048 x 2048: `pack picture.png --name "Name" --body 23` (23 is the Octane). It makes the small pictures it needs; the one
for friends needs ffmpeg. Packed again under the same id, a decal is replaced for everybody who redeems from then on.
Who has it already keeps the old one.

Several at once: `pack` also takes a folder with design folders in it, and `upload` and `make` take `all`:

```powershell
node scripts/decal-codes.js pack "C:\path\to\designs"
node scripts/decal-codes.js upload all
node scripts/decal-codes.js make all 5 supporters
```

`upload all` leaves out what is on the server already, so it can be started again after a broken line. `make all 5` makes five
codes for **each** decal.

## A drop instead of a decal

A code can also give a drop with only our own decals in it (the ones of the plugin free-decals: rewards.js, `POOLS`):

```powershell
node scripts/decal-codes.js drop animated
node scripts/decal-codes.js upload "Animated Drop"
node scripts/decal-codes.js make "Animated Drop" 5 giveaway
```

`static` instead of `animated` for the one with decals that stand still. What comes out is drawn on the player's PC, never
something they have. **Every code is one drop**: two different codes for the same packed drop give two, the same code never counts
twice, also one for many players. That needs v0.3.0-beta.41 and the server with `20261231180000_gifts_twice.sql`; an older BoostHub
says the code stays good and leaves it as it is. A BoostHub older than v0.3.0-beta.35 cannot open it and keeps it until
it is updated.

## The shelf: decals for everybody, without an update

*Garage > New decals* shows a list from the internet, signed by us. A player takes what they like; it is theirs from then on,
also without internet and when it is taken off the list. BoostHub asks for the list when that page is opened, and sends
nothing about anybody.

```powershell
node scripts/decal-codes.js shelf add "<decal>" ["who made it"]   # a packed decal
node scripts/decal-codes.js shelf off "<decal>"                   # whoever has it keeps it
node scripts/decal-codes.js shelf build C:\path\to\shelf          # signs the list, writes everything into one folder
```

Nothing goes online by these. The folder goes where `gifts.json` says (`"shelf"`, an address with https); while that is empty the
page is not there at all. GitHub is the place for it: no limit of 5 GB a month as on the server of the codes.

- **The decal's key is in the list**, so a decal on the shelf is free for all and its codes are worth nothing.
- A decal somebody sends us goes the same way as ours: look at it, `pack` it, `shelf add` it. Nothing gets there by itself.
- A list older than the one a player has is refused, and so is everything our key did not sign.

## Set up, once

1. `node scripts/decal-codes.js setup` makes our signing key and the word the server knows us by, in
   `Documents\BoostHub-Codes\decals`. It writes the **public** key into `gifts.json` (commit that) and prints
   `GIFTS_ADMIN`, a secret for the server. **Keep a copy of the folder**: without the signing key nobody can make another
   decal that the released BoostHubs open.
2. A Supabase project of its own, on the free plan. In `server/`:

   ```powershell
   npx supabase link --project-ref <ref>
   npx supabase db push
   npx supabase secrets set GIFTS_ADMIN=<what setup printed>
   npx supabase functions deploy gifts
   ```

   This makes the tables, the private storage bucket `gifts` and the function. (Claude can do the same through the
   Supabase connector.)
3. `node scripts/decal-codes.js server https://<ref>.supabase.co/functions/v1/gifts` writes the address into `gifts.json`.
   Commit that too.
4. `node scripts/decal-codes.js ping` must say "awake". Then pack, upload, make.
5. Players can redeem from the next release on. An older BoostHub has no field for it.

## What it costs

Nothing on the free plan. What it allows a month, and what we use:

| | allowed | one redeemed code |
| --- | --- | --- |
| traffic out | 5 GB | one package, 4 to 13 MB: about 700 codes a month (see "The packages somewhere else") |
| storage | 1 GB | nothing (one package per decal) |
| function calls | 500,000 | 1 |
| database | 500 MB | nothing worth a number |

An account may have two free projects. Beyond the free amounts Supabase does not send a bill; it writes first and then
holds the project back.

## It sleeps

Supabase pauses a free project that was hardly used for a week, and writes an e-mail about a week before. **A few
requests to the database every day** keep it awake. `ping` is such a request. Something that runs anyway should send it
three times a day; the best place is our Discord bot:

```
POST <address>   content-type: application/json   {"v":1,"do":"ping"}
```

It needs no key and tells nothing but how many decals there are.

Asleep already: supabase.com/dashboard, open the project, **Resume project**. It takes a few minutes and everything is
there again. This works for a year after it fell asleep. After that the packages and codes on this PC are what is left:
set up a new project, upload, and make new codes.

## When it is down

- Every decal that was redeemed goes on working. The app asks the server when somebody redeems and at no other time.
- Who tries a code reads that the server is asleep and the code stays valid. Nothing is lost: a code is used only when
  the server answered.
- If the line breaks between the code and the decal, the decal is theirs already. The window offers to fetch it again,
  and the same code works again for the same player.

## A new PC, two PCs, a lost key

BoostHub makes a random key with the first code: that is the "account". There is nothing to sign in to. Windows locks the
key for this user, so it is worth nothing in a copied folder.

- **Recovery word** (`BHR-...`, in the same window): the key to write down, copy or save as a file. Entered on another PC, all
  decals come back. That is the way for a new PC, a new Windows, and for two PCs.
- Reinstalling BoostHub with its data kept: nothing to do.
- No recovery word and the old PC gone: `replace <code>`.

## What cannot be prevented

- **Using a code for many twice.** "Once per player" goes by the BoostHub account on that PC. Who deletes their BoostHub data and starts anew is a new player to the server. We could ask for a mark of the PC itself; we do not, because it would be something about the person.
- **Handing the recovery word on.** Whoever has it has the decals. `list` says so when a decal was fetched more than five
  times; `off <code>` stops further PCs, but what is on a PC stays there.
- **Copying the picture.** The decal has to be drawn on the player's PC, so it can be taken from there: a screenshot, or
  the files unpacked for Rocket League. The code of BoostHub is public, and somebody who knows how can also take the opened
  package out and build a BoostHub that shows it. The lock keeps honest people honest; it is no copy protection.
- **Taking a decal back.** Once redeemed it works without internet, so nothing can switch it off.

What is prevented: a code used twice, codes guessed (94 random bits, and wrong tries are slowed down), codes read out of
the database (only their hashes are in it), a copied folder that simply works, and foreign shader text: the app opens
only what our key signed, even if somebody took over the server.

## What the server knows of a player

The hash of a random key, which code it used, on which day, and how often the decal was fetched; when the code is gone, only which
decal it has. Of the team it knows who made a code (Discord's id and name). No name, no Discord, no IP
address, and the function writes none of it into its log. Supabase itself keeps connection logs of every project for a
short time, as any host does.

## Testing

```powershell
node --test test/gifts.test.js test/gifts-server.test.js
```

runs everything against `server/local.mjs`, the same handler with its data in memory. The same questions go to a real
Postgres with the migration in it when `BOOSTHUB_TEST_PG` (its address) and `BOOSTHUB_TEST_PG_MODULE` (the npm package
`pg`) are set. **Only ever an empty one for tests: the schemas `gifts` and `storage` are dropped first.**
`node server/local.mjs 8788` starts it for a test hub; `BOOSTHUB_CODES` moves the folder with the secrets.
Never commit a `gifts.json` with a test's key or address.

Where what is: `gift-codes.js` (code, account, word), `gift-package.js` (the signed file), `gifts.js` (redeeming),
`gifts-ui.js` (the window), all in `core/plugins/car-presets`; `server/supabase` (migration and function).
