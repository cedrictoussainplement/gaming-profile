// Stats recopiées à la main depuis les captures d'écran envoyées par Cece,
// pour les jeux sans synchro automatique (Apex, Fortnite, Valorant, R6, Off the Grid…).
// Une entrée par id de profile.trackers. Elle passe avant une saisie plus ancienne
// faite sur /import-stats ; une synchro automatique, quand elle marche, passe avant elle.
//
// Pour mettre à jour : remplacer les chiffres et la date, puis pousser sur main.

import type { TrackerSummary } from "../lib/trackers";

export interface ManualStats extends TrackerSummary {
  /** Date de la capture (AAAA-MM-JJ). */
  date: string;
}

export const manualStats: Record<string, ManualStats> = {};
