"use strict";

/** Performance (window): a match that ran badly offers a step. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  ctx.on("slow", ({ fps, low }) =>
    ctx.ui.notify({
      kicker: L("Performance", "Performance"),
      title: L("Das letzte Match lief nicht flüssig", "The last match did not run smoothly"),
      text: ctx.t(L("{fps} Bilder pro Sekunde, in den schlechtesten Momenten {low}. Die Stufe «Mittel» macht Rocket League leichter. Du kannst sie in den Einstellungen unter Performance jederzeit zurücknehmen.", "{fps} pictures a second, {low} in the worst moments. The step \"Medium\" makes Rocket League lighter. You can take it back at any time in the settings under Performance."), { fps, low }),
      action: { label: L("Mittel einschalten", "Switch on Medium"), run: () => ctx.invoke("level", { level: "medium" }).then(() => ctx.ui.toast(L("Performance: Mittel", "Performance: Medium"), "success")) },
    })
  );
};
