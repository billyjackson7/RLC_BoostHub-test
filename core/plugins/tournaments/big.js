"use strict";

/**
 * Bigger tournaments (issue 163; pure logic, no game access): venues in real cities, open qualifiers in front of the
 * main event, brands that only come to a host with a name, and what can go wrong.
 *
 * "Big" is a tournament that uses one of them: more than 64 teams, an open qualifier, or a venue from the list. Only
 * those play by the rules here; every other tournament keeps the rules it always had.
 */

const L = (de, en) => ({ de, en });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ venues (real cities, made-up names)

/** per kind: build per seat, rent per seat and day, the average ticket, and the plain venue it counts as elsewhere */
const KIND = {
  hall: { setup: 22, day: 12, price: 22, as: "hall" },
  arena: { setup: 24, day: 14, price: 34, as: "arena" },
  bigarena: { setup: 28, day: 16, price: 42, as: "arena" },
  dome: { setup: 32, day: 18, price: 50, as: "stadium" },
  stadium: { setup: 40, day: 21, price: 48, as: "stadium" },
};
const row = (region, level) => (kind, city, name, seats) => ({ id: `${region}-${kind}`, region, kind, city, name, seats, level });
const eu = row("eu", 1.1);
const na = row("na", 1.15);
const sam = row("sam", 0.8);
const mena = row("mena", 1.05);
const oce = row("oce", 1.05);
const apac = row("apac", 1);
const ssa = row("ssa", 0.75);
const VENUES = [
  eu("hall", "Hamburg", "Dockside Hall", 1800),
  eu("arena", "Copenhagen", "Harbour Light Arena", 5500),
  eu("bigarena", "Lyon", "Twin River Arena", 12000),
  eu("dome", "London", "Thameside Dome", 19000),
  eu("stadium", "Madrid", "Sol de Oro Stadium", 62000),
  na("hall", "Austin", "Red Brick Hall", 1600),
  na("arena", "Toronto", "Maple Light Arena", 6500),
  na("bigarena", "Chicago", "Lakewind Arena", 13000),
  na("dome", "Los Angeles", "Pacific Crown Dome", 20000),
  na("stadium", "Dallas", "Big Prairie Stadium", 72000),
  sam("hall", "Santiago", "Andes View Hall", 1400),
  sam("arena", "Buenos Aires", "South Wind Arena", 5000),
  sam("bigarena", "Bogotá", "Emerald Hill Arena", 10000),
  sam("dome", "São Paulo", "Golden Tree Dome", 17000),
  sam("stadium", "Rio de Janeiro", "High Tide Stadium", 64000),
  mena("hall", "Casablanca", "White Gate Hall", 1500),
  mena("arena", "Dubai", "Falcon Bay Arena", 6000),
  mena("bigarena", "Cairo", "Lotus Bank Arena", 11000),
  mena("dome", "Riyadh", "Desert Crown Dome", 18000),
  mena("stadium", "Doha", "Pearl Coast Stadium", 48000),
  oce("hall", "Auckland", "Long Cloud Hall", 1300),
  oce("arena", "Brisbane", "River Bend Arena", 5000),
  oce("bigarena", "Melbourne", "Southern Glow Arena", 11000),
  oce("dome", "Sydney", "Blue Harbour Dome", 16000),
  oce("stadium", "Perth", "Sunset Coast Stadium", 52000),
  apac("hall", "Singapore", "Lantern Quay Hall", 1700),
  apac("arena", "Seoul", "Silver Bridge Arena", 6500),
  apac("bigarena", "Osaka", "Cherry Port Arena", 12000),
  apac("dome", "Tokyo", "Neon Bay Dome", 21000),
  apac("stadium", "Manila", "Sunrise Isles Stadium", 55000),
  ssa("hall", "Nairobi", "Acacia Hall", 1200),
  ssa("arena", "Lagos", "Lagoon Lights Arena", 5000),
  ssa("bigarena", "Accra", "Golden Shore Arena", 9000),
  ssa("dome", "Cape Town", "Cloud Peak Dome", 14000),
  ssa("stadium", "Johannesburg", "Highland Star Stadium", 58000),
];
const VENUE_BY_ID = new Map(VENUES.map((v) => [v.id, v]));

