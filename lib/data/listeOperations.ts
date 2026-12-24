// ============================================================
// Liste des opérations : recherche, urgences, dates attendues
// ============================================================
// Règles pures de l'écran Opérations (lot 1 de la reprise de l'interface, décembre 2026), testées par
// test/operations.ts. « Où en est-on, qu'est-ce qui presse » : les dossiers se rangent par échéance, et une
// date que l'étape en cours demande et que personne n'a saisie se signale. Importer, ne jamais recopier.

import { jalon, type DateOperation } from './suivi'
import { slugVille } from './villes'
import { aujourdhuiParis } from '@/lib/utils/dates'
import { dateDeLaLigne, prochaineEcheance, type Echeance, type LigneTableau } from '@/lib/supabase/operations'

// ─── Recherche ────────────────────────────────────────────────────────────────

/** Vrai si tous les mots tapés se retrouvent dans l'adresse, la ville ou le client (accents et casse ignorés). */
export function correspondOperation(o: Pick<LigneTableau, 'adresse' | 'villeNom' | 'clientNom'>, requete: string): boolean {
  const mots = slugVille(requete).split('-').filter(Boolean)
  if (mots.length === 0) return true
  const texte = slugVille([o.adresse, o.villeNom, o.clientNom].filter(Boolean).join(' '))
  return mots.every((m) => texte.includes(m))
}

// ─── Urgences ─────────────────────────────────────────────────────────────────

/**
 * En retard : la prochaine échéance est dépassée (standby compris, l'échéance court toujours). Une tâche en retard ne
 * suffit pas : elle se voit chez son responsable (choix d'Alvin, décembre 2026).
 */
export function estEnRetard(o: LigneTableau, aujourdhui: string = aujourdhuiParis()): boolean {
  return (prochaineEcheance(o, aujourdhui)?.jours ?? 0) < 0
}

/** Du plus urgent au moins urgent : échéance la plus proche (ou la plus dépassée) d'abord, sans échéance en dernier. */
export function trierParUrgence(lignes: LigneTableau[], aujourdhui: string = aujourdhuiParis()): LigneTableau[] {
  const jours = new Map(lignes.map((o) => [o.id, prochaineEcheance(o, aujourdhui)?.jours ?? Number.POSITIVE_INFINITY]))
  return [...lignes].sort((a, b) => {
    const x = jours.get(a.id)!, y = jours.get(b.id)!
    return x === y ? a.adresse.localeCompare(b.adresse, 'fr', { numeric: true }) : x - y
  })
}

/** Terminées et abandonnées : la plus récente d'abord (clôture, sinon acte, sinon création). */
export function trierParCloture(lignes: LigneTableau[]): LigneTableau[] {
  const date = (o: LigneTableau) => o.dateCloture ?? o.dateActe ?? o.creeLe.slice(0, 10)
  return [...lignes].sort((a, b) => date(b).localeCompare(date(a)) || a.adresse.localeCompare(b.adresse, 'fr', { numeric: true }))
}

export type CleSection = 'retard' | 'trente_jours' | 'plus_tard' | 'sans_echeance'
export interface SectionUrgence {
  cle: CleSection
  titre: string
  lignes: LigneTableau[]
}

const TITRES_SECTION: [CleSection, string][] = [
  ['retard', 'En retard'], ['trente_jours', 'Dans les 30 jours'], ['plus_tard', 'Plus tard'], ['sans_echeance', 'Sans échéance'],
]

/** Liste sur petit écran, coupée par urgence ; seules les sections non vides sont rendues. */
export function sectionsUrgence(lignes: LigneTableau[], aujourdhui: string = aujourdhuiParis()): SectionUrgence[] {
  const de = (o: LigneTableau): CleSection => {
    if (estEnRetard(o, aujourdhui)) return 'retard'
    const e = prochaineEcheance(o, aujourdhui)
    return !e ? 'sans_echeance' : e.jours <= 30 ? 'trente_jours' : 'plus_tard'
  }
  const triees = trierParUrgence(lignes, aujourdhui)
  return TITRES_SECTION
    .map(([cle, titre]) => ({ cle, titre, lignes: triees.filter((o) => de(o) === cle) }))
    .filter((s) => s.lignes.length > 0)
}

/** Échéance en peu de mots, pour les colonnes étroites : « Fin, retard de 24 j », « Compromis dans 5 j ». Coupée, elle garde son nombre entier. */
export function texteEcheanceCourt(e: Echeance): string {
  const nom = e.libelle === 'Fin des travaux' ? 'Fin' : e.libelle === 'Début des travaux' ? 'Début' : e.libelle
  if (e.jours === 0) return `${nom} aujourd’hui`
  if (e.jours === 1) return `${nom} demain`
  return e.jours > 0 ? `${nom} dans\u00a0${e.jours}\u00a0j` : `${nom}, retard\u00a0de\u00a0${-e.jours}\u00a0j`
}

// ─── Dates à compléter ────────────────────────────────────────────────────────

/**
 * Dates que l'étape en cours demande et que personne n'a saisies : celles de la feuille d'étape (jalon), les
 * mêmes que le Gantt estime en leur absence. La limite de prêt n'est plus attendue une fois le prêt accordé, ni
 * pour un achat comptant. Rien pour une opération terminée ou abandonnée.
 */
export function datesACompleter(o: LigneTableau): DateOperation[] {
  if (o.statut === 'terminee' || o.statut === 'abandonnee') return []
  return jalon(o.etape, o.nature).prevues.filter((cle) => {
    if (cle === 'date_limite_pret' && (o.dateAccordPret || o.comptant)) return false
    // Début des travaux : absent de la vue operations_tableau, lu à part (listerTableau) ; inconnu, rien n'est réclamé
    if (cle === 'date_debut_travaux' && o.dateDebutTravaux === undefined) return false
    return !dateDeLaLigne(o, cle)
  })
}

/** « + Fin des travaux » : ce que propose la carte quand la date manque. */
export const AJOUTER_DATE: Partial<Record<DateOperation, string>> = {
  date_compromis_prevue: 'Date du compromis',
  date_limite_pret: 'Limite de prêt',
  date_acte_prevue: 'Date de l’acte',
  date_debut_travaux: 'Début des travaux',
  date_fin_travaux_prevue: 'Fin des travaux',
  date_livraison_prevue: 'Date de livraison',
}
