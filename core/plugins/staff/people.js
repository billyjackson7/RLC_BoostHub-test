// @ts-check
"use strict";

const R = require("./roles");

/**
 * The people behind the staff roles: experience, contracts and the candidates one can choose from. Pure.
 *
 * Experience (0 to 5) is the one value of a person: each point makes what he does 4 % stronger, and his next contract 4 %
 * dearer. It comes by itself with the work (every series of the club, a finished scouting report), so nobody has to hand
 * out points. Whoever is hired without a word about it starts at 0, which is exactly the tier's effect as it always was.
 *
 * Contracts count seasons, like the players': `ends` is the last season they are for. A member without one (from before
 * there were contracts, or the game's own first scout) stays for as long as the club wants him, at his wage.
 *
 * The idea of values, experience and staff contracts and the bars of 100, 150 and 200 come from the add-on "Staff Rework"
 * for the Addon Manager (issue 149, THIRD_PARTY_NOTICES.md). There a point is 3 %, which nobody sees at the first tier.
 */

const MAX = 5;
const PER_POINT = 0.04;
/** experience a point costs, by tier */
const BAR = [100, 150, 200];
const XP = { series: 5, report: 15 };
const SEASONS = { min: 1, max: 5, default: 2 };
/** letting somebody go before his contract ends: weeks of wage for every season left, at most */
const SEVERANCE = { perSeason: 4, max: 12 };
/** candidates per role and tier, new ones every month */
const CANDIDATES = 3;

/** XP bar sizes by tier key (bad/mid/best) */
const XP_BAR_SIZES = { bad: 100, mid: 150, best: 200 };
/** attribute caps by tier key */
const XP_TIER_CAPS = { bad: 8, mid: 14, best: 20 };
/** roles exempt from XP training (no attributes to train) */
const XP_EXEMPT_ROLES = ["data_analyst", "social_media"];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** his experience, 0 for everybody who has none written down @param {any} m */
const expOf = (m) => clamp(Math.floor(Number(m && m.exp) || 0), 0, MAX);
/** how much stronger (and dearer) that makes him @param {number} exp */
const factor = (exp) => 1 + PER_POINT * clamp(Number(exp) || 0, 0, MAX);
const barOf = (tier) => BAR[clamp(tier, 1, 3) - 1];
const seasonsOf = (n) => (n == null || !Number.isFinite(Number(n)) ? SEASONS.default : clamp(Math.round(Number(n)), SEASONS.min, SEASONS.max));

/**
 * Work done. Changes the member; true when he gained a point.
 * @param {any} m @param {number} tier @param {number} xp
 */
function work(m, tier, xp) {
  if (expOf(m) >= MAX) return false;
  m.xp = (Number(m.xp) || 0) + xp;
  if (m.xp < barOf(tier)) return false;
  m.xp -= barOf(tier);
  m.exp = expOf(m) + 1;
  if (m.exp >= MAX) m.xp = 0;
  return true;
}

/** seasons left on his contract with this one, null without a contract @param {any} m @param {number} season */
const left = (m, season) => (m && Number.isFinite(m.ends) ? Math.max(0, m.ends - season + 1) : null);

/** what letting him go costs in weeks of his wage @param {any} m @param {number} season */
function severanceWeeks(m, season) {
  const n = left(m, season);
  // (the season that is on is paid by the week anyway; what counts is the time after it)
  return n == null ? 0 : Math.min(SEVERANCE.max, Math.max(0, n - 1) * SEVERANCE.perSeason);
}

/**
 * The people one can hire for a role and tier this month.
 * @param {() => number} rand the same for the same month
 * @param {{ name: () => string }} o
 * @returns {{ name: string, exp: number, ask: number }[]} ask: what he wants, as a factor of the tier's wage
 */
function candidates(rand, o) {
  const out = [];
  for (let i = 0; i < CANDIDATES; i++) {
    const r = rand();
    const exp = r < 0.35 ? 0 : r < 0.65 ? 1 : r < 0.87 ? 2 : 3;
    const mood = 0.95 + rand() * 0.1;
    out.push({ name: o.name(), exp, ask: Math.round(factor(exp) * mood * 1000) / 1000 });
  }
  return out;
}