/** a venue of the list with its prices (real dollars), or null */
function venue(id) {
  const v = VENUE_BY_ID.get(id);
  if (!v) return null;
  const k = KIND[v.kind];
  return Object.assign({}, v, { as: k.as, cap: v.seats, setup: Math.round((v.seats * k.setup * v.level) / 1000) * 1000, day: Math.round((v.seats * k.day * v.level) / 1000) * 1000, price: Math.round(k.price * v.level) });
}
const venues = () => VENUES.map((v) => venue(v.id));

/**
 * How many people want a seat on a good day. The stars in the field, the host's name, the prestige and the prize pool
 * bring them; a bigger building does not. o: { star 0..1, hostFollowers, prestige, pool (real dollars), away (the
 * venue is outside the host's region) }
 */
function demand(o) {
  const star = clamp(Number(o.star) || 0, 0, 1);
  const pull = clamp(Math.log10(1 + Math.max(0, Number(o.hostFollowers) || 0) / 50000), 0, 2);
  const prestige = clamp(Number(o.prestige) || 1, 0.7, 1.3);
  const pool = clamp(Math.sqrt(Math.max(0, Number(o.pool) || 0) / 500000), 0.3, 2);
  return (700 + 12000 * Math.pow(star, 1.2) * (0.35 + 0.8 * pull) * pool) * prestige * prestige * (o.away ? 0.85 : 1);
}

// ------------------------------------------------------------------ the open qualifier

/** all the teams of a tournament with a qualifier: the ones in the main event and the ones who sign up */
const TOTALS = [64, 128, 256, 512];
const MAIN_MAX = 128;
/** what a team that signs up costs (real dollars): admins, servers, checks */
const SIGNUP = { base: 3000, team: 60 };

/** does this config allow a qualifier, and which totals */
const totalsFor = (cfg) => (cfg.nations || cfg.circuit || cfg.size < 8 || (cfg.format && cfg.format.type === "qualifier") ? [] : TOTALS.filter((n) => n >= cfg.size * 2));
/** the places the qualifier plays for: a quarter or half of the main event */
const slotsOf = (cfg) => (cfg && cfg.quali ? Math.max(2, Math.floor(cfg.size / (cfg.qualiHalf ? 2 : 4))) : 0);

const isBig = (cfg) => !!cfg && (cfg.size > 64 || !!cfg.quali || (!!cfg.lan && !!cfg.site));

const NAME_A = ["Rusty", "Midnight", "Turbo", "Lucky", "Neon", "Sleepy", "Crooked", "Silent", "Wild", "Paper", "Velvet", "Frozen", "Sunday", "Broken", "Golden", "Electric", "Lost", "Tiny", "Angry", "Cosmic", "Backyard", "Salty", "Hidden", "Purple", "Plastic", "Flying", "Dusty", "Royal", "Loud", "Foggy"];
const NAME_B = ["Flippers", "Bumpers", "Wheels", "Boosters", "Kickoffs", "Goalposts", "Demolishers", "Hatchbacks", "Wallriders", "Dribblers", "Overtimers", "Ballchasers", "Whiffers", "Owls", "Foxes", "Badgers", "Pigeons", "Raccoons", "Engines", "Sparks", "Comets", "Pinecones", "Waffles", "Toasters", "Gearboxes", "Rockets", "Crossbars", "Turtles", "Mechanics", "Garage"];
/** made-up names of teams the career does not know, all different, none of `taken` */
function teamNames(n, rand, taken) {
  const used = new Set([...(taken || [])].map((x) => String(x).toLowerCase()));
  const total = NAME_A.length * NAME_B.length;
  // a walk over all pairs with a step that meets each one once
  let step = 7 + Math.floor(rand() * 400);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (gcd(step, total) !== 1) step++;
  const at = Math.floor(rand() * total);
  const out = [];
  for (let i = 0; i < total && out.length < n; i++) {
    const k = (at + i * step) % total;
    const name = `${NAME_A[Math.floor(k / NAME_B.length)]} ${NAME_B[k % NAME_B.length]}`;
    if (!used.has(name.toLowerCase())) out.push(name);
  }
  while (out.length < n) out.push(`Open Team ${out.length + 1}`);
  return out;
}

