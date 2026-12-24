// ============================================================
// « Aujourd'hui » : ce qui presse et ce qui manque dans ses dossiers
// ============================================================
// Règles pures de la page d'arrivée (lot 3 de la reprise de l'interface, décembre 2026), testées par
// test/aujourdhui.ts. Les tâches ont les leurs (lib/data/taches.ts). Les échéances et les dates à compléter gardent les règles de la liste des opérations
// (estEnRetard, prochaineEcheance, datesACompleter) : un dossier en retard ici l'est aussi là-bas.
// Importer, ne jamais recopier.

import { rangEtape, type Etape, type RoleIntervenant } from './suivi'
import { datesACompleter, estEnRetard, trierParUrgence } from './listeOperations'
import { prochaineEcheance, type LigneTableau } from '@/lib/supabase/operations'
import { aujourdhuiParis, premierDuMois } from '@/lib/utils/dates'

/** « Dans les 15 jours », aujourd'hui compris. */
export const JOURS_A_VENIR = 15

/**
 * Ce qui regarde la déco et le responsable travaux d'un dossier : ce qui est chez eux, et ce qui va y arriver. Le
 * référent, et qui suit le dossier, voient tout.
 */
const ETAPES_DU_ROLE: Partial<Record<RoleIntervenant, { chezLui: Etape[]; arrive: Etape[] }>> = {
  deco: { chezLui: ['decoration'], arrive: ['travaux'] },
  travaux: { chezLui: ['acte_authentique', 'travaux'], arrive: [] },
}

const chezMoi = (o: LigneTableau, role: RoleIntervenant) => ETAPES_DU_ROLE[role]?.chezLui.includes(o.etape) ?? true
const bientotChezMoi = (o: LigneTableau, role: RoleIntervenant) => chezMoi(o, role) || !!ETAPES_DU_ROLE[role]?.arrive.includes(o.etape)

export interface DossiersDuJour {
  /** Ouverts avant les tâches : leur étape n'a pas encore de liste. Chacun prépare ceux dont il est le référent. */
  aPreparer: LigneTableau[]
  /** Échéance dépassée, la plus ancienne d'abord. */
  retard: LigneTableau[]
  /** Échéance d'aujourd'hui aux 15 jours qui viennent, la plus proche d'abord. */
  venir: LigneTableau[]
  /** Une date que l'étape demande n'est pas saisie ; les dossiers les plus avancés d'abord. */
  dates: LigneTableau[]
}

/**
 * Dossiers à regarder aujourd'hui. `roles` : mon rôle sur chaque opération où j'interviens (le référent en est
 * toujours) ; null : toute l'équipe. Terminées et abandonnées écartées.
 */
export function dossiersDuJour(
  operations: LigneTableau[], roles: ReadonlyMap<string, RoleIntervenant> | null, aujourdhui: string = aujourdhuiParis(),
): DossiersDuJour {
  const ouvertes = operations.filter((o) => o.statut === 'en_cours' || o.statut === 'standby')
  const pourMoi = (o: LigneTableau, concerne: (o: LigneTableau, role: RoleIntervenant) => boolean) => {
    if (!roles) return true
    const role = roles.get(o.id)
    return !!role && concerne(o, role)
  }
  const jours = (o: LigneTableau) => prochaineEcheance(o, aujourdhui)?.jours ?? null
  const proche = (o: LigneTableau) => { const j = jours(o); return j !== null && j >= 0 && j <= JOURS_A_VENIR }
  return {
    aPreparer: trierParUrgence(ouvertes.filter((o) => o.tachesAPreparer && (roles === null || roles.get(o.id) === 'charge')), aujourdhui),
    retard: trierParUrgence(ouvertes.filter((o) => estEnRetard(o, aujourdhui) && pourMoi(o, chezMoi)), aujourdhui),
    venir: trierParUrgence(ouvertes.filter((o) => !estEnRetard(o, aujourdhui) && proche(o) && pourMoi(o, bientotChezMoi)), aujourdhui),
    dates: ouvertes.filter((o) => datesACompleter(o).length > 0 && pourMoi(o, chezMoi))
      .sort((a, b) => rangEtape(b.etape) - rangEtape(a.etape) || a.adresse.localeCompare(b.adresse, 'fr', { numeric: true })),
  }
}

/** Ce que compte la pastille du menu, en toutes lettres : « 2 mentions, 3 tâches à faire, 1 dossier en retard » ; null : rien n'attend. */
export function texteAttente(mentions: number, taches: number, retards: number): string | null {
  const parties = [
    mentions > 0 ? `${mentions} mention${mentions > 1 ? 's' : ''}` : null,
    taches > 0 ? `${taches} tâche${taches > 1 ? 's' : ''} à faire` : null,
    retards > 0 ? `${retards} dossier${retards > 1 ? 's' : ''} en retard` : null,
  ].filter(Boolean)
  return parties.length ? parties.join(', ') : null
}

/** « Mercredi 23 décembre ». */
export function jourDeLaSemaine(aujourdhui: string = aujourdhuiParis()): string {
  const t = premierDuMois(new Date(`${aujourdhui}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }))
  return t.charAt(0).toUpperCase() + t.slice(1)
}
