"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { Shell } = require("../core/renderer/shell");

// the navigation alone, on a stand-in for the window (select and selectSection need no DOM for game screens)
function fakeShell(tabs) {
  const s = Object.create(Shell.prototype);
  s.tabs = new Map(tabs.map((t) => [t.id, t]));
  s.lastTabOf = new Map();
  s.navSeq = 0;
  s.log = { warn() {}, error() {} };
  s.opened = [];
  s.closeMenu = () => {};
  s.closePage = () => {};
  s.showPage = () => {};
  s.update = () => {};
  s.tabsOf = (section) => [...s.tabs.values()].filter((t) => t.section === section).sort((a, b) => a.order - b.order);
  return s;
}

test("navigation: Team → Training is not what Team opens next time; every select counts", () => {
  const opened = [];
  const tab = (id, order, extra) => ({ id, section: "team", order, activate: () => opened.push(id), ...extra });
  const s = fakeShell([tab("hub.squad", 11), tab("career-ui.training", 12, { remember: false }), tab("player-staff.staff", 30, { render: () => {} }), { id: "hub.home", section: "home", order: 0, activate: () => opened.push("hub.home") }]);
  s.selectSection("team");
  assert.deepEqual(opened, ["hub.squad"]);
  s.select("career-ui.training");
  s.select("hub.home"); // E / Q away
  s.selectSection("team"); // and back over Team
  assert.equal(opened.at(-1), "hub.squad", "the squad, not the training again (Discord report: no way back to the team)");
  // a remembered tab still counts as before
  s.select("player-staff.staff");
  s.select("hub.home");
  s.selectSection("team");
  assert.equal(s.lastTabOf.get("team"), "player-staff.staff");
  assert.equal(s.navSeq, 7);
});

test("navigation: a select says which page it came from (the training goes back there)", () => {
  const tab = (id, section) => ({ id, section, order: 0, activate: () => {} });
  const s = fakeShell([tab("wellbeing.main", "career"), tab("career-ui.training", "team"), tab("home.dashboard", "home")]);
  let now = "wellbeing.main";
  s.activeTab = () => s.tabs.get(now) || null;
  s.select("career-ui.training");
  assert.equal(s.cameFrom, "wellbeing.main");
  now = "career-ui.training";
  s.select("career-ui.training");
  assert.equal(s.cameFrom, "wellbeing.main", "the same page once more is no new place");
  now = "nothing";
  s.select("home.dashboard");
  assert.equal(s.cameFrom, "wellbeing.main", "no page known: the last one stays");
});

test("navigation: out of the training over its tabs and sections; the window closes before the next page opens", () => {
  const log = [];
  const tab = (id, section, order, extra) => ({ id, section, order, activate: () => log.push(id), ...extra });
  const s = fakeShell([tab("hub.squad", "team", 11), tab("career-ui.training", "team", 12, { remember: false }), tab("staff", "team", 30), tab("browser", "team", 40, { action: true }), tab("home", "home", 0)]);
  s.visibleSections = () => [{ id: "home" }, { id: "team" }];
  let open = true;
  s.activeTab = () => (open ? s.tabs.get("career-ui.training") : null);
  s.onLeaveOverlay = () => ((open = false), (s.overlay = false), log.push("closed"));
  const inTraining = () => ((open = s.overlay = s.overlayChrome = true), log.splice(0));
  inTraining();
  s.pick("staff");
  assert.deepEqual(log, ["closed", "staff"]);
  inTraining();
  s.pick("career-ui.training");
  assert.deepEqual(log, [], "the tab one is on does nothing");
  inTraining();
  s.pick("browser");
  assert.deepEqual(log, ["browser"], "what only opens on top leaves the window alone");
  inTraining();
  s.cycleTab(1);
  assert.deepEqual(log, ["closed", "staff"]);
  inTraining();
  s.cycleSection(-1);
  assert.deepEqual(log, ["closed", "home"]);
});

test("navigation: the training lies over the home screen, and is the tab one is on", () => {
  let training = false;
  const s = fakeShell([{ id: "home.dashboard", section: "home", order: 0, render() {} }, { id: "hub.home", section: "home", order: 1, isActive: () => true }, { id: "career-ui.training", section: "team", order: 12, window: true, isActive: () => training }]);
  s.visibleSections = () => [{ id: "home" }, { id: "team" }];
  assert.equal(s.activeTab().id, "hub.home");
  training = s.overlay = s.overlayChrome = true;
  assert.equal(s.activeTab().id, "career-ui.training");
  s.page = "home.dashboard";
  assert.equal(s.activeTab().id, "career-ui.training", "over a page of ours too");
  s.overlay = s.overlayChrome = training = false;
  assert.equal(s.activeTab().id, "home.dashboard");
});

test("side panel: a step out leads from a conversation to its list, then closes the panel", () => {
  const s = fakeShell([]);
  const calls = [];
  s.side = { classList: { contains: () => false } }; // open
  s.closeMenu = () => (calls.push("close"), true);
  s.sideBack = (source) => {
    calls.push("list/" + source);
    s.sideBack = null; // the list is drawn: nothing to go back to
    return true;
  };
  s.leaveSide("mouse");
  assert.deepEqual(calls, ["list/mouse"], "the conversation's own back first, the panel stays open");
  s.leaveSide("mouse");
  assert.deepEqual(calls, ["list/mouse", "close"]);
});