/**
 * The whole qualifier at once, without fixtures: one knockout per place. clubs: [{ id, name, level }] of the career
 * (the best first), entrants: all teams that sign up, slots: the places. The main event is played by the career's own
 * clubs, so the last club of the career in a knockout does not lose to a team the career does not know.
 * -> { entrants, slots, teams: [club id | made-up name], rounds: [{ bo, left, m: [[a, b, wins a, wins b]] }], through: [club id] }
 * (a and b are places in `teams`). Null when there are no clubs for it.
 */
function runQualifier(o) {
  const rand = o.rand;
  const slots = Math.min(o.slots, o.clubs.length);
  if (slots < 1) return null;
  const known = o.clubs.slice(0, Math.max(slots, Math.min(o.clubs.length, slots * 4, o.entrants)));
  const entrants = Math.max(known.length, o.entrants, slots * 2);
  const teams = known.map((c) => c.id).concat(teamNames(entrants - known.length, rand, known.map((c) => c.name)));
  const level = known.map((c) => Number(c.level) || 60);
  // most of the others are far off, a few are nearly as good as a small club
  for (let i = known.length; i < entrants; i++) level.push(38 + 30 * Math.pow(rand(), 1.7));
  // dealt like groups: the best clubs in different knockouts
  const pots = Array.from({ length: slots }, () => []);
  for (let i = 0; i < entrants; i++) {
    const r = Math.floor(i / slots);
    pots[r % 2 ? slots - 1 - (i % slots) : i % slots].push(i);
  }
  const rounds = [];
  while (pots.some((p) => p.length > 1)) {
    const most = Math.max(...pots.map((p) => p.length));
    const bo = most <= 2 ? 5 : most <= 8 ? 3 : 1;
    const need = (bo + 1) / 2;
    const m = [];
    const left = pots.reduce((a, p) => a + p.length, 0);
    pots.forEach((p, k) => {
      if (p.length < 2) return;
      let alive = p.filter((i) => i < known.length).length;
      const next = [];
      // the best against the last; with an odd number the best is through
      const odd = p.length % 2;
      if (odd) next.push(p[0]);
      const list = odd ? p.slice(1) : p;
      for (let i = 0; i < list.length / 2; i++) {
        const a = list[i];
        const b = list[list.length - 1 - i];
        const win = 1 / (1 + Math.exp(-(level[a] - level[b]) / 6));
        let x = 0;
        let y = 0;
        while (x < need && y < need) rand() < win ? x++ : y++;
        const ka = a < known.length;
        const kb = b < known.length;
        if (ka !== kb && alive === 1 && x > y !== ka) [x, y] = [y, x];
        if (ka && (kb || y > x)) alive--;
        else if (kb && x > y) alive--;
        next.push(x > y ? a : b);
        m.push([a, b, x, y]);
      }
      pots[k] = next.sort((a, b) => level[b] - level[a] || a - b);
    });
    rounds.push({ bo, left, m });
  }
  return { entrants, slots, teams, rounds, through: pots.map((p) => teams[p[0]]) };
}

// ------------------------------------------------------------------ brands that come to a big name

/**
 * Made-up brands (no real companies). min: the host's name (logic.js reputation, 0..1) they ask for; share: of the
 * prize pool and the venue; wants: what they ask of the tournament. Half is paid at the start, half at the end, and
 * only when everything they asked for was there.
 */