/** tier key from a member's tier string (bad/mid/best) */
function staffXpTier(member) {
  const t = member && member.tier;
  if (t === "bad") return "bad";
  if (t === "mid") return "mid";
  if (t === "best") return "best";
  const n = Number(t);
  return n >= 3 ? "best" : n >= 2 ? "mid" : "bad";
}

/** bar size for a member's tier */
function xpBarOf(member) {
  return XP_BAR_SIZES[staffXpTier(member)] || 100;
}

/** attribute cap for a tier key */
function xpCapOf(tierKey) {
  return XP_TIER_CAPS[tierKey] || 8;
}

/** initialize a member's attributes to their tier anchor (neutral values) */
function ensureMemberAttributes(member) {
  if (!member) return;
  const roleAttrs = R.ROLE_ATTRIBUTES[member.role] || [];
  if (!member.attributes || typeof member.attributes !== "object") {
    const attributes = {};
    for (const attribute of roleAttrs) {
      attributes[attribute] = R.attributeAnchorFor(member.tier);
    }
    member.attributes = attributes;
  }
  if (!Number.isFinite(Number(member.personalFactor))) member.personalFactor = 1;
}

/** initialize a member's XP progress to zero */
function ensureMemberXp(member) {
  if (!member) return;
  if (!Number.isFinite(Number(member.xp)) || Number(member.xp) < 0) member.xp = 0;
  const bar = xpBarOf(member);
  member.xp = Math.min(Number(member.xp), bar);
  member.xpPoints = Number(member.xp) >= bar ? 1 : 0;
}

/** true when every role attribute already sits at the tier cap: XP accrual pauses until trained up */
function staffAttributesMaxed(member) {
  if (!member) return false;
  const roleAttrs = R.ROLE_ATTRIBUTES[member.role] || [];
  if (!roleAttrs.length) return false;
  const tierKey = staffXpTier(member);
  const cap = xpCapOf(tierKey);
  const attrs = member.attributes && typeof member.attributes === "object" ? member.attributes : {};
  return roleAttrs.every((key) => Number(attrs[key]) >= cap);
}

/** grant XP to a member. Returns true when a training point becomes ready (bar filled). */
function grantStaffXp(member, amount) {
  if (!member || !(Number(amount) > 0)) return false;
  if (XP_EXEMPT_ROLES.includes(member.role)) return false;
  ensureMemberAttributes(member);
  ensureMemberXp(member);
  const tierKey = staffXpTier(member);
  const bar = xpBarOf(member);
  if (staffAttributesMaxed(member)) {
    member.xp = bar;
    member.xpPoints = 1;
    return false;
  }
  const xp = Number(member.xp) + Number(amount);
  member.xp = Math.min(xp, bar);
  const justFilled = Number(member.xp) >= bar && Number(member.xpPoints) !== 1;
  member.xpPoints = Number(member.xp) >= bar ? 1 : 0;
  return justFilled;
}

/** which of a member's attributes can still be trained at their tier cap */
function trainableAttributeKeys(member) {
  if (!member) return [];
  const tierKey = staffXpTier(member);
  const cap = xpCapOf(tierKey);
  const attrs = member.attributes && typeof member.attributes === "object" ? member.attributes : {};
  return (R.ROLE_ATTRIBUTES[member.role] || []).filter((key) => Number(attrs[key]) < cap);
}

/** display label for a role attribute key ("eye_for_talent" -> "Eye for Talent") */
function attributeTitle(key) {
  return String(key == null ? "" : key).split("_").map((word, index) => {
    if (!word) return word;
    if (index > 0) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}

module.exports = { MAX, PER_POINT, BAR, XP, SEASONS, SEVERANCE, CANDIDATES, XP_BAR_SIZES, XP_TIER_CAPS, XP_EXEMPT_ROLES, expOf, factor, barOf, seasonsOf, work, left, severanceWeeks, candidates, staffXpTier, xpBarOf, xpCapOf, ensureMemberAttributes, ensureMemberXp, grantStaffXp, staffAttributesMaxed, trainableAttributeKeys, attributeTitle };
