// Type definitions for BoostHub plugins (MIT, see ../LICENSE).
//
// Use them from plain JavaScript with // @ts-check and a JSDoc type on your activate function:
//
//   // @ts-check
//   /** @param {import("./types/boosthub").MainContext} ctx */
//   module.exports = function activate(ctx) { ... };
//
//   /** @param {import("./types/boosthub").WindowContext} ctx */
//   module.exports = function activate(ctx) { ... };
//
// The game's own data (the career `state`, players, teams, the window snapshot) belongs to RL Career Hub and
// changes with its updates, so it is typed as `any` here on purpose: read it defensively.

/** A text in several languages. German and English are expected; other languages fall back to English. */
export type LocalText = { de?: string; en?: string; [language: string]: string | undefined };
/** A plain text, a key added with ctx.i18n.add, or a LocalText. */
export type Text = string | LocalText;

/** Removes what was registered. */
export type Off = () => void;

// ------------------------------------------------------------------------------------------------ plugin.json

export interface SettingOption {
  value: string | number | boolean;
  label?: Text;
}

export interface SettingDef {
  /** letters, digits, "_", "-" or "."; never rename it (stored values use it) */
  key: string;
  /** "action": a button on the settings page that calls one of your main part's actions (it stores nothing) */
  type: "boolean" | "number" | "select" | "text" | "color" | "action";
  default?: any;
  label?: Text;
  description?: Text;
  /** "global" (default): one value for the whole game; "save": one value per career */
  scope?: "global" | "save";
  /** groups rows on the settings page (a text or an i18n key) */
  section?: Text;
  options?: SettingOption[];
  min?: number;
  max?: number;
  step?: number;
  requiresRestart?: boolean;
  hidden?: boolean;
  /** an API key or similar: a password field, and the window only learns whether it is set */
  secret?: boolean;
  /** another plugin's setting overrides this one: the row is dimmed, with `note` beside it, while it is `is` (default true) */
  lockedBy?: { plugin: string; key: string; is?: any; whenValue?: any; note?: string | Record<string, string> };
  /** type "action": the action the button calls (ctx.actions.register), default: the key */
  action?: string;
  /** type "action": the button's label (default "Run") */
  button?: Text;
}

export interface LanguagePackDef {
  code: string;
  name: string;
  locale?: string;
  file: string;
  rtl?: boolean;
}

export interface PluginManifest {
  /** 2-64 characters: a-z, 0-9, "." or "-"; also the folder name. Never change it: saves use it. */
  id: string;
  name: string;
  /** 1.0.0 or 1.0.0-beta.1 */
  version: string;
  description?: Text;
  features?: Text[];
  author?: string;
  license?: string;
  homepage?: string;
  /** core versions it works with, e.g. ">=0.1.0" (a wrong core version stops the plugin) */
  core?: string;
  /** RL Career Hub versions it was tested with (only a warning) */
  game?: string;
  /** the main-process part */
  main?: string;
  /** window parts, run in this order */
  renderer?: string | string[];
  /** CSS files for the game window (global: prefix every class with your plugin's own short prefix) */
  styles?: string | string[];
  /** CSS for the game's training loading window (drill-loading.html) */
  drillStyles?: string | string[];
  /** more than one look for the window part: `renderer` and `styles` are "standard", a design says what differs */
  designs?: { setting: string } & Record<string, string | { instead?: Record<string, string>; after?: Record<string, string[]> }>;
  /** plugins that must be active first, with version ranges */
  dependsOn?: Record<string, string>;
  /** plugins that must not run together with this one */
  conflicts?: string[];
  /** capabilities this plugin owns; only one plugin per capability can run */
  provides?: string[];
  /** the career types its game hooks run in (default: both) */
  careers?: ("player" | "manager")[];
  defaultEnabled?: boolean;
  settings?: SettingDef[];
  languages?: LanguagePackDef[];
}

// ------------------------------------------------------------------------------------------------ main process

export interface Logger {
  debug(...parts: any[]): void;
  info(...parts: any[]): void;
  warn(...parts: any[]): void;
  error(...parts: any[]): void;
}

export interface GameEvents {
  "game:career-loaded": { state: any; type: "player" | "manager" };
  "game:career-closed": {};
  "game:day-advanced": { state: any };
  "game:match-starting": { state: any; args: any[] };
  "game:match-finished": { state: any; ok: boolean; result?: any; error?: string };
  "game:snapshot": { state: any; snapshot: any; core: { version: string; career: { type: string } | null; plugins: Record<string, any> } };
  "career:relation": { from: string; to: string; before: number; after: number; why: string; by: string };
  "career:condition": { playerId: any; before: Condition; after: Condition; why: string; by: string };
  "career:remember": MemoryEntry & { date: string; by: string };
  "core:started": { plugins: any[] };
  "core:stopping": {};
  "settings:changed": { owner: string; key: string; value: any; before: any; requiresRestart: boolean };
}

export interface MainEvents {
  on<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Off;
  on(name: string, fn: (payload: any) => void): Off;
  once<K extends keyof GameEvents>(name: K, fn: (payload: GameEvents[K]) => void): Off;
  once(name: string, fn: (payload: any) => void): Off;
  /** your own events: name them "<your-plugin-id>:<event>" */
  emit(name: string, payload?: any): void;
}

export interface HookOptions {
  /** higher runs first (default 0) */
  priority?: number;
  /** also run outside the plugin's careers (e.g. while a new career is being made) */
  anyCareer?: boolean;
}

export interface MainHooks {
  /** fn(next, ...args): call next(...args) to run the game's function (or don't, to replace it) */
  around(id: string, fn: (next: (...args: any[]) => any, ...args: any[]) => any, opts?: HookOptions): Off;
  /** runs before the game's function with its arguments (may change the objects they point to) */
  before(id: string, fn: (...args: any[]) => any, opts?: HookOptions): Off;
  /** runs after it: fn(result, args); return a value to replace the result */
  after(id: string, fn: (result: any, args: any[]) => any, opts?: HookOptions): Off;
  /** does this hook point exist in the running game? */
  has(id: string): boolean;
  /** the hook point a name leads to ("engine:x" and "league:x" are one point when they are one function) */
  canonical(id: string): string;
}