const BRANDS = [
  { name: "Stormglass Energy", min: 0.5, share: 0.07, wants: ["full", "seats"] },
  { name: "Tidewell Drinks", min: 0.5, share: 0.07, wants: ["seats", "viewers"] },
  { name: "Vireo Mobile", min: 0.55, share: 0.08, wants: ["viewers", "stars"] },
  { name: "Skyreach Airways", min: 0.6, share: 0.09, wants: ["seats", "stars"] },
  { name: "Meridian Cloud", min: 0.6, share: 0.09, wants: ["viewers", "clean"] },
  { name: "Halden Motors", min: 0.65, share: 0.1, wants: ["full", "viewers"] },
  { name: "Goldspire Bank", min: 0.7, share: 0.11, wants: ["clean", "full"] },
  { name: "Corvane Watches", min: 0.78, share: 0.12, wants: ["clean", "stars"] },
];
const BRAND_K = { cap: 1500000, second: 1000000, nameMin: 0.5 };

/**
 * What a big tournament can bring goes by the host's name (followers), so that a known host who plans well ends in the
 * black about four times in ten and a beginner pays. Measured with scripts/tournament-balance.js; each pair is
 * [a beginner's, a known host's].
 *  cover: the most sponsors carry of the costs that are still open
 *  media: stream, rights and merch together stay below this share of the costs that tickets leave open. Broadcasters
 *         do not pay in full for every day of a long event: without it a cheap one online would print money.
 */
const NAME = { small: 30000, known: 300000, cover: [0.68, 0.78], media: [0.75, 0.78] };
const byName = (pair, followers) => pair[0] + (pair[1] - pair[0]) * clamp(Math.log10(Math.max(1, followers) / NAME.small) / Math.log10(NAME.known / NAME.small), 0, 1);
const coverMax = (followers) => byName(NAME.cover, followers);
/** what is left of `media` when the costs that tickets leave open are `open`: small sums stay, big ones level off */
function mediaLeft(media, open, followers) {
  if (!(media > 0)) return 1;
  const x = media / Math.max(1, open * byName(NAME.media, followers));
  return x <= 0.5 ? 1 : (0.5 + 0.5 * (1 - Math.exp(-(x - 0.5) / 0.5))) / x;
}

/** how many clubs of the top ten of the ranking are in a field */
const starsIn = (clubs) => clubs.filter((c) => c && c.rank != null && c.rank <= 10).length;

/** a brand's demand in numbers, or null when it makes no sense here (seats online). o: { fill 0..1, viewers, stars } */
function demandOf(key, o) {
  if (key === "seats") return o.fill > 0 ? { key, need: clamp(Math.round((o.fill * 100 * 0.95) / 5) * 5, 10, 95) } : null;
  if (key === "viewers") return { key, need: Math.max(1000, Math.round((o.viewers * 0.98) / 1000) * 1000) };
  if (key === "stars") return { key, need: clamp(Math.round(o.stars * 0.7), 2, 6) };
  if (key === "full") return { key, need: 95 };
  return { key, need: 0 };
}

/** the offers of the big brands: none for a small tournament or a host nobody knows. o: { cfg, renown, scale, lead, eco, stars, rand } */
function brandOffers(o) {
  const s = o.scale || 1;
  const name = Number(o.renown) || 0;
  if (!isBig(o.cfg)) return [];
  const list = BRANDS.filter((b) => name >= b.min);
  if (!list.length) return [];
  const pool = o.cfg.prize / s;
  const count = pool >= BRAND_K.second && list.length > 1 ? 2 : 1;
  const venueCost = ((o.eco.costs.find((c) => c.key === "venue") || {}).amount || 0) / s;
  const out = [];
  while (out.length < count && list.length) {
    const b = list.splice(Math.floor(o.rand() * list.length), 1)[0];
    const demands = b.wants.map((k) => demandOf(k, { fill: o.eco.fill || 0, viewers: o.eco.viewers, stars: o.stars })).filter(Boolean);
    const raw = Math.min(BRAND_K.cap, (pool + venueCost) * b.share * (0.6 + 0.6 * name) * (0.9 + 0.2 * o.rand()));
    const amount = Math.round(raw / 1000) * 1000 * s;
    if (amount < 2000 * s) continue;
    out.push({ id: `b${out.length + 1}`, name: b.name, tier: "brand", big: true, demands, amount, arrive: 1 + Math.floor(Math.max(1, o.lead - 5) * o.rand()), status: "future" });
  }
  return out;
}

