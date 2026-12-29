"use strict";

/**
 * Redeeming a code for a special decal, and the word that brings the decals back on another PC: one window for both
 * garages (the hub's window and the menu inside Rocket League), opened from the list of decals. The rest is gifts.js.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** what went wrong, by gifts.js' word for it */
const WHY = {
  empty: L("Gib zuerst einen Code ein.", "Enter a code first."),
  none: L("Das ist kein Code für einen Aufkleber. Er beginnt mit BHD.", "That is not a decal code. It starts with BHD."),
  typo: L("Da ist ein Tippfehler drin. Schau nochmals genau hin.", "There is a typo in it. Have another close look."),
  wrong: L("Diesen Code gibt es nicht.", "This code does not exist."),
  used: L("Dieser Code wurde schon eingelöst.", "This code has been used already."),
  off: L("Dieser Code gilt nicht mehr.", "This code is no longer valid."),
  full: L("Dieser Code ist aufgebraucht: alle Plätze sind vergeben.", "This code is used up: every place is taken."),
  ended: L("Dieser Code ist abgelaufen.", "This code has expired."),
  slow: L("Zu viele falsche Versuche. Warte {n} Minuten.", "Too many wrong tries. Wait {n} minutes."),
  old: L("Dafür brauchst du eine neuere Version von BoostHub.", "You need a newer version of BoostHub for this."),
  net: L("Keine Verbindung zum Internet. Dein Code bleibt gültig.", "No internet connection. Your code stays valid."),
  asleep: L("Der Server für die Codes schläft gerade. Dein Code bleibt gültig: Versuch es später nochmals.", "The server for the codes is asleep right now. Your code stays valid: try again later."),
  nothing: L("Zu diesem Wort gehört kein Aufkleber. Schau nochmals genau hin.", "No decal belongs to this word. Have another close look."),
};

/** the line under the field after a try: ["ok" | "bad", text, values] @param {any} r */
function lineOf(r) {
  if (!r.ok) return ["bad", WHY[/** @type {keyof typeof WHY} */ (r.why)] || WHY.asleep, { n: Math.max(1, Math.ceil((r.wait || 0) / 60)) }];
  if (r.missing) return ["bad", L("Eingelöst, aber der Aufkleber kam nicht ganz an. Er gehört dir: Hol ihn gleich nochmals.", "Redeemed, but the decal did not come through. It is yours: fetch it again."), {}];
  if (r.kind !== "code") return ["ok", L("Deine besonderen Aufkleber sind da.", "Your special decals are here."), {}];
  const drop = (r.drops || [])[0];
  if (drop && r.spare) return ["ok", L("Diesen Drop hattest du schon. Der Code ist noch gut: Schenk ihn jemandem.", "You had this drop already. The code is still good: give it to somebody."), {}];
  if (drop) return ["ok", L("Eingelöst. Dein Drop ist da!", "Redeemed. Your drop is here!"), {}];
  const name = { name: (r.decals[0] || {}).name || "" };
  if (r.spare) return ["ok", L("{name} hast du schon. Der Code ist noch gut: Schenk ihn jemandem.", "You have {name} already. The code is still good: give it to somebody."), name];
  return ["ok", r.fresh ? L("Eingelöst. {name} gehört jetzt dir, in allen deinen Karrieren.", "Redeemed. {name} is yours now, in all of your careers.") : L("{name} gehört dir schon.", "{name} is yours already."), name];
}

