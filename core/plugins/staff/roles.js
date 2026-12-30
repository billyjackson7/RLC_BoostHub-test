"use strict";

/**
 * Staff roles, attributes and tiers for manager careers.
 * Based on the Staff Rework addon (v4.0.1) by Billy.
 * 
 * 11 roles, 3 tiers each. Each role has specific attributes that can be trained
 * with XP. Attributes have tier-based anchors and caps.
 */

const L = (de, en) => ({ de, en });

// ------------------------------------------------------------------ Role definitions
const ROLES = {
  scout: {
    name: L("Scout", "Scout"),
    max: 3,
    summary: L(
      "Stellt bis zu drei Scouts ein. Höhere Stufen verkürzen Spieler-Scouting-Jobs und verfeinern Potenzial-Schätzungen; Scouts zugewiesen zur Nachwuchs-Akademie verbessern Talent-Prognosen, können aber keine regulären Scouting-Jobs übernehmen. Die Effizienz eines Scouts beschleunigt Scouting-Jobs, während Talentauge die Talentqualität in der Akademie verbessert.",
      "Hire up to three Scouts. Higher tiers shorten player-scouting jobs and narrow potential estimates; Scouts assigned to Youth Academy improve prospect estimates but cannot take regular scouting jobs. A Scout's Efficiency attribute speeds up scouting jobs, while Eye for Talent improves Youth Academy prospect quality."
    ),
    attributes: ["efficiency", "eye_for_talent"],
    tiers: {
      bad: {
        wage: 4500, realWage: 150, fee: 0, realFee: 0,
        speed: 1, spread: 3,
        desc: L(
          "Standard-Spieler-Scouting-Jobdauer und Potenzial-Schätzungen (±3 Punkte). In Nachwuchs-Akademie-Suchen (2, 4 oder 6 Monate; die Gebühr ist für jede Scout-Stufe gleich) sind Talente Standard, vielversprechend oder Wunderkind mit 70%/25%/5% in deiner Region, mit Potenzialbereichen bis zu 30 Punkte breit und Ratingbereichen bis zu 15. Suchen außerhalb deiner Region tauschen 5 Punkte von Standard zu Wunderkind; in der Spezialregion des Scouts werden 3 Punkte von Standard zu vielversprechend.",
          "Standard player-scouting job duration and potential estimates (±3 points). In Youth Academy searches (2, 4 or 6 months; the fee is the same for every Scout tier), prospects are Standard, Promising or Prodigy at 70%/25%/5% in your region, with potential ranges up to 30 points wide and rating ranges up to 15. Searches outside your region trade 5 points of Standard for Prodigy; in the Scout's specialism region, 3 points move from Standard to Promising."
        )
      },
      mid: {
        wage: 9500, realWage: 300, fee: 0, realFee: 0,
        speed: 1.3, spread: 2,
        desc: L(
          "Spieler-Scouting-Jobs laufen mit 1.3x Geschwindigkeit (ca. 23% kürzer); reguläre Berichte verfeinern Potenzial-Schätzungen auf ±2 Punkte. In Nachwuchs-Akademie-Suchen (2, 4 oder 6 Monate; die Gebühr ist für jede Scout-Stufe gleich) sind Talente Standard, vielversprechend oder Wunderkind mit 55%/35%/10% in deiner Region, mit Potenzialbereichen bis zu 20 Punkte breit und Ratingbereichen bis zu 10. Suchen außerhalb deiner Region tauschen 5 Punkte von Standard zu Wunderkind; in der Spezialregion des Scouts werden 4 Punkte von Standard zu vielversprechend.",
          "Player-scouting jobs run at 1.3x speed (about 23% shorter); regular reports narrow potential estimates to ±2 points. In Youth Academy searches (2, 4 or 6 months; the fee is the same for every Scout tier), prospects are Standard, Promising or Prodigy at 55%/35%/10% in your region, with potential ranges up to 20 points wide and rating ranges up to 10. Searches outside your region trade 5 points of Standard for Prodigy; in the Scout's specialism region, 4 points move from Standard to Promising."
        )
      },
      best: {
        wage: 16500, realWage: 550, fee: 3200000, realFee: 144000,
        speed: 1.8, spread: 1,
        desc: L(
          "Spieler-Scouting-Jobs laufen mit 1.8x Geschwindigkeit (ca. 44% kürzer); reguläre Berichte verfeinern Potenzial-Schätzungen auf ±1 Punkt. In Nachwuchs-Akademie-Suchen (2, 4 oder 6 Monate; die Gebühr ist für jede Scout-Stufe gleich) sind Talente Standard, vielversprechend oder Wunderkind mit 45%/40%/15% in deiner Region, mit Potenzialbereichen bis zu 15 Punkte breit und Ratingbereichen bis zu 5. Suchen außerhalb deiner Region tauschen 5 Punkte von Standard zu Wunderkind; in der Spezialregion des Scouts werden 5 Punkte von Standard zu vielversprechend.",
          "Player-scouting jobs run at 1.8x speed (about 44% shorter); regular reports narrow potential estimates to ±1 point. In Youth Academy searches (2, 4 or 6 months; the fee is the same for every Scout tier), prospects are Standard, Promising or Prodigy at 45%/40%/15% in your region, with potential ranges up to 15 points wide and rating ranges up to 5. Searches outside your region trade 5 points of Standard for Prodigy; in the Scout's specialism region, 5 points move from Standard to Promising."
        )
      }
    }
  },
  
  mental_coach: {
    name: L("Mentaltrainer", "Mental Coach"),
    max: 1,
    summary: L(
      "Weicht Moralverluste ab, verstärkt Moralgewinne, dämpft negative moraleveränderungen durch Player-Chat-Antworten und Ablehnungen, und reduziert Formverlust nach Niederlagen.",
      "Softens morale losses, strengthens morale gains, cushions negative morale changes from player-chat replies and refusals, and reduces form loss after defeats."
    ),
    attributes: ["composure"],
    tiers: {
      bad: {
        wage: 5500, realWage: 180, fee: 0, realFee: 0,
        ego: 0.05, morale: 0.03, chat: 0.05, formLoss: 0.10,
        desc: L(
          "Stellt bei jedem Spiel fortschritt 5% des Squad-Morals wieder her und fügt 3% zu Moralgewinnen hinzu; stellt 5% der Moralschwankungen durch Player-Chat-Antworten, Ablehnungen und akzeptierte Medienangebote wieder her; reduziert Formverlust nach Niederlagen um 10%.",
          "On each game advance, restores 5% of squad morale lost and adds 3% to morale gained; restores 5% of morale drops from player-chat replies, refusals, and accepted media offers; reduces form loss after defeats by 10%."
        )
      },
      mid: {
        wage: 11500, realWage: 360, fee: 0, realFee: 0,
        ego: 0.10, morale: 0.06, chat: 0.10, formLoss: 0.20,
        desc: L(
          "Stellt bei jedem Spiel fortschritt 10% des Squad-Morals wieder her und fügt 6% zu Moralgewinnen hinzu; stellt 10% der Moralschwankungen durch Player-Chat-Antworten, Ablehnungen und akzeptierte Medienangebote wieder her; reduziert Formverlust nach Niederlagen um 20%.",
          "On each game advance, restores 10% of squad morale lost and adds 6% to morale gained; restores 10% of morale drops from player-chat replies, refusals, and accepted media offers; reduces form loss after defeats by 20%."
        )
      },
      best: {
        wage: 20000, realWage: 650, fee: 3680000, realFee: 168000,
        ego: 0.15, morale: 0.10, chat: 0.20, formLoss: 0.30,
        desc: L(
          "Stellt bei jedem Spiel fortschritt 15% des Squad-Morals wieder her und fügt 10% zu Moralgewinnen hinzu; stellt 20% der Moralschwankungen durch Player-Chat-Antworten, Ablehnungen und akzeptierte Medienangebote wieder her; reduziert Formverlust nach Niederlagen um 30%.",
          "On each game advance, restores 15% of squad morale lost and adds 10% to morale gained; restores 20% of morale drops from player-chat replies, refusals, and accepted media offers; reduces form loss after defeats by 30%."
        )
      }
    }
  },
  
  media_trainer: {
    name: L("Medientrainer", "Media Trainer"),
    max: 1,
    summary: L(
      "Erhöht Club-Sponsoring und Follower-Wachstum, reduziert Player-Medienangebote-Cooldowns, verbessert unterstütztes Club Business-Einkommen, und kann zeitplansichere Medienangebote empfehlen oder automatisch annehmen.",
      "Boosts club sponsorship and follower growth, reduces player media-offer cooldowns, improves supported Club Business income, and can recommend or automatically accept schedule-safe media offers."
    ),
    attributes: ["marketing"],
    tiers: {
      bad: {
        wage: 5000, realWage: 175, fee: 0, realFee: 0,
        sponsor: 0.10, followers: 0.10, cooldownDays: 3,
        desc: L(
          "10% mehr Club-Sponsoring-Einkommen und Follower-Wachstum; reduziert den Cooldown nach einem akzeptierten Medienangebot um bis zu 3 Tage. Mit Club Business erhält unterstütztes Einkommen ebenfalls einen 10% Boost. Optionale Einstellungen können das höchstbewertete Angebot empfehlen oder automatisch annehmen, das Zeitplankontrollen besteht.",
          "10% more club sponsorship income and follower growth; reduces the cooldown after an accepted media offer by up to 3 days. With Club Business, supported income also receives a 10% boost. Optional preferences can recommend or auto-accept the highest-paying offer that passes schedule checks."
        )
      },
      mid: {
        wage: 11000, realWage: 350, fee: 0, realFee: 0,
        sponsor: 0.20, followers: 0.20, cooldownDays: 4,
        desc: L(
          "20% mehr Club-Sponsoring-Einkommen und Follower-Wachstum; reduziert den Cooldown nach einem akzeptierten Medienangebot um bis zu 4 Tage. Mit Club Business erhält unterstütztes Einkommen ebenfalls einen 20% Boost. Optionale Einstellungen können das höchstbewertete Angebot empfehlen oder automatisch annehmen, das Zeitplankontrollen besteht.",
          "20% more club sponsorship income and follower growth; reduces the cooldown after an accepted media offer by up to 4 days. With Club Business, supported income also receives a 20% boost. Optional preferences can recommend or auto-accept the highest-paying offer that passes schedule checks."
        )
      },
      best: {
        wage: 21000, realWage: 680, fee: 4000000, realFee: 184000,
        sponsor: 0.30, followers: 0.30, cooldownDays: 5,
        desc: L(
          "30% mehr Club-Sponsoring-Einkommen und Follower-Wachstum; reduziert den Cooldown nach einem akzeptierten Medienangebot um bis zu 5 Tage. Mit Club Business erhält unterstütztes Einkommen ebenfalls einen 30% Boost. Optionale Einstellungen können das höchstbewertete Angebot empfehlen oder automatisch annehmen, das Zeitplankontrollen besteht.",
          "30% more club sponsorship income and follower growth; reduces the cooldown after an accepted media offer by up to 5 days. With Club Business, supported income also receives a 30% boost. Optional preferences can recommend or auto-accept the highest-paying offer that passes schedule checks."
        )
      }
    }
  },
  
  assistant_coach: {
    name: L("Co-Trainer", "Assistant Coach"),
    max: 1,
    summary: L(
      "Verbessert Trainingskadenz und -gewinne. Jede Stufe schaltet Auto-Train frei; höhere Stufen schalten mehr Trainingseinstellungen frei, einschließlich Kickoff-Strategie-Training bei Stufe III.",
      "Improves training cadence and gains. Every tier unlocks Auto-Train; higher tiers unlock more training preferences, including kickoff-strategy training at Tier III."
    ),
    attributes: ["training"],
    tiers: {
      bad: {
        wage: 6000, realWage: 200, fee: 0, realFee: 0,
        cooldown: 1, gain: 0.05, auto: true,
        desc: L(
          "Verkürzt die Trainings-Cooldown um 1 Tag und erhöht Gewinne um 5%. Auto-Train führt nur Sitzungen aus, die du manuell füllst; es füllt keine leeren Slots. Auto-Fill, Skip-Ceiling und Slot-Strategie-Einstellungen bleiben gesperrt.",
          "Shortens the training cooldown by 1 day and increases gains by 5%. Auto-Train runs only sessions you manually fill; it will not fill empty slots. Auto-Fill, skip-ceiling, and slot-strategy preferences stay locked."
        )
      },
      mid: {
        wage: 12500, realWage: 400, fee: 0, realFee: 0,
        cooldown: 2, gain: 0.07, auto: true,
        desc: L(
          "Verkürzt die Trainings-Cooldown um 2 Tage und erhöht Gewinne um 7%. Schaltet Auto-Train, Auto-Fill und Skip-Ceiling frei; Slot-Auswahl-Strategien bleiben gesperrt.",
          "Shortens the training cooldown by 2 days and increases gains by 7%. Unlocks Auto-Train, Auto-Fill, and skip-ceiling; slot-selection strategies stay locked."
        )
      },
      best: {
        wage: 24000, realWage: 750, fee: 4800000, realFee: 224000,
        cooldown: 2, gain: 0.10, auto: true,
        desc: L(
          "Verkürzt die Trainings-Cooldown um 2 Tage und erhöht Gewinne um 10%. Schaltet Auto-Train, Auto-Fill, Skip-Ceiling, alle Slot-Auswahl-Strategien und eine Einstellung frei, um das Erlernen einer ausgewählten Kickoff-Strategie zu priorisieren, anstatt Spieler zu trainieren, bis sie gelernt ist.",
          "Shortens the training cooldown by 2 days and increases gains by 10%. Unlocks Auto-Train, Auto-Fill, skip-ceiling, all slot-selection strategies, and a preference to prioritize learning a selected kickoff strategy instead of training players until it is learned."
        )
      }
    }
  },
  
  engineer: {
    name: L("Ingenieur", "Engineer"),
    max: 1,
    summary: L(
      "Rabattiert die Anlagen-Kauf- und Upgrade-Kosten deines Clubs, monatliche Anlagenmiete/-Unterhalt, Nachwuchs-Akademie-Kosten und Club Business-Gebäudekäufe. Ingenieur-Stufen können ohne HQ-Freischaltung eingestellt werden.",
      "Discounts your club's facility purchase and upgrade costs, monthly facility rent/upkeep, Youth Academy costs, and Club Business building purchases. Engineer tiers can be hired without an HQ unlock."
    ),
    attributes: ["cost_control"],
    tiers: {
      bad: {
        wage: 4500, realWage: 160, fee: 0, realFee: 0,
        discount: 0.15,
        desc: L(
          "15% Rabatt auf Anlagen-Kauf- und Upgrade-Kosten, monatliche Anlagenmiete/-Unterhalt, alle Nachwuchs-Akademie-Kosten (Kauf, Upgrades, Miete und Scout-Suchen) und Club Business-Gebäudekäufe.",
          "15% off facility purchase and upgrade costs, monthly facility rent/upkeep, all Youth Academy costs (purchase, upgrades, rent, and scout searches), and Club Business building purchases."
        )
      },
      mid: {
        wage: 10000, realWage: 320, fee: 0, realFee: 0,
        discount: 0.25,
        desc: L(
          "25% Rabatt auf Anlagen-Kauf- und Upgrade-Kosten, monatliche Anlagenmiete/-Unterhalt, alle Nachwuchs-Akademie-Kosten (Kauf, Upgrades, Miete und Scout-Suchen) und Club Business-Gebäudekäufe.",
          "25% off facility purchase and upgrade costs, monthly facility rent/upkeep, all Youth Academy costs (purchase, upgrades, rent, and scout searches), and Club Business building purchases."
        )
      },
      best: {
        wage: 18500, realWage: 600, fee: 0, realFee: 0,
        discount: 0.40,
        desc: L(
          "40% Rabatt auf Anlagen-Kauf- und Upgrade-Kosten, monatliche Anlagenmiete/-Unterhalt, alle Nachwuchs-Akademie-Kosten (Kauf, Upgrades, Miete und Scout-Suchen) und Club Business-Gebäudekäufe.",
          "40% off facility purchase and upgrade costs, monthly facility rent/upkeep, all Youth Academy costs (purchase, upgrades, rent, and scout searches), and Club Business building purchases."
        )
      }
    }
  },
  
  physio: {
    name: L("Physiotherapeut", "Physiotherapist"),
    max: 1,
    summary: L(
      "Verkürzt neu angewendete Spieler-Abwesenheiten nach Spiel-Fortschritten; bestehende Abwesenheiten werden nicht rückwirkend verkürzt.",
      "Shortens newly applied player absences after game advances; existing absences are not shortened retroactively."
    ),
    attributes: ["treatment"],
    tiers: {
      bad: {
        wage: 5000, realWage: 165, fee: 0, realFee: 0,
        recovery: 0.10,
        desc: L(
          "Verkürzt jede neu angewendete Abwesenheit um bis zu 10% (abgerundet auf ganze Tage); mindestens 1 Tag Abwesenheit bleibt.",
          "Shortens each newly applied absence by up to 10% (rounded down to whole days); at least 1 day of absence remains."
        )
      },
      mid: {
        wage: 10500, realWage: 340, fee: 0, realFee: 0,
        recovery: 0.20,
        desc: L(
          "Verkürzt jede neu angewendete Abwesenheit um bis zu 20% (abgerundet auf ganze Tage); mindestens 1 Tag Abwesenheit bleibt.",
          "Shortens each newly applied absence by up to 20% (rounded down to whole days); at least 1 day of absence remains."
        )
      },
      best: {
        wage: 19000, realWage: 620, fee: 3520000, realFee: 160000,
        recovery: 0.35,
        desc: L(
          "Verkürzt jede neu angewendete Abwesenheit um bis zu 35% (abgerundet auf ganze Tage); mindestens 1 Tag Abwesenheit bleibt.",
          "Shortens each newly applied absence by up to 35% (rounded down to whole days); at least 1 day of absence remains."
        )
      }
    }
  },
  
  youth_coach: {
    name: L("Nachwuchsentwicklungstrainer", "Youth Development Coach"),
    max: 1,
    summary: L(
      "Erhöht erreichbares Potenzial für qualifizierte junge First-Team-Spieler, dämpft den Rating-Rückgang älterer Spieler zum Saisonbeginn und unterstützt das Nachwuchswachstum in der Akademie.",
      "Raises reachable potential for eligible young first-team players, cushions older players' season-start rating decline, and supports Youth Academy prospect growth."
    ),
    attributes: ["teaching"],
    tiers: {
      bad: {
        wage: 5500, realWage: 180, fee: 0, realFee: 0,
        potential: 1, decay: 0.15,
        desc: L(
          "Fügt +1 zum erreichbaren Potenzial für Club-Spieler bis 22 Jahre hinzu (bis 99); stellt 15% des Ratings wieder her, das Spieler ab 24 Jahren zum Saisonbeginn verlieren. In der Nachwuchs-Akademie fügt es eine 10% wöchentliche Wachstumswahrscheinlichkeit und +0.25 Rating pro Erfolg im Alter von 15-17 hinzu.",
          "Adds +1 to reachable potential for club players aged 22 or younger (up to 99); restores 15% of rating lost by players aged 24+ at season start. In the Youth Academy, adds a 10% weekly growth chance and +0.25 rating per success at ages 15-17."
        )
      },
      mid: {
        wage: 11500, realWage: 370, fee: 0, realFee: 0,
        potential: 2, decay: 0.30,
        desc: L(
          "Fügt +2 zum erreichbaren Potenzial für Club-Spieler bis 22 Jahre hinzu (bis 99); stellt 30% des Ratings wieder her, das Spieler ab 24 Jahren zum Saisonbeginn verlieren. In der Nachwuchs-Akademie fügt es eine 15% wöchentliche Wachstumswahrscheinlichkeit und +0.25 Rating pro Erfolg im Alter von 15-17 hinzu.",
          "Adds +2 to reachable potential for club players aged 22 or younger (up to 99); restores 30% of rating lost by players aged 24+ at season start. In the Youth Academy, adds a 15% weekly growth chance and +0.25 rating per success at ages 15-17."
        )
      },
      best: {
        wage: 21500, realWage: 700, fee: 4400000, realFee: 200000,
        potential: 3, decay: 0.50,
        desc: L(
          "Fügt +3 zum erreichbaren Potenzial für Club-Spieler bis 22 Jahre hinzu (bis 99); stellt 50% des Ratings wieder her, das Spieler ab 24 Jahren zum Saisonbeginn verlieren. In der Nachwuchs-Akademie fügt es eine 20% wöchentliche Wachstumswahrscheinlichkeit und +0.25 Rating pro Erfolg im Alter von 15-17 hinzu.",
          "Adds +3 to reachable potential for club players aged 22 or younger (up to 99); restores 50% of rating lost by players aged 24+ at season start. In the Youth Academy, adds a 20% weekly growth chance and +0.25 rating per success at ages 15-17."
        )
      }
    }
  },
  
  playstyle_coach: {
    name: L("Spielstil-Coach", "Playstyle Coach"),
    max: 1,
    summary: L(
      "Wähle einen von sechs Spielstil-Foki. Passende Spieler, die in einer abgeschlossenen Serie erscheinen, erhalten eine Entwicklungswürfelung; Unentschieden und ungenutzte Ersatzspieler nicht.",
      "Choose one of six playstyle focuses. Matching players who appear in a completed series get one development roll; draws and unused substitutes do not."
    ),
    attributes: ["tactics"],
    tiers: {
      bad: {
        wage: 5500, realWage: 180, fee: 0, realFee: 0,
        winChance: 0.25, lossChance: 0.125, ratingGain: 0.05,
        desc: L(
          "Ein Spieler, dessen Haupt-, sekundärer oder tertiärer Stil mit dem Fokus übereinstimmt und der erscheint, erhält eine 25% Chance auf +0.05 nach einem Sieg oder 12.5% nach einer Niederlage.",
          "A player whose main, secondary, or tertiary style matches the focus and who appears gets a 25% chance of +0.05 after a win, or 12.5% after a loss."
        )
      },
      mid: {
        wage: 11500, realWage: 370, fee: 0, realFee: 0,
        winChance: 0.40, lossChance: 0.20, ratingGain: 0.05,
        desc: L(
          "Jeder Spieler, dessen Haupt-, sekundärer oder tertiärer Stil mit dem Fokus übereinstimmt und der erscheint, erhält eine 40% Chance auf +0.05 nach einem Sieg oder 20% nach einer Niederlage.",
          "Each player whose main, secondary, or tertiary style matches the focus and who appears gets a 40% chance of +0.05 after a win, or 20% after a loss."
        )
      },
      best: {
        wage: 21500, realWage: 700, fee: 4400000, realFee: 200000,
        winChance: 0.40, lossChance: 0.20, ratingGain: 0.1,
        desc: L(
          "Jeder Spieler, dessen Haupt-, sekundärer oder tertiärer Stil mit dem Fokus übereinstimmt und der erscheint, erhält eine 40% Chance auf +0.1 nach einem Sieg oder 20% nach einer Niederlage.",
          "Each player whose main, secondary, or tertiary style matches the focus and who appears gets a 40% chance of +0.1 after a win, or 20% after a loss."
        )
      }
    }
  },
  
  loan_manager: {
    name: L("Leihmanager", "Loan Manager"),
    max: 1,
    summary: L(
      "Aktiviert Jugend- und Nicht-Jugend-Leihlisten und eingehende Angebote mit einer zufälligen wöchentlichen Lohnaufteilung. Sendet monatliche Berichte und sofortige Abschlussberichte.",
      "Enables youth and non-youth loan lists and incoming offers with a random weekly wage split. Sends monthly reports and immediate completion reports."
    ),
    attributes: ["mentoring"],
    tiers: {
      bad: {
        wage: 5500, realWage: 180, fee: 0, realFee: 0,
        activeLoans: 2,
        desc: L(
          "Ermöglicht 2 aktive Leihen kombiniert. Pro abgeschlossener Host-Spielbeatmung: Jugend: 30% Chance auf +0.05 nach einem Sieg / 15% nach einer Niederlage; Nicht-Jugend: 20% Chance auf +0.02 nach einem Sieg / 10% nach einer Niederlage.",
          "Allows 2 active loans combined. Per completed host fixture, youth: 30% chance of +0.05 after a win / 15% after a loss; non-youth: 20% chance of +0.02 after a win / 10% after a loss."
        )
      },
      mid: {
        wage: 11500, realWage: 370, fee: 0, realFee: 0,
        activeLoans: 3,
        desc: L(
          "Ermöglicht 3 aktive Leihen kombiniert. Pro abgeschlossener Host-Spielbeatmung: Jugend: 40% Chance auf +0.05 nach einem Sieg / 20% nach einer Niederlage; Nicht-Jugend: 30% Chance auf +0.02 nach einem Sieg / 15% nach einer Niederlage.",
          "Allows 3 active loans combined. Per completed host fixture, youth: 40% chance of +0.05 after a win / 20% after a loss; non-youth: 30% chance of +0.02 after a win / 15% after a loss."
        )
      },
      best: {
        wage: 21500, realWage: 700, fee: 4400000, realFee: 200000,
        activeLoans: 5,
        desc: L(
          "Ermöglicht 5 aktive Leihen kombiniert. Pro abgeschlossener Host-Spielbeatmung: Jugend: 50% Chance auf +0.05 nach einem Sieg / 25% nach einer Niederlage; Nicht-Jugend: 40% Chance auf +0.02 nach einem Sieg / 20% nach einer Niederlage.",
          "Allows 5 active loans combined. Per completed host fixture, youth: 50% chance of +0.05 after a win / 25% after a loss; non-youth: 40% chance of +0.02 after a win / 20% after a loss."
        )
      }
    }
  },
  
  financial_director: {
    name: L("Finanzdirektor", "Financial Director"),
    max: 1,
    summary: L(
      "Reduziert Spieler-, Content-Creator- und Staff-Lohnforderungen während neuer Verhandlungen. Finanzielle Einstellungen können den Budget-Split automatisch verwalten, ausstehende Anlagenmieten bezahlen und monatliche Ausgabenberichte senden.",
      "Reduces player, content-creator, and staff wage demands during new negotiations. Financial Preferences can automatically manage the budget split, pay outstanding facility rent, and send monthly expense reports."
    ),
    attributes: ["negotiation"],
    tiers: {
      bad: {
        wage: 5000, realWage: 175, fee: 0, realFee: 0,
        negotiationDiscount: 0.05,
        desc: L(
          "Reduziert Spielerforderungen bei neuen Verträgen und Verlängerungen um 5%, Content-Creator-Forderungen um 5%, wenn ein neuer DM geöffnet wird, und Staff-Einstellungs-Löhne, Unterschriftsgebühren und Verlängerungsanfragen um 5%.",
          "Reduces player demands on new contracts and renewals by 5%, content-creator demands by 5% when a new DM is opened, and staff hiring wages, signing fees, and renewal asks by 5%."
        )
      },
      mid: {
        wage: 11000, realWage: 350, fee: 0, realFee: 0,
        negotiationDiscount: 0.10,
        desc: L(
          "Reduziert Spielerforderungen bei neuen Verträgen und Verlängerungen um 10%, Content-Creator-Forderungen um 10%, wenn ein neuer DM geöffnet wird, und Staff-Einstellungs-Löhne, Unterschriftsgebühren und Verlängerungsanfragen um 10%.",
          "Reduces player demands on new contracts and renewals by 10%, content-creator demands by 10% when a new DM is opened, and staff hiring wages, signing fees, and renewal asks by 10%."
        )
      },
      best: {
        wage: 21000, realWage: 680, fee: 4000000, realFee: 184000,
        negotiationDiscount: 0.15,
        desc: L(
          "Reduziert Spielerforderungen bei neuen Verträgen und Verlängerungen um 15%, Content-Creator-Forderungen um 15%, wenn ein neuer DM geöffnet wird, und Staff-Einstellungs-Löhne, Unterschriftsgebühren und Verlängerungsanfragen um 15%.",
          "Reduces player demands on new contracts and renewals by 15%, content-creator demands by 15% when a new DM is opened, and staff hiring wages, signing fees, and renewal asks by 15%."
        )
      }
    }
  },
  
  data_analyst: {
    name: L("Datenanalyst", "Data Analyst"),
    max: 1,
    summary: L(
      "Schaltet den vollständigen Analyse-Tab frei. Höhere Stufen fügen optionale monatliche Club- und Vorspiel-Gegner-Berichte hinzu.",
      "Unlocks the full Analysis tab. Higher tiers add optional monthly club and pre-match opponent reports."
    ),
    attributes: [], // No attributes - exempt from XP system
    tiers: {
      bad: {
        wage: 5000, realWage: 175, fee: 0, realFee: 0,
        desc: L(
          "Schaltet alle Funktionen im Analyse-Tab frei, unter Verwendung verfügbarer aufgezeichneter Karrieredaten.",
          "Unlocks all features in the Analysis tab, using available recorded career data."
        )
      },
      mid: {
        wage: 11000, realWage: 350, fee: 0, realFee: 0,
        desc: L(
          "Fügt einen optionalen monatlichen Bericht über die Ergebnisse deines Clubs, herausragende Spieler und Bereiche, die im Blick behalten werden sollten, hinzu.",
          "Adds an optional monthly report on your club's results, standout players, and areas to watch."
        )
      },
      best: {
        wage: 21000, realWage: 680, fee: 4000000, realFee: 184000,
        desc: L(
          "Fügt eine optionale detaillierte Vorschau des nächsten Gegners vor jedem User-Club-Spiel hinzu.",
          "Adds an optional detailed preview of the next opponent before each user-club fixture."
        )
      }
    }
  }
};

