"use strict";

/**
 * Staff people management: XP system, contracts, and candidates.
 * Based on the Staff Rework addon (v4.0.1) by Billy.
 * 
 * XP bars fill from work events. A full bar = 1 training point.
 * Training points can be spent to increase attributes (capped by tier).
 * Contracts run 1-5 seasons with auto-renew option.
 */

const R = require("./roles");

const L = (de, en) => ({ de, en });

// ------------------------------------------------------------------ XP System
const XP_BAR_SIZES = { bad: 100, mid: 150, best: 200 };
const XP_TIER_CAPS = { bad: 8, mid: 14, best: 20 };

// XP sources
const XP_FIXTURE = 5;           // Per club fixture
const XP_SCOUT_REPORT = 15;     // Per scouting report
const XP_ACADEMY_GROWTH_WEEK = 5; // Per academy growth week (Youth Dev Coach)
const XP_LOAN_DEVELOPMENT = 5;  // Per successful loan roll (Loan Manager)

// Roles exempt from XP system (no attributes to train)
const XP_EXEMPT_ROLES = ["data_analyst"];

// Training costs (flat, charged from club budget)
const UPGRADE_TRAINING_COSTS = { mid: 25000, best: 100000 };

// ------------------------------------------------------------------ Contract System
const MIN_CONTRACT_SEASONS = 1;
const MAX_CONTRACT_SEASONS = 5;
const DEFAULT_CONTRACT_SEASONS = 2;

// Renewal window: opens in the final ~11 months of a contract
const CONTRACT_RENEWAL_WINDOW_DAYS = 335;
const CONTRACT_WARN_1W_DAYS = 7;

// Severance pay cap
const SEVERANCE_CAP_WEEKS = 52;

// ------------------------------------------------------------------ Helper Functions

/**
 * Clamp a value between min and max.
 */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Get the XP bar size for a tier.
 */
function xpBarOf(tier) {
  return XP_BAR_SIZES[tier] || 100;
}

/**
 * Get the XP cap for a tier.
 */
function xpCapOf(tier) {
  return XP_TIER_CAPS[tier] || 8;
}

/**
 * Check if a role is exempt from XP system.
 */
function isXpExempt(role) {
  return XP_EXEMPT_ROLES.includes(role);
}

/**
 * Check if a member's attributes are all maxed out.
 */
function staffAttributesMaxed(member) {
  if (!member || !member.attributes) return false;
  const roleAttrs = R.ROLES[member.role]?.attributes || [];
  if (roleAttrs.length === 0) return true; // No attributes to train
  
  const cap = xpCapOf(member.tier);
  for (const attr of roleAttrs) {
    if ((member.attributes[attr] || 0) < cap) return false;
  }
  return true;
}

/**
 * Get trainable attribute keys for a member.
 */
function trainableAttributeKeys(member) {
  if (!member || !member.attributes) return [];
  const roleAttrs = R.ROLES[member.role]?.attributes || [];
  const cap = xpCapOf(member.tier);
  
  return roleAttrs.filter(attr => (member.attributes[attr] || 0) < cap);
}

/**
 * Get the attribute title for display.
 */
function attributeTitle(key) {
  const titles = {
    efficiency: L("Effizienz", "Efficiency"),
    eye_for_talent: L("Talentauge", "Eye for Talent"),
    composure: L("Fassung", "Composure"),
    marketing: L("Marketing", "Marketing"),
    training: L("Training", "Training"),
    cost_control: L("Kostenkontrolle", "Cost Control"),
    treatment: L("Behandlung", "Treatment"),
    teaching: L("Unterrichten", "Teaching"),
    tactics: L("Taktik", "Tactics"),
    mentoring: L("Mentoring", "Mentoring"),
    negotiation: L("Verhandlung", "Negotiation")
  };
  return titles[key] || { de: key, en: key };
}

/**
 * Ensure a member has the required XP fields.
 */
function ensureMemberXp(member) {
  if (!member) return;
  if (!Number.isFinite(Number(member.xp))) member.xp = 0;
  if (!Number.isFinite(Number(member.xpPoints))) member.xpPoints = 0;
}

/**
 * Ensure a member has attributes initialized.
 */