/** was a demand met? real: { teams 0..1 (of the planned), fill 0..100, viewers, stars, clean } */
function met(d, real) {
  if (d.key === "full") return real.teams * 100 >= d.need;
  if (d.key === "seats") return real.fill >= d.need;
  if (d.key === "viewers") return real.viewers >= d.need;
  if (d.key === "stars") return real.stars >= d.need;
  return !!real.clean;
}

// ------------------------------------------------------------------ what can go wrong

/** cost: of production, venue and staff together; tickets, stream: what is left of them */
const MISHAPS = {
  tech: { cost: 0.07, stream: 0.85, text: L("Die Bühnentechnik fällt aus und muss über Nacht ersetzt werden.", "The stage equipment fails and has to be replaced overnight.") },
  caster: { cost: 0.02, stream: 0.9, text: L("Die Stimme der Übertragung fällt krank aus, Ersatz kostet extra.", "The voice of the broadcast is ill, a replacement costs extra.") },
  servers: { cost: 0.05, stream: 0.85, online: true, text: L("Die Server brechen unter den vielen Spielen ein.", "The servers give way under so many matches.") },
  sales: { cost: 0, tickets: 0.65, lan: true, text: L("Der Vorverkauf läuft schlecht, ganze Blöcke bleiben leer.", "Ticket sales are slow, whole blocks stay empty.") },
  strike: { cost: 0.03, tickets: 0.75, lan: true, text: L("Ein Streik legt Bus und Bahn lahm, viele Fans kommen nicht.", "A strike stops buses and trains, many fans do not make it.") },
  safety: { cost: 0.09, lan: true, seats: 10000, text: L("Die Stadt verlangt mehr Ordner und Absperrungen.", "The city asks for more stewards and barriers.") },
};

/** the chance that something goes wrong: more teams, more seats, more sign-ups; a big crew has it better in hand */
function riskOf(cfg) {
  if (!isBig(cfg)) return 0;
  const v = cfg.lan ? venue(cfg.site) : null;
  const seats = v ? v.cap : 0;
  let p = 0.1 + 0.07 * Math.max(0, Math.log2(cfg.size / 16));
  if (cfg.quali) p += 0.04 * Math.log2(cfg.quali / 32);
  p += seats >= 30000 ? 0.25 : seats >= 14000 ? 0.15 : seats >= 9000 ? 0.1 : seats >= 4000 ? 0.05 : 0;
  p *= { basic: 1.3, pro: 1, premium: 0.8 }[cfg.production] || 1;
  return clamp(Math.round(p * 100) / 100, 0.05, 0.8);
}

/** what goes wrong at this one (0 to 2 things), drawn on the first day */
function drawMishaps(cfg, rand) {
  const p = riskOf(cfg);
  if (!p) return [];
  const v = cfg.lan ? venue(cfg.site) : null;
  const seats = v ? v.cap : 0;
  const keys = Object.keys(MISHAPS).filter((k) => (!MISHAPS[k].lan || cfg.lan) && (!MISHAPS[k].online || !cfg.lan) && (!MISHAPS[k].seats || seats >= MISHAPS[k].seats));
  const out = [];
  for (const chance of [p, p / 2]) if (rand() < chance && keys.length) out.push(keys.splice(Math.floor(rand() * keys.length), 1)[0]);
  return out;
}
/** what the mishaps do: { cost (share), tickets, stream (what is left) } */
function mishapSum(keys) {
  const out = { cost: 0, tickets: 1, stream: 1 };
  for (const k of keys || []) {
    const x = MISHAPS[k];
    if (!x) continue;
    out.cost += x.cost;
    out.tickets *= x.tickets || 1;
    out.stream *= x.stream || 1;
  }
  return out;
}

module.exports = { NAME, coverMax, mediaLeft, KIND, VENUES, venue, venues, demand, TOTALS, MAIN_MAX, SIGNUP, totalsFor, slotsOf, isBig, teamNames, runQualifier, BRANDS, BRAND_K, starsIn, demandOf, brandOffers, met, MISHAPS, riskOf, drawMishaps, mishapSum };