export interface MainSettings {
  get(key: string, state?: any): any;
  set(key: string, value: any, state?: any): any;
  all(state?: any): Record<string, any>;
  /** declare more settings at run time (prefer plugin.json) */
  define(defs: SettingDef[]): void;
  onChange(fn: (e: { key: string; value: any; before: any }) => void): Off;
  /** a core setting, read only (e.g. "lite": the menu's performance mode) */
  core(key: string): any;
}

export interface SaveStore<T = any> {
  /** your data in this career (created and migrated if needed); change it in place */
  get(state: any): T;
  has(state: any): boolean;
  set(state: any, data: T): void;
  clear(state: any): void;
}

export interface StoreSchema<T = any> {
  version?: number;
  defaults?: () => T;
  /** { 2: (data) => newData }: runs once when a save with an older version is loaded */
  migrations?: Record<number, (data: any) => any>;
}

export interface MainStore {
  define<T = any>(schema: StoreSchema<T>): SaveStore<T>;
  get(state?: any): any;
  has(state?: any): boolean;
}

export interface DataFile {
  /** the object to change in place (read once from disk) */
  get(): any;
  /** the same as get() */
  load(): any;
  /** write a moment later (several changes make one write) */
  save(): void;
  /** write now */
  saveNow(): void;
}

export interface MainServices {
  /** only names listed in "provides" */
  provide(name: string, impl: any): void;
  get<T = any>(name: string): T | null;
  has(name: string): boolean;
}

export interface MainActions {
  /**
   * A function the window can call with ctx.invoke(name, payload). Return plain data (it is copied).
   * While a match is played the core refuses it, unless duringMatch: true (then it must not change the career).
   */
  register(name: string, fn: (payload: any) => any, opts?: { duringMatch?: boolean; /** it changes the career: the core saves it once it worked */ saves?: boolean }): void;
}

export interface MainUi {
  /** send an event to your window part (ctx.on(name, fn) there) */
  push(name: string, data?: any): void;
  /** add a small, plain view of your data to every snapshot; the window reads it with ctx.snapshot() */
  snapshot(fn: (state: any) => any): Off;
}

export interface MainGame {
  state(): any;
  careerType(state?: any): "player" | "manager" | null;
  /** may this plugin act on that career (its "careers")? */
  runsFor(state: any): boolean;
  /** ask the game to write the career to disk */
  save(): boolean;
  /** a top-level value of a game file: scope "main", "league", "titles", "events", "world", "season-history" */
  get(scope: string, name: string): any;
  /** replace a top-level variable of a game file (prefer hooks: they are undone when the plugin stops) */
  set(scope: string, name: string, value: any): void;
  scopes(): string[];
  language(): string;
  matchRunning(): boolean;
}

export interface Condition {
  /** body, 0..100 */
  fitness: number;
  /** mental health, 0..100 */
  mind: number;
  /** load of the last weeks, 0..100 */
  fatigue: number;
}

export interface Relation {
  score: number;
  why: { date: string; d: number; why: string }[];
}

export interface MemoryEntry {
  type: string;
  text?: string;
  players?: any[];
  teams?: any[];
  data?: any;
}

/** One creator of the scene (core/data/creators.json); relation key "creator:<id>" */
export interface Creator {
  readonly id: string;
  /** "creator:<id>": the key for ctx.career.relate / score */
  readonly key: string;
  readonly name: string;
  /** the Y handle, without @ */
  readonly handle: string;
  readonly platform: "twitch" | "youtube" | "tiktok";
  readonly followers: number;
  /** "rl": mainly Rocket League; "variety": plays many games */
  readonly focus: "rl" | "variety";
  readonly style: "hype" | "chill" | "analyst" | "coach" | "comedy" | "freestyle" | "caster" | "newcomer";
  /** their 2v2 level on the ranked ladder: 0 = Bronze I ... 21 = Supersonic Legend (the ranked plugin's TIERS) */
  readonly tier: number;
  /** the same as a key: "bronze1" ... "gc3", "ssl" */
  readonly rank: string;
  readonly region: "eu" | "na" | "sam" | "mena" | "oce" | "apac" | "ssa";
  /** the same creator in the game's own list (its follow key is "k<gameId>"), or null */
  readonly gameId: number | null;
  /** recently started playing Rocket League */
  readonly isNew: boolean;
  /** may turn up in ranked */
  readonly opponent: boolean;
  /** may post about the user */
  readonly posts: boolean;
}

export interface CreatorQuery {
  focus?: Creator["focus"];
  style?: Creator["style"];
  platform?: Creator["platform"];
  region?: Creator["region"];
  opponent?: boolean;
  posts?: boolean;
  isNew?: boolean;
  minTier?: number;
  maxTier?: number;
  /** ids to leave out */
  skip?: Iterable<string>;
}

/** The creators of the scene, read only: one roster for every feature */
export interface Creators {
  readonly size: number;
  /** problems found in the data file (entries skipped or completed) */
  readonly warnings: readonly string[];
  /** biggest first */
  list(q?: CreatorQuery): Creator[];
  /** by id, "creator:<id>", "@handle", the game's "k<gameId>", the name, or { gameId } */
  get(x: any): Creator | null;
  key(x: any): string | null;
  isKey(k: any): boolean;
  /** one creator with a repeatable random source; bigger ones come up more, q.weight(c) multiplies (0 leaves out) */
  pick(rand: () => number, q?: CreatorQuery & { weight?: (c: Creator) => number }): Creator | null;
}

