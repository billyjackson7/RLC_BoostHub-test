"use strict";

/** Performance (window): a match that ran badly offers a step. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  ctx.on("slow", ({ fps, low }) =>
    ctx.ui.notify({
      kicker: L("Performance", "Performance"),
      title: L("Das letzte Match lief nicht flüssig", "The last match did not run smoothly"),
      text: ctx.t(L("{fps} Bilder pro Sekunde, in den schlechtesten Momenten {low}. Mit der Grafikstufe «Mittel» läuft Rocket League flüssiger. Du kannst sie in den Einstellungen unter Performance jederzeit wieder ändern.", "{fps} pictures a second, {low} in the worst moments. Rocket League runs smoother on the graphics level \"Medium\". You can change it back at any time in the settings under Performance."), { fps, low }),
      action: { label: L("Auf Mittel stellen", "Set to Medium"), run: () => ctx.invoke("level", { level: "medium" }).then(() => ctx.ui.toast(L("Grafikstufe: Mittel", "Graphics level: Medium"), "success")) },
    })
  );
};