module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const t = ctx.t;
  const OWN = ctx.ownDecals;
  const ownDrops = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).ownDrops) || null;
  const NOTHING = { has: 0, missing: 0, away: 0 };
  const ask = (/** @type {string} */ what, /** @type {any} */ p) => ctx.invoke(what, p).catch(() => null);

  /** the window; resolves with the decal to put on, or null */
  async function redeem() {
    let state = (await ask("gifts")) || NOTHING;
    return new Promise((resolve) => {
      /** @type {any} */ let last = null;
      /** @type {any} */ let decal = null;
      /** @type {any} a drop of ours (plugin free-decals) */ let drop = null;
      let busy = false;
      let open = true;
      const say = h("p", { class: "gf-say", role: "status" });
      const pic = h("div", { class: "gf-pic" });
      const act = h("div", { class: "gf-act" });
      const field = h("input", { class: "rlc-input ig-in gf-in", type: "text", placeholder: "BHD-XXXX-XXXX-XXXX-XXXX-XXXX", maxlength: 80, autocomplete: "off", spellcheck: "false", "data-focus-key": "gift/code", "data-focus-default": "1" });
      const button = (key, label, kind, run) => h("button", { class: ["rlc-btn", kind], "data-focus-key": "gift/" + key, disabled: busy ? true : null, onclick: run }, t(label));

      function draw() {
        const [cls, text, vars] = busy
          ? ["", L("Einen Moment …", "One moment …"), {}]
          : last
            ? lineOf(last)
            : state.away
              ? ["bad", L("Hier liegen Aufkleber, die auf einem anderen PC eingelöst wurden. Mit deinem Wiederherstellungswort bekommst du sie zurück.", "There are decals here that were redeemed on another PC. Your recovery word brings them back."), {}]
              : state.missing
                ? ["bad", L("Ein Aufkleber von dir fehlt noch: Hol ihn jetzt.", "One of your decals is still missing: fetch it now."), {}]
                : ["", L("Auch ein Wiederherstellungswort (BHR) geht hier.", "A recovery word (BHR) works here too."), {}];
        say.className = `gf-say ${cls}`;
        say.textContent = t(text, vars);
        const box = drop && ownDrops() && ownDrops().crate(drop.kind);
        pic.replaceChildren(...(decal ? [OWN.pic(decal, "gf-big"), h("b", null, decal.name)] : box ? [h("div", { class: "gf-crate" }, box)] : []));
        pic.hidden = !decal && !box;
        field.hidden = !!decal || !!drop;
        act.replaceChildren(
          ...[
            drop ? button("open", L("Jetzt öffnen", "Open it now"), "primary", () => (win.close(null), ownDrops() && ownDrops().openById(drop.id))) : decal ? button("wear", L("Aufs Auto", "Put it on the car"), "primary", () => win.close(decal)) : button("go", L("Einlösen", "Redeem"), "primary", go),
            decal || drop ? null : button("paste", L("Einfügen", "Paste"), "ghost", paste),
            state.missing ? button("again", L("Nochmals holen", "Fetch it again"), "ghost", () => run("giftAgain")) : null,
            state.has ? button("word", L("Wiederherstellungswort", "Recovery word"), "ghost", word) : null,
            button("close", L("Schliessen", "Close"), "ghost", () => win.close(null)),
          ].filter(Boolean)
        );
      }
      async function run(what, p) {
        if (busy) return;
        busy = true;
        last = null;
        draw();
        last = (await ask(what, p)) || { ok: false, why: "asleep" };
        busy = false;
        state = last.state || state;
        if (last.ok) await OWN.load();
        decal = last.ok && last.decals.length === 1 ? last.decals[0] : null;
        drop = last.ok && !last.spare && last.fresh && (last.drops || []).length === 1 ? last.drops[0] : null;
        if (last.ok) field.value = "";
        // closed meanwhile: what came of it is said all the same
        if (!open) return ctx.ui.toast(t(lineOf(last)[1], lineOf(last)[2]), last.ok ? "success" : "error");
        draw();
      }
      const go = () => run("giftRedeem", { text: field.value });
      async function paste() {
        const r = await ask("giftClip", {});
        if (!r || !r.ok) return ctx.ui.toast(t(L("In der Zwischenablage ist kein Code.", "There is no code in the clipboard.")), "error");
        field.value = r.text.toUpperCase();
        last = null;
        draw();
      }
      field.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.stopPropagation();
        void go();
      });
      const win = ctx.ui.overlay({
        kind: "popup",
        className: "gf-win",
        title: L("Code einlösen", "Redeem a code"),
        text: L("Ein Code schenkt dir einen besonderen Aufkleber oder einen Drop von uns.", "A code gives you a special decal or a drop of ours."),
        render: (el) => el.append(field, pic, say, act),
        onClose: (v) => ((open = false), resolve(v && v.id ? v : null)),
      });
      draw();
    });
  }

  /** the word to write down: covered until it is asked for, somebody may be streaming */
  async function word() {
    const words = (await ask("giftWords")) || [];
    if (!words.length) return;
    let shown = false;
    const box = h("div", { class: "gf-word" });
    const act = h("div", { class: "gf-act" });
    const about = L("Damit bekommst du deine besonderen Aufkleber auf einem anderen PC zurück: Gib es dort bei \"Code einlösen\" ein. Zeig es niemandem, es gilt für alle deine Aufkleber.", "It brings your special decals back on another PC: enter it there under \"Redeem a code\". Show it to nobody, it is good for all of your decals.");
    const button = (key, label, kind, run) => h("button", { class: ["rlc-btn", kind], "data-focus-key": "gift/" + key, onclick: run }, t(label));
    const draw = () => {
      box.replaceChildren(...words.map((w) => h("b", null, shown ? w : w.replace(/[^-]/g, "•"))));
      act.replaceChildren(
        button("file", L("Als Datei speichern", "Save as a file"), "primary", async () => {
          const r = await ask("giftWordFile", { text: about });
          ctx.ui.toast(r && r.ok ? t(L("Gespeichert in deinen Downloads: {file}", "Saved in your downloads: {file}"), { file: r.file }) : t(L("Das hat nicht geklappt.", "That did not work.")), r && r.ok ? "success" : "error");
        }),
        button("copy", L("Kopieren", "Copy"), "ghost", async () => {
          const r = await ask("giftClip", { word: true });
          if (r && r.ok) ctx.ui.toast(t(L("Kopiert", "Copied")), "success");
        }),
        button("show", shown ? L("Verbergen", "Hide") : L("Anzeigen", "Show"), "ghost", () => ((shown = !shown), draw())),
        button("done", L("Schliessen", "Close"), "ghost", () => win.close(null))
      );
    };
    const win = ctx.ui.overlay({ kind: "popup", className: "gf-win", title: L("Wiederherstellungswort", "Recovery word"), text: about, render: (el) => el.append(box, act) });
    draw();
  }

  OWN.redeem = redeem;
  ctx.ui.addStyle(`
.gf-win [hidden] { display: none !important; }
.gf-in { width: 100%; box-sizing: border-box; letter-spacing: .05em; text-transform: uppercase; } .gf-in::placeholder { opacity: .4; }
.gf-say { min-height: 44px; margin: 14px 0 0; line-height: 1.45; color: var(--rlc-text-dim); } .gf-say.ok { color: #7fd3a4; } .gf-say.bad { color: #f19590; }
.gf-act { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.gf-crate { width: 210px; height: 210px; } .gf-pic { display: grid; justify-items: center; gap: 12px; font-size: 20px; } .gf-pic .gf-big { width: 200px; height: 200px; border-radius: 16px; }
.gf-word { display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--rlc-line-2); border-radius: 10px; text-align: center; letter-spacing: .04em; user-select: text; }
`);
};
module.exports.lineOf = lineOf;
module.exports.WHY = WHY;