export interface Career {
  isPlayer(state?: any): boolean;
  /** the user's team (no id) or any team */
  team(state?: any, id?: any): any;
  /** the user (no id) or any player */
  player(state?: any, id?: any): any;
  squad(state?: any): any[];
  mail(msg: { title: string; body?: string; type?: string; link?: string }, state?: any): boolean;
  news(item: { headline: string; body?: string; category?: string; teamId?: any; playerId?: any }, state?: any): boolean;
  post(item: { name?: string; handle?: string; text: string; kind?: string; authorId?: any }, state?: any): boolean;
  /** no club at all: none, a free agent's own side, "Orgless", "Retired" (a team or its name): it never posts like a club */
  isPseudoClub(team: any): boolean;
  /** positive earns, negative pays; false when the user can't pay */
  money(amount: number, note: string, state?: any): boolean;
  /** the player's wallet book, newest first: every money() of every plugin in a player career */
  walletBook(q?: { by?: string; not?: string; since?: string; limit?: number }, state?: any): { d: string; a: number; note: string; by: string }[];
  morale(player: any, delta: number): void;
  /** a repeatable random source for a key */
  rand(key: string): () => number;
  condition(player: any): Condition;
  peekCondition(player: any): Condition;
  nudge(player: any, change: Partial<Condition>, why: string): Condition | null;
  /** training XP for the user (player career): through every training modifier, then the game's grantXp; the XP that arrived */
  train(xp: number, why: string, state?: any): number;
  relation(a: any, b: any): Relation;
  score(a: any, b: any): number;
  relate(a: any, b: any, delta: number, why: string): Relation | null;
  relations(q?: { from?: any; to?: any }): { from: string; to: string; score: number; why: Relation["why"] }[];
  remember(entry: MemoryEntry): (MemoryEntry & { date: string; by: string }) | null;
  memory(q?: { type?: string | string[]; player?: any; team?: any; since?: string; limit?: number }): (MemoryEntry & { date: string; by: string })[];
  modify(kind: "rating", fn: (player: any, state: any) => number | void, label?: string): Off;
  modify(kind: "morale", fn: (player: any, delta: number, state: any) => number | void, label?: string): Off;
  modify(kind: "training", fn: (player: any, gain: number, state: any) => number | void, label?: string): Off;
  explainRating(player: any, state?: any): { owner: string; label: string; delta: number }[];
  /** the creators of the scene (core/data/creators.json) */
  readonly creators: Creators;
}

/** What a plugin's main.js gets: module.exports = function activate(ctx) { ... } */
/** a spot of the screen in Rocket League */
export type RlPosition = "top-left" | "top-center" | "top-right" | "middle-left" | "middle-right" | "bottom-left" | "bottom-center" | "bottom-right";

export interface RlLine {
  text?: Text;
  /** stands right, in `color` */
  value?: Text | number;
  /** "#rrggbb" */
  color?: string;
  size?: "small" | "medium" | "large";
  /** a bar under the line, 0 to 1 */
  bar?: number;
}

export interface RlPanel {
  title?: Text;
  /** "#rrggbb": the title and the bars */
  color?: string;
  /** default "top-right" */
  position?: RlPosition;
  /** moved from that spot, in percent of the screen (-50 to 50; right and down: more) */
  x?: number;
  y?: number;
  size?: "small" | "medium" | "large";
  /** "all" (default): free play, training and the hub's matches; "matches": only those */
  where?: "all" | "matches";
  /** false: no dark box behind it */
  box?: boolean;
  /** at most 12; a line that is only a text can be the text itself */
  lines?: (RlLine | Text)[];
  /** gone by itself after this long */
  seconds?: number;
}

/** a moment of the hub's match; which fields come with which type: docs/rocket-league.md */
export interface RlMoment {
  type: "kickoff" | "goal" | "save" | "epic-save" | "demo" | "clock" | "overtime" | "end" | "aerial" | "air-dribble" | "flip-reset" | "big-shot" | "post" | "demoed" | "round";
  /** the user's team did it */
  my?: boolean;
  /** the user did it */
  you?: boolean;
  /** the ball's speed (goal, big-shot) */
  kph?: number;
  /** in free play */
  practice?: boolean;
  player?: string;
  assister?: string;
  /** seconds on the clock */
  left?: number;
  ot?: boolean;
  /** the user's team first */
  score?: [number, number];
  at: number;
}

/** Rocket League while a match runs. Without it (or without our plugin in it) every call is safe and does nothing. */
export interface RocketLeague {
  readonly running: boolean;
  /** it can show panels and send moments */
  readonly ready: boolean;
  readonly where: "" | "menu" | "freeplay" | "training" | "offline-match" | "online" | "replay" | string;
  /** show a panel or change the one with this id; null takes it away. At most 4 per plugin */
  panel(id: string, def: RlPanel | null): boolean;
  /** a word on the screen that goes by itself (default 4 s, top centre) */
  notice(def: Text | { title?: Text; text?: Text; color?: string; position?: RlPosition; seconds?: number }): boolean;
  /** a moment as it happens; "*": all of them; "report": everybody's numbers at the end of a match */
  on(name: RlMoment["type"] | "*", fn: (moment: RlMoment) => void): Off;
  on(name: "report", fn: (report: any) => void): Off;
}

/** what plugins offer each other; look it up when you need it, plugins start in any order */
export interface PluginLinks {
  /** is that plugin running? */
  has(id: string): boolean;
  version(id: string): string | null;
  /** what it shares, or null */
  get<T = any>(id: string): T | null;
  /** offer something to the others; a second call replaces the first */
  share(api: any): Off;
}