// ------------------------------------------------------------------ Attribute system
const ATTRIBUTE_BANDS = {
  bad: { min: 3, max: 8 },
  mid: { min: 9, max: 14 },
  best: { min: 15, max: 20 }
};

const TIER_ORDER = ["bad", "mid", "best"];
const TIER_LABELS = { bad: "Tier I", mid: "Tier II", best: "Tier III" };

// Attribute anchors: the neutral value at the start of each tier
const ATTRIBUTE_ANCHORS = {
  bad: 3,
  mid: 9,
  best: 15
};

/**
 * Get the attribute anchor for a tier (the neutral value).
 * @param {string} tier - "bad", "mid", or "best"
 * @returns {number} The anchor value
 */
function attributeAnchorFor(tier) {
  return ATTRIBUTE_ANCHORS[tier] || 3;
}

/**
 * Get the attribute cap for a tier.
 * @param {string} tier - "bad", "mid", or "best"
 * @returns {number} The cap value
 */
function attributeCapFor(tier) {
  const band = ATTRIBUTE_BANDS[tier];
  return band ? band.max : 8;
}

/**
 * Calculate the multiplier from attributes (each point above anchor adds +3%).
 * @param {Object} attributes - The member's attributes
 * @param {string} tier - The member's tier
 * @returns {number} The multiplier (1.0 = no bonus)
 */
function attributeFactor(attributes, tier) {
  if (!attributes || typeof attributes !== "object") return 1;
  const anchor = attributeAnchorFor(tier);
  let totalBonus = 0;
  for (const [key, value] of Object.entries(attributes)) {
    if (Number.isFinite(Number(value))) {
      const pointsAbove = Math.max(0, Number(value) - anchor);
      totalBonus += pointsAbove * 0.03; // +3% per point above anchor
    }
  }
  return 1 + totalBonus;
}

// ------------------------------------------------------------------ Exports
module.exports = {
  ROLES,
  ATTRIBUTE_BANDS,
  TIER_ORDER,
  TIER_LABELS,
  attributeAnchorFor,
  attributeCapFor,
  attributeFactor
};