function ensureMemberAttributes(member) {
  if (!member) return;
  const roleAttrs = R.ROLES[member.role]?.attributes || [];
  
  if (!member.attributes || typeof member.attributes !== "object") {
    const attributes = {};
    for (const attr of roleAttrs) {
      attributes[attr] = R.attributeAnchorFor(member.tier);
    }
    member.attributes = attributes;
  }
}

/**
 * Grant XP to a member.
 * Returns true if XP was granted, false if exempt or already maxed.
 */
function grantStaffXp(member, amount) {
  if (!member || !(Number(amount) > 0)) return false;
  if (isXpExempt(member.role)) return false;
  
  ensureMemberAttributes(member);
  ensureMemberXp(member);
  
  // If attributes are maxed, bar stays full but no points are granted
  if (staffAttributesMaxed(member)) {
    member.xp = xpBarOf(member.tier);
    return false;
  }
  
  const bar = xpBarOf(member.tier);
  member.xp = Math.min(bar, (member.xp || 0) + amount);
  
  // If bar is full, grant a training point
  if (member.xp >= bar) {
    member.xp = bar; // Hold at full
    member.xpPoints = (member.xpPoints || 0) + 1;
    return true;
  }
  
  return false;
}

/**
 * Spend a training point to increase an attribute.
 * Returns true if successful, false if no points or attribute at cap.
 */
function trainAttribute(member, attributeKey) {
  if (!member || !attributeKey) return false;
  if ((member.xpPoints || 0) < 1) return false;
  
  ensureMemberAttributes(member);
  
  const roleAttrs = R.ROLES[member.role]?.attributes || [];
  if (!roleAttrs.includes(attributeKey)) return false;
  
  const cap = xpCapOf(member.tier);
  const current = member.attributes[attributeKey] || 0;
  if (current >= cap) return false;
  
  // Spend the point
  member.xpPoints = (member.xpPoints || 0) - 1;
  member.attributes[attributeKey] = current + 1;
  
  return true;
}

/**
 * Get the tier for XP purposes (based on member's tier).
 */
function staffXpTier(member) {
  return member?.tier || "bad";
}

/**
 * Parse contract seasons from a value.
 */
function parseContractSeasons(value, fallback) {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) {
    return fallback;
  }
  const seasons = Number(value);
  return Number.isInteger(seasons) && seasons >= MIN_CONTRACT_SEASONS && seasons <= MAX_CONTRACT_SEASONS
    ? seasons
    : null;
}

/**
 * Add years to a date string.
 */
function addYearsToDate(dateStr, years) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return null;
  const date = new Date(String(dateStr) + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return null;
  
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  date.setUTCMonth(month);
  
  const daysInMonth = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, daysInMonth));
  
  return date.toISOString().slice(0, 10);
}

/**
 * Calculate severance pay for a member.
 */
function severanceWeeks(member) {
  if (!member || !Number.isFinite(Number(member.wage))) return 0;
  const weeks = Math.min(SEVERANCE_CAP_WEEKS, Number(member.contractSeasons) * 52);
  return Math.round(Number(member.wage) * weeks);
}

// ------------------------------------------------------------------ Exports
module.exports = {
  // Constants
  XP_BAR_SIZES,
  XP_TIER_CAPS,
  XP_FIXTURE,
  XP_SCOUT_REPORT,
  XP_ACADEMY_GROWTH_WEEK,
  XP_LOAN_DEVELOPMENT,
  XP_EXEMPT_ROLES,
  UPGRADE_TRAINING_COSTS,
  MIN_CONTRACT_SEASONS,
  MAX_CONTRACT_SEASONS,
  DEFAULT_CONTRACT_SEASONS,
  CONTRACT_RENEWAL_WINDOW_DAYS,
  CONTRACT_WARN_1W_DAYS,
  SEVERANCE_CAP_WEEKS,
  
  // Functions
  clamp,
  xpBarOf,
  xpCapOf,
  isXpExempt,
  staffAttributesMaxed,
  trainableAttributeKeys,
  attributeTitle,
  ensureMemberXp,
  ensureMemberAttributes,
  grantStaffXp,
  trainAttribute,
  staffXpTier,
  parseContractSeasons,
  addYearsToDate,
  severanceWeeks
};