export interface MainContext {
  id: string;
  manifest: PluginManifest;
  /** the plugin's folder */
  dir: string;
  /** a folder for the plugin's own files, outside the install (data\rlc-core\plugins\<id>\), made when asked for */
  readonly filesDir: string;
  version: string;
  core: { version: string; gameVersion: string };
  log: Logger;
  events: MainEvents;
  hooks: MainHooks;
  settings: MainSettings;
  store: MainStore;
  readonly data: DataFile;
  services: MainServices;
  actions: MainActions;
  ui: MainUi;
  game: MainGame;
  /** Rocket League while a match runs: panels, notices, moments (docs/rocket-league.md) */
  rl: RocketLeague;
  /** the other plugins' main parts */
  plugins: PluginLinks;
  career: Career;
}

// ------------------------------------------------------------------------------------------------ game window

export interface SectionDef {
  id: string;
  title: Text;
  /** an icon name (see IconName) */
  icon?: IconName | string;
  order?: number;
  visible?: () => boolean;
  /**
   * How it stands in the menu inside Rocket League: its line there, where in the main menu (the menu's own stand at
   * 10, 20, 30 ...), and the car's place on its list and pages (a name of docs/ingame.md, or yours from addPlace)
   */
  ingame?: { title?: Text; sub?: Text; icon?: string; order?: number; place?: string };
}

export interface PageApi {
  /** the tab id */
  id: string;
  h: typeof h;
  icon(name: string, size?: number): SVGElement;
  t(text: Text, vars?: Record<string, any>): string;
  refresh(): void;
  toast(message: string, kind?: "error"): void;
  close(): void;
  select(tabId: string): void;
  /**
   * Fill the page head the core draws: sub = the page's one-line state, center = a switch, action = the page's one
   * secondary button (or a list). Each key given replaces what was there; null empties it.
   */
  head(def: { sub?: Text | null; kicker?: Text | null; title?: Text; center?: HTMLElement | null; action?: HTMLElement | HTMLElement[] | null }): void;
}

export interface TabDef {
  /** "<your-plugin-id>.<name>" */
  id: string;
  /** a section id: yours, or "home", "career", "team", "competitions", "stats" (career-ui), "settings" */
  section: string;
  title: Text;
  /** the big title on the page (default: title) */
  pageTitle?: Text;
  /** the gold word over the title (default: the section's name); false for none */
  kicker?: Text | false;
  subtitle?: Text;
  order?: number;
  visible?: () => boolean;
  /** a number or "dot" on the tab and its section */
  badge?: () => number | "dot" | 0;
  /**
   * The picture behind the page title: a core key ("career", "money", "ranked", "competitions", "team", "stats",
   * "rivals", "titles", "archive", "awards", "settings"), your own picture (ctx.asset("banner.jpg")), or false
   */
  banner?: string | false;
  /** edge to edge, no title and no padding */
  full?: boolean;
  /**
   * How the page stands in the menu inside Rocket League: its name and line in the list, and in which menu (group:
   * "play", "career", "team", "garage", "competitions", "wealth", "social", "stats", or a section's id). false: not
   * listed there. What the page shows there: ctx.ingame.page
   */
  ingame?: false | { group?: string; title?: Text; sub?: Text; icon?: string };
  /** draw the page; return a cleanup function (runs when it is drawn again or left) */
  render?: (el: HTMLElement, api: PageApi) => void | (() => void);
  /** a tab that drives something else (a screen of the game) instead of render */
  activate?: () => void;
  isActive?: () => boolean;
  /**
   * Tab ids this tab stands in for while it is visible (e.g. "hub.socials"): they leave the tab row, this one sits
   * where the first of them sat, shows their badge when it has none and is active while their game screen is on.
   * select() still reaches them.
   */
  replaces?: string | string[];
}

export interface HomeCardDef {
  id: string;
  title: Text;
  icon?: IconName | string;
  /** a short text instead of the icon */
  glyph?: string;
  order?: number;
  visible?: () => boolean;
  /** a line under the title in the popup; a function is asked each time */
  chip?: string | number | (() => string | number | null);
  badge?: number | "dot" | (() => number | "dot" | 0);
  /** the tip beside the icon */
  hint?: string | (() => string | null);
  /** draws the card's popup; o.close() closes it */
  render(el: HTMLElement, o: { close(): void }): void;
  /** a tile in Home's row instead of the small round button: a press calls open(); art is a picture URL */
  tile?: { open(): void; art?: string | null };
}

export interface OverlayButton {
  label: Text;
  value?: any;
  kind?: "" | "primary" | "gold";
  /** return false to keep the overlay open */
  onClick?: () => any;
}

export interface OverlayDef {
  kind?: "popup" | "wide" | "full";
  kicker?: Text;
  title?: Text;
  text?: Text;
  render?: (body: HTMLElement, o: OverlayHandle) => void;
  buttons?: OverlayButton[];
  /** false: no ✕, no click beside it, "back" does nothing */
  dismiss?: boolean;
  onClose?: (value: any) => void;
  className?: string;
}

export interface OverlayHandle {
  el: HTMLElement;
  box: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
  close(value?: any): void;
  update(): void;
}

export interface ChoiceDef {
  kicker?: Text;
  title: Text;
  text?: Text;
  options: { label: Text; hint?: Text; tag?: Text; value: any; kind?: "" | "primary" | "danger" }[];
  dismiss?: boolean;
}

export interface NotifyDef {
  kicker?: Text;
  title: Text;
  text?: Text;
  kind?: "" | "bad";
  icon?: Node;
  timeout?: number;
  action?: { label: Text; run: () => void };
}

export interface EmptyDef {
  icon?: IconName | string;
  title?: Text;
  text?: Text;
  actions?: Node[];
  size?: "" | "small" | "inline";
  className?: string;
}

export type IconName =
  | "home" | "trophy" | "users" | "medal" | "chart" | "gear" | "calendar" | "coin" | "user" | "car" | "play"
  | "forward" | "pause" | "bracket" | "chevron" | "back" | "check" | "star" | "news" | "inbox" | "menu" | "plug"
  | "pulse" | "exit" | "save" | "trash" | "target" | "chat" | "briefcase" | "dumbbell" | "info" | "globe";

/** Children of h(): nodes, texts (always inserted as text, never HTML), arrays, or nothing. */
export type Child = Node | string | number | null | undefined | false | Child[];

export declare function h(tag: string, props?: Record<string, any> | null, ...children: Child[]): HTMLElement;

export interface ViewDef {
  id: string;
  title: Text;
  badge?: number | "dot" | (() => number | "dot" | 0);
  visible?: () => boolean;
  render(body: HTMLElement, ctl: ViewsControl): void | (() => void);
}

export interface ViewsControl {
  readonly current: string;
  select(id: string): void;
  refresh(): void;
  /** return this from your page's render */
  dispose(): void;
}

export interface SubpageDef {
  title: Text | ((params: any) => Text);
  render(body: HTMLElement, params: any, nav: Subpages, api: PageApi): void | (() => void);
  /** buttons on the right of the sub-page's title */
  actions?: (params: any, nav: Subpages) => Node[];
}

export interface Subpages {
  readonly tab: string;
  readonly depth: number;
  current(): { page: string; params: any } | null;
  open(page: string, params?: any): void;
  back(): boolean;
  home(): void;
  /** use as the tab's render */
  render(el: HTMLElement, api: PageApi): () => void;
  dispose(): void;
}

/** ctx.ui.kit: the building blocks of every BoostHub page (see sdk/docs/ui-kit.md) */
export interface Kit {
  card(def?: { title?: Text; kicker?: Text; icon?: IconName | string | Node; chip?: Text; chipKind?: string; body?: Child; actions?: Node[]; className?: string; key?: string; onClick?: () => void }): HTMLElement;
  grid(children: Child, opts?: { min?: number; className?: string }): HTMLElement;
  row(def: { title: Text; text?: Text; icon?: IconName | string | Node; right?: Child; onClick?: () => void; key?: string; disabled?: boolean; className?: string }): HTMLElement;
  list(rows: Child, opts?: { title?: Text; className?: string }): HTMLElement;
  stat(def: { label: Text; value: any; sub?: Text; tone?: "" | "ok" | "bad" | "gold"; className?: string }): HTMLElement;
  stats(list: ({ label: Text; value: any; sub?: Text; tone?: "" | "ok" | "bad" | "gold" } | Node)[]): HTMLElement;
  chip(text: Text, kind?: "" | "ok" | "warn" | "bad" | "gold"): HTMLElement;
  button(label: Text | null, opts?: { kind?: "" | "primary" | "gold"; small?: boolean; icon?: IconName | string | Node; onClick?: () => any; key?: string; disabled?: boolean; title?: Text; className?: string }): HTMLButtonElement;
  title(text: Text): HTMLElement;
  progress(value: number, opts?: { className?: string }): HTMLElement;
  toggle(def: { value: boolean; onChange?: (on: boolean) => void; key?: string; label?: Text; disabled?: boolean }): HTMLButtonElement;
  select(def: { value: any; options: SettingOption[]; onChange?: (value: any) => void; key?: string; disabled?: boolean }): HTMLSelectElement;
  input(def?: { value?: any; placeholder?: Text; type?: string; maxLength?: number; onChange?: (v: string) => void; onInput?: (v: string) => void; key?: string; disabled?: boolean }): HTMLInputElement;
  slider(def: { value: number; min?: number; max?: number; step?: number; format?: (v: number) => string; onChange?: (v: number) => void; key?: string }): HTMLElement;
  field(def: { label: Text; text?: Text; control: Child; disabled?: boolean }): HTMLElement;
  kv(pairs: ([Text, any] | null | false)[]): HTMLElement;
  banner(text: Text, opts?: { actions?: Node[]; icon?: IconName | string | Node }): HTMLElement;
  empty(def: EmptyDef | Text): HTMLElement;
  pills(def: { items: { id: string; title: Text; badge?: any }[]; value?: string; onSelect?: (id: string) => void; key?: string; className?: string }): HTMLElement;
  views(el: HTMLElement, def: { id: string; views: ViewDef[]; value?: string; onChange?: (id: string) => void }): ViewsControl;
  subpages(def: { tab: string; home: (body: HTMLElement, nav: Subpages, api: PageApi) => void | (() => void); pages: Record<string, SubpageDef>; keep?: boolean }): Subpages;
  confirm(def: { kicker?: Text; title: Text; text?: Text; yes?: Text; no?: Text; danger?: boolean }): Promise<boolean>;
  badge(b: number | "dot" | 0 | null | undefined): HTMLElement | null;
}

export interface SideTabApi {
  id: string;
  h: typeof h;
  icon(name: string, size?: number): SVGElement;
  t(text: Text, vars?: Record<string, any>): string;
  /** draw this tab again (data changed) */
  refresh(): void;
  /** close the panel */
  close(): void;
  /** open the panel on another of its tabs */
  open(tabId: string): void;
  /** "back" in this tab first (a conversation back to its list): return true when you used it; set again on every draw */
  onBack(fn: (source: string) => boolean): void;
  /** select an element with the controller */
  focus(el: Element): void;
  toast(message: string, kind?: string): void;
}

export interface SideTabDef {
  id: string;
  icon?: IconName | string;
  /** one or two letters instead of an icon ("Y") */
  glyph?: string;
  title: Text;
  subtitle?: Text;
  order?: number;
  badge?: () => number | "dot" | 0;
  visible?: () => boolean;
  /** draw the tab into el; mark the element to select first with data-focus-default; return a cleanup if you need one */
  render(el: HTMLElement, api: SideTabApi): void | (() => void);
}

/** a block on a page somebody else draws */
export interface TabExtension {
  /** "<your-plugin-id>.<name>" */
  id: string;
  /** the page: "stats.me", "road-to-pro.page" ... */
  tab: string;
  where?: "top" | "bottom";
  order?: number;
  visible?: () => boolean;
  /** draw into el; return a cleanup if you need one */
  render(el: HTMLElement, api: Omit<PageApi, "head">): void | (() => void);
}

/* ------------------------------------------------------------------ the menu inside Rocket League (docs/ingame.md) */

/** a column of an in-game page */
export interface IngameColumn {
  title?: Text;
  nodes: Child | Child[];
}

/** what an in-game page shows now: left and right, or full */
export interface IngameView {
  title?: Text;
  sub?: Text;
  left?: IngameColumn | null;
  right?: IngameColumn | null;
  /** the left column takes the middle too */
  wide?: boolean;
  full?: Child | Child[];
  /** the bar at the bottom: what is set up, and the one button that matters */
  bar?: {
    say?: Child[];
    cta: { key: string; title: Text; sub?: Text; icon?: string; first?: boolean; off?: boolean; busy?: boolean; run(): void };
    more?: Child[];
  } | null;
}

/** a page while it is open */
export interface IngamePageHandle<V = any> {
  readonly v: V;
  part: string;
  /** the page inside the page, or null */
  sub: any;
  /** show a page inside the page: view() finds it in page.sub, Back leads out of it */
  open(sub: any): void;
  /** to another of its parts */
  go(part: string): void;
  /** run an action, say what went wrong (or ok), load again */
  do(fn: () => any, ok?: Text): Promise<void>;
  load(): Promise<void>;
  draw(): void;
}

export interface IngamePageDef<V = any> {
  title?: Text | ((v: V) => Text);
  sub?: Text | ((v: V, part: string) => Text);
  /** the car's place in the arena, when the page stands in no menu that has one */
  place?: string | ((v: V, part: string) => string);
  /** two columns: the car keeps to the gap between them */
  mid?: boolean | number;
  /** false: the page is not there now (a page of the menu you replaced comes back) */
  when?: () => boolean;
  /** its data; asked again every 6 s (every: ms) and after page.do */
  load?: () => V | Promise<V>;
  every?: number;
  /** what makes it draw again (default: all of v) */
  sig?: (v: V, part: string) => any;
  /** L1/R1 on the page */
  parts?: { id: string; title: Text; badge?: number }[] | ((v: V) => { id: string; title: Text; badge?: number }[]);
  view(v: V, part: string, page: IngamePageHandle<V>): IngameView | null;
  /** a button: "aux" (□ / X / Space), "aux2" (△ / Y / Tab), "left", "right" ...; true when you used it */
  action?: (action: string, page: IngamePageHandle<V>) => boolean;
  /** its keys at the bottom: [["aux", "Search"]] */
  hints?: (v: V, part: string) => [string, Text][];
  back?: (page: IngamePageHandle<V>) => boolean;
}

export interface IngameExtension {
  when?: () => boolean;
  /** sections of your own on the page (L1/R1); v is what the page loaded */
  parts?: IngamePart[] | ((v: any) => IngamePart[]);
  /** below what the page shows left and right */
  left?: Child | ((v: any, part: string, page: IngamePageHandle) => Child | Child[]);
  right?: Child | ((v: any, part: string, page: IngamePageHandle) => Child | Child[]);
  /** beside the page's own buttons */
  buttons?: Child | ((v: any, part: string, page: IngamePageHandle) => Child | Child[]);
  /** what makes the page draw again because of you */
  sig?: (v: any, part: string) => any;
}
export interface IngamePart {
  id: string;
  title: Text;
  badge?: number;
  sub?: Text;
  place?: string;
  view(v: any, page: IngamePageHandle): IngameView | null;
  action?: (action: string, page: IngamePageHandle) => boolean;
}

export interface IngameEntry {
  /** "<your-plugin-id>.<name>" */
  id: string;
  /** "root" (the main menu, default), "play", "system" (the game menu), or a menu of pages ("stats", "team" ...) */
  menu?: string;
  title: Text | (() => Text);
  sub?: Text | (() => Text);
  icon?: IconName | string;
  badge?: number | "dot" | (() => number | "dot" | 0);
  /** the menu's own entries stand at 10, 20, 30 ... (default 100: at the end) */
  order?: number;
  visible?: () => boolean;
  /** what a press does: run it, or open a page (a tab's id, or one of yours from over) */
  run?: () => void;
  page?: string;
}

/** a place for the car and the camera; what is left out is as on "page". See docs/ingame.md */
export interface IngamePlace {
  /** where the car stands: x -3400 to 3400, y -4400 to 4400 */
  at: [number, number];
  /** what the camera looks at behind it */
  to: [number, number];
  turn?: number; elevation?: number; fov?: number; zoom?: number; far?: number;
  carX?: number; carY?: number; front?: number;
  tint?: number; ink?: string; glow?: string;
  ms?: number; sway?: number; orbit?: number; ball?: 0 | 1; ballX?: number; ballB?: number;
}

/** the building blocks of the menu inside Rocket League */
export interface IngameUi {
  h: typeof h;
  L(de: string, en: string): LocalText;
  t(text: Text, vars?: Record<string, any>): string;
  icon(name: IconName | string, size?: number): SVGElement;
  readonly lite: boolean;
  /** name, club, date, money, next match; null without a career */
  facts(): any;
  /** the career as the game window has it, or null */
  career(): any;
  sec(title: Text): HTMLElement;
  panel(title: Text | null, ...nodes: Child[]): HTMLElement;
  inset(...nodes: Child[]): HTMLElement;
  line(text: Child | Text, cls?: "dim" | "g-up" | "g-down" | "g-warn"): HTMLElement;
  big(list: { label: Text; value: any; sub?: Text }[]): HTMLElement;
  kv(list: ([Text, any] | [Text, any, "good" | "bad" | ""] | null)[]): HTMLElement;
  meter(label: Text, share: number, value?: Text, warm?: boolean): HTMLElement;
  track(share: number, warm?: boolean): HTMLElement;
  stats(list: { icon?: string; art?: Child; label: Text; value: any }[]): HTMLElement;
  table(cols: { label: Text; w?: string; left?: boolean }[], rows: { cells: any[]; me?: boolean; key?: string; first?: boolean; run?(): void }[]): HTMLElement;
  row(o: { key?: string; art?: Child; title: Text; sub?: Text; side?: Child | Text; on?: boolean; off?: boolean; first?: boolean; i?: number; run?(): void }): HTMLElement;
  card(o: { key: string; art?: Child; title: Text; lines?: (Text | null)[]; side?: Child; on?: boolean; first?: boolean; i?: number; run(): void }): HTMLElement;
  tile(o: { key: string; art?: Child; title: Text; sub?: Text; on?: boolean; off?: boolean; first?: boolean; i?: number; run(): void }): HTMLElement;
  grid(columns: number, tiles: Child[]): HTMLElement;
  tag(text: Text): HTMLElement;
  crest(src: string, name: string): HTMLElement;
  photo(url: string): HTMLElement;
  empty(icon: string, title: Text, sub?: Text): HTMLElement;
  /** what is higher than its column scrolls; id keeps its place */
  scroll(id: string, ...nodes: Child[]): HTMLElement;
  /** a list, and beside it what is selected */
  listDetail<T>(o: { id: string; items: T[]; key(x: T): string; row(x: T, i: number): any; detail(x: T): Child | Child[]; head?(x: T): Text | null; card?: boolean; run?(x: T): void; onPick?(x: T): void }): { list: HTMLElement; detail: HTMLElement; at(): T };
  button(key: string, title: Text, run: () => void, icon?: string): HTMLElement;
  buttons(...list: Child[]): HTMLElement;
  /** values to change with left and right: return it from view(), and pass the buttons on with action: ui.formAction */
  form(id: string, values: any[]): IngameView;
  formAction(action: string, page: IngamePageHandle): boolean;
  /** ask for one text or number */
  ask(value: { type: "text" | "num"; label: Text; value: any; max?: number; min?: number; about?: Text; hold?: Text; set(v: any): void }): void;
  toast(message: string, kind?: "error" | "success"): void;
  choice(def: ChoiceDef): Promise<any>;
  [more: string]: any;
}

type Make<T> = T | ((ui: IngameUi) => T);

/** the menu inside Rocket League; in the hub's own window nothing given here ever runs */
export interface Ingame {
  /** is this window the menu inside Rocket League? */
  readonly active: boolean;
  /** the building blocks once the menu is up, else null */
  readonly ui: IngameUi | null;
  /** how one of your tabs looks there; with the id of a page of the menu: yours instead */
  page<V = any>(tabId: string, make: Make<IngamePageDef<V>>): Off;
  /** a page over whatever is there; show() opens it, Back returns */
  over<V = any>(id: string, make: Make<IngamePageDef<V>>): Off & { show(): boolean };
  /** sections, panels and buttons on a page that is there already */
  extend(pageId: string, make: Make<IngameExtension>): Off;
  /** draw on any screen ("home/root", "title", "win/fulltime", "tab/stats.me"; "*": all) after it was drawn */
  decorate(screen: string, make: Make<{ draw(el: HTMLElement, screen: string): Child | Child[] | void; sig?: (screen: string) => any }>): Off;
  addEntry(def: IngameEntry): Off;
  addPlace(name: string, place: IngamePlace): Off;
  /** CSS for the menu; prefix your classes */
  addStyle(css: string): Off;
  /** fn(ui) once the menu is up */
  ready(fn: (ui: IngameUi) => void): Off;
  open(tabId: string, part?: string): boolean;
  show(overId: string): boolean;
  /** to the main menu, or one of its lists */
  home(menu?: string): boolean;
  back(): boolean;
  /** the car to another place */
  shot(place: string): boolean;
  /** something an entry or a page shows has changed: look now */
  update(): void;
}

export interface WindowUi {
  addSection(def: SectionDef): Off;
  addTab(def: TabDef): Off;
  /** older name of addTab */
  addPage(def: TabDef): Off;
  /** a block of yours on a page of the core or of another plugin (not on full pages and screens of the game) */
  extendTab(def: TabExtension): Off;
  addHomeCard(def: HomeCardDef): Off;
  addHeaderItem(def: { id: string; order?: number; separator?: boolean; render(): Node | null }): Off;
  /** a badge on the avatar at the top right; the first one (by order) that gives something is drawn */
  addAvatarBadge(def: { id: string; order?: number; render(): { text: string; tone?: "live" | "info"; title?: string } | null }): Off;
  addMenuItem(def: { id: string; title: Text; icon?: string; order?: number; danger?: boolean; visible?: () => boolean; run(): void }): Off;
  /**
   * A tab of the side panel on the right (hold △ / Y, keyboard Tab; L1/R1 switch its tabs). Its icon, or a glyph of one
   * or two letters, sits in the panel's tab row with its badge; the badges of all tabs add up on the △ key in the header.
   */
  addSideTab(def: SideTabDef): Off;
  /** a row at the foot of the quick navigation (hold L2), e.g. a switch; api: { h, icon, t, refresh, close } */
  /** a small live sign on the Navigation chip (hold L2), e.g. music playing; null takes it away */
  setNavNote(note: { kind: string; title?: string } | null): void;
  addQuickFoot(def: { id: string; order?: number; render(el: HTMLElement, api: { h: any; icon: any; t: any; refresh(): void; close(): void }): void }): Off;
  /** open the side panel (on one of its tabs); false when there is none now */
  openSide(tabId?: string): boolean;
  /** close the side panel (before you open a window of the game from it) */
  closeSide(): void;
  /** draw the open side tab again: the selection stays where it was */
  refreshSide(): void;
  readonly sideOpen: boolean;
  /** the side tab on screen, or null when the panel is closed */
  readonly sideTab: string | null;
  setContextHints(source: string, list: { action: "aux" | "aux2"; label: Text; key?: string; run(): void }[]): void;
  /**
   * You are about to change the game's screen (e.g. load a save): clicks, Enter and the controller's press
   * buttons wait until the new screen shows, and a moment longer, so presses given meanwhile do not land on it.
   */
  holdInput(): void;
  /** "back" before the core's own back; return true when you used it */
  onBack(fn: (source: string) => boolean): Off;
  overlay(def: OverlayDef): OverlayHandle;
  choice(def: ChoiceDef): Promise<any>;
  notify(def: NotifyDef): { close(): void };
  toast(message: string, kind?: "error"): void;
  empty(def: EmptyDef | Text): HTMLElement;
  /** money in the game's style: "$15K", or { full: true } "$1,300" */
  money(n: number, opts?: { full?: boolean }): string;
  /** a count in the game's style: "1,437" */
  number(n: number): string;
  /** the URL of one of the core's own pictures (core/assets), e.g. "ranks/gold.png" */
  asset(file: string): string;
  /** one of the core's pictures as an <img>, or null */
  picture(file: string, opts?: { className?: string; alt?: string; stage?: boolean; stageClass?: string }): HTMLElement | null;
  /** the logo of a competition: a drawn one for the known circuits, else an emblem made from its name (never empty) */
  eventLogo(ev: string | { name?: any; tier?: string; mode?: number; season?: number }, opts?: { className?: string }): HTMLElement;
  /** the same as an address for an <img> or a background */
  eventLogoSrc(ev: string | { name?: any; tier?: string; mode?: number; season?: number }): string;
  /** chat emotes: a line as nodes (words that are an emote become its picture) */
  emotes: { line(text: string): (Node | string)[]; picture(name: string): HTMLElement | null; names(): string[]; has(name: string): boolean };
  /** how wide texts are in a font, in em, each asked of the canvas once; font: "800 100px Arial" */
  measure(font: string, max?: number): { em(text: string): number; clear(): void };
  /**
   * A long list that only holds the rows in sight. Give the row heights, make(i) builds a row, keep() names rows that
   * stay (the selected one); then bind it to the element that scrolls.
   */
  windowed(o: { heights: number[]; make(i: number): HTMLElement; keep?(): number[]; over?: number; high?: number; className?: string }): { el: HTMLElement; nodes: Map<number, HTMLElement>; sync(): void; top(i: number): number; bind(scroller: HTMLElement): any };
  /** CSS for the menu (it lives in a shadow root) and the overlays; returns a remover */
  addStyle(css: string): Off;
  select(tabId: string): void;
  selectSection(sectionId: string): void;
  open(tabId?: string): void;
  close(): void;
  toggle(tabId?: string): void;
  update(): void;
  refresh(): void;
  activeTab(): TabDef | null;
  homeCards(): HomeCardDef[];
  readonly isOpen: boolean;
  readonly page: string | null;
  readonly overlayOpen: boolean;
  kit: Kit;
}

export interface WindowGame {
  has(name: string): boolean;
  get(name: string): any;
  set(name: string, value: any): void;
  /** the snapshot the game window works with */
  snapshot(): any;
  render(): void;
  refresh(): Promise<void>;
  sendKey(key: string): void;
  names(): string[];
}

export interface WindowHooks {
  /** ids "hub:<function>": the game window's own functions */
  around(id: string, fn: (next: (...args: any[]) => any, ...args: any[]) => any, opts?: { priority?: number }): Off;
  before(id: string, fn: (...args: any[]) => any, opts?: { priority?: number }): Off;
  after(id: string, fn: (result: any, args: any[]) => any, opts?: { priority?: number }): Off;
}

export interface WindowFocus {
  /** give your own dialog the controller focus until you call the returned function */
  pushModal(el: Element): Off;
  /** fn(el) runs when keys or a pad select something */
  onMark(fn: (el: Element) => void): Off;
  /**
   * Where a screen starts for the controller: when it opens and nothing on it is selected, the first thing
   * matching the selector is picked (newer rules first). On your own pages data-focus-default does the same.
   */
  preferStart(selector: string): Off;
}

/** What a plugin's window file (ui.js) gets: module.exports = function activate(ctx) { ... } */
export interface WindowContext {
  id: string;
  info: { name: string; version: string; careers: string[]; base?: string };
  log: Logger;
  t(text: Text, vars?: Record<string, any>): string;
  dom: { h: typeof h; append(el: Element, children: Child[]): Element; clear(el: Element): Element; keepFocus(el: Element, draw: () => void): void };
  icon(name: IconName | string, size?: number): SVGElement;
  game: WindowGame;
  input: any;
  focus: WindowFocus;
  events: { on(name: string, fn: (data: any) => void): Off; emit(name: string, data?: any): void };
  /** events your main part sends with ctx.ui.push(name, data) */
  on(name: string, fn: (data: any) => void): Off;
  /** call an action of your main part */
  invoke<T = any>(action: string, payload?: any): Promise<T>;
  /** the URL of a file in your plugin folder, e.g. ctx.asset("img/logo.png") */
  asset(file: string): string;
  /** your part of the snapshot (what your main part gives with ctx.ui.snapshot), or null */
  snapshot<T = any>(): T | null;
  hooks: WindowHooks;
  /** the menu inside Rocket League: docs/ingame.md */
  ingame: Ingame;
  /** the other plugins' window parts */
  plugins: PluginLinks;
  settings: { get(key: string): any; set(key: string, value: any): Promise<any> };
  ui: WindowUi;
  i18n: {
    /** your own keys: add({ de: { "my-plugin.x": "..." }, en: { ... } }) */
    add(dicts: Record<string, Record<string, string>>): void;
    language(): string;
    onChange(fn: (code: string) => void): Off;
  };
}
