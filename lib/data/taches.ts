// ============================================================
// Tâches : échéances, groupes, comptes (v2, sprint 4, spécification section 3)
// ============================================================
// Règles pures de « À faire » (fiche d'une opération, d'un client, « Aujourd'hui », vue de l'équipe), testées par
// test/taches.ts. Les tâches naissent et se datent en base (migration v2_taches) ; ici, on les range et on les dit.
// Importer, ne jamais recopier.

import { morceauxCommentaire, type CompteMention } from './mentions'
import { ETAPES, rangEtape, type Etape, type RolePartenaireOperation, type StatutOperation } from './suivi'
import type { Compte } from '@/lib/supabase/charge'
import { joursEntre } from '@/lib/supabase/operations'
import { decalerJours, premierDuMois } from '@/lib/utils/dates'

export type StatutTache = 'a_faire' | 'faite' | 'sans_objet'
export type RoleTache = 'charge' | 'deco' | 'travaux' | 'gestion'

/** Bornes de la table taches. */
export const LIMITES_TACHE = { titre: 200, description: 2000 } as const

export interface Tache {
  id: string
  clientId: string
  /** null : tâche du client lui-même. */
  operationId: string | null
  /** Issue de la liste des 46 : elle ne se supprime pas. null : tâche libre. */
  modeleId: string | null
  /** Étape de la liste d'où elle vient ; null pour une tâche libre. */
  etape: Etape | 'client' | null
  titre: string
  /** Aide de la liste, ou détail d'une tâche libre. */
  description: string | null
  roleCible: RoleTache | null
  /** Partenaire à proposer une fois la tâche cochée (courtier, assurance, gestion locative, expert-comptable). */
  rolePartenaire: RolePartenaireOperation | null
  /** null : à attribuer. */
  assigneId: string | null
  echeance: string | null
  echeanceRef: string | null
  echeanceJours: number | null
  /** L'échéance suit encore la date du dossier (personne ne l'a changée). */
  echeanceAuto: boolean
  statut: StatutTache
  traiteeLe: string | null
  traiteePar: string | null
  /** Commentaire d'où elle vient (« En faire une tâche »). */
  activiteSourceId: number | null
  ordre: number
  creePar: string | null
  creeLe: string
}

/** Une tâche avec son dossier, pour les listes qui en mêlent plusieurs. */
export interface TacheDossier extends Tache {
  clientNom: string
  /** null : tâche du client. */
  adresse: string | null
  operationStatut: StatutOperation | null
}

/** « 51 rue de Venise · Maxime Jolivet », ou le client seul. */
export const dossierTache = (t: Pick<TacheDossier, 'adresse' | 'clientNom'>): string => [t.adresse, t.clientNom].filter(Boolean).join(' · ')

/** Opération en standby : ses tâches ne sont ni en retard, ni du jour, jusqu'à la reprise (spécification, section 3). */
export const estSuspendue = (t: Pick<TacheDossier, 'operationStatut'>): boolean => t.operationStatut === 'standby'

// ─── Échéance ─────────────────────────────────────────────────────────────────

const COURT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const COURT_AVEC_ANNEE = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** « mar. 29 déc. », avec l'année au-delà de dix mois. */
export function jourCourt(iso: string, jour: string): string {
  const loin = Math.abs(joursEntre(jour, iso)) > 300
  return premierDuMois((loin ? COURT_AVEC_ANNEE : COURT).format(new Date(`${iso}T12:00:00Z`)))
}

/** Dates du dossier dont une échéance peut dépendre, telles qu'on les dit. */
const REFERENCES: Record<string, string> = {
  date_compromis: 'le compromis',
  date_limite_pret: 'la limite de prêt',
  date_accord_pret: 'l’accord de prêt',
  date_acte: 'l’acte',
  date_debut_travaux: 'le début des travaux',
  date_fin_travaux_prevue: 'la fin des travaux',
  date_livraison_prevue: 'la livraison',
}
/** Départ des échéances « à partir de l'étape ». */
const DEPARTS: Record<Etape | 'client', string> = {
  client: 'la signature du contrat',
  sous_offre: 'la création de l’opération',
  offre_validee: 'l’offre validée',
  compromis: 'le compromis',
  acte_authentique: 'l’acte',
  travaux: 'le début des travaux',
  decoration: 'la fin des travaux',
  terminee: 'la fin de l’opération',
}

export interface DateTache {
  texte: string
  /** « retard » : en rouge ; « attente » : la date du dossier n'est pas encore saisie. */
  ton: 'retard' | 'normal' | 'attente'
}

type EcheanceTache = Pick<Tache, 'echeance' | 'echeanceRef' | 'echeanceJours'>

/**
 * Échéance d'une tâche à faire, comme on la dit : « hier », « retard de 3 j », « aujourd'hui », « demain »,
 * « mar. 29 déc. », ou ce qu'elle attend (« après l'accord de prêt »). null : aucune date. `suspendue` : opération en
 * standby, rien n'est en retard.
 */
export function dateTache(t: EcheanceTache, jour: string, suspendue = false): DateTache | null {
  if (!t.echeance) {
    const ref = t.echeanceRef ? REFERENCES[t.echeanceRef] : undefined
    if (!ref) return null
    const jours = t.echeanceJours ?? 0
    return { texte: `${jours > 0 ? 'après' : 'avant'} ${ref}`, ton: 'attente' }
  }
  const n = joursEntre(jour, t.echeance)
  if (suspendue) return { texte: jourCourt(t.echeance, jour), ton: 'normal' }
  if (n < -1) return { texte: `retard de\u00a0${-n}\u00a0j`, ton: 'retard' }
  if (n === -1) return { texte: 'hier', ton: 'retard' }
  if (n === 0) return { texte: 'aujourd’hui', ton: 'normal' }
  if (n === 1) return { texte: 'demain', ton: 'normal' }
  return { texte: jourCourt(t.echeance, jour), ton: 'normal' }
}

/** D'où vient une échéance qui suit le dossier : « 3 jours après le compromis » ; null quand elle ne suit rien. */
export function origineEcheance(t: EcheanceTache & Pick<Tache, 'echeanceAuto' | 'etape'>): string | null {
  if (!t.echeanceAuto || !t.echeanceRef) return null
  const ref = t.echeanceRef === 'date_etape' ? t.etape && DEPARTS[t.etape] : REFERENCES[t.echeanceRef]
  if (!ref) return null
  const n = t.echeanceJours ?? 0
  if (n === 0) return `le même jour que ${ref}`
  return `${Math.abs(n)} jour${Math.abs(n) > 1 ? 's' : ''} ${n > 0 ? 'après' : 'avant'} ${ref}`
}

export interface ChoixDate {
  libelle: string
  date: string
}

/** Dates en un appui : aujourd'hui, demain, et le lundi qui vient (celui d'après quand c'est demain). */
export function choixDeDates(jour: string): ChoixDate[] {
  const lundi = decalerJours(jour, 8 - new Date(`${jour}T12:00:00Z`).getUTCDay())   // getUTCDay : 0 le dimanche
  const n = Number(lundi.slice(8))
  return [
    { libelle: 'Aujourd’hui', date: jour },
    { libelle: 'Demain', date: decalerJours(jour, 1) },
    { libelle: `Lundi ${n === 1 ? '1er' : n}`, date: lundi },
  ]
}

// ─── Ordre et groupes ─────────────────────────────────────────────────────────

/** Les plus pressées d'abord, sans date en dernier ; à date égale, l'ordre de la liste puis l'ancienneté. */
export function trierTaches<T extends Tache>(taches: T[]): T[] {
  return [...taches].sort((a, b) =>
    (a.echeance ?? '9999').localeCompare(b.echeance ?? '9999') || a.ordre - b.ordre || a.creeLe.localeCompare(b.creeLe) || a.id.localeCompare(b.id))
}

/** « Dans les 7 jours », après aujourd'hui. */
export const JOURS_A_SUIVRE = 7

export interface TachesDuJour<T> {
  retard: T[]
  jour: T[]
  semaine: T[]
  /** Au-delà, sans date, ou en standby. */
  plusTard: T[]
}

/** Tâches à faire, rangées pour la journée. */
export function tachesDuJour<T extends TacheDossier>(taches: T[], jour: string): TachesDuJour<T> {
  const g: TachesDuJour<T> = { retard: [], jour: [], semaine: [], plusTard: [] }
  for (const t of trierTaches(taches)) {
    const n = t.echeance && !estSuspendue(t) ? joursEntre(jour, t.echeance) : null
    g[n === null || n > JOURS_A_SUIVRE ? 'plusTard' : n < 0 ? 'retard' : n === 0 ? 'jour' : 'semaine'].push(t)
  }
  return g
}

/** Ce que la pastille du menu compte : en retard ou du jour. */
export function nombreAujourdhui(taches: TacheDossier[], jour: string): number {
  return taches.filter((t) => t.statut === 'a_faire' && !estSuspendue(t) && t.echeance !== null && t.echeance <= jour).length
}

export interface TachesOperation {
  /** Étape en cours, et tâches libres. */
  aFaire: Tache[]
  /** Encore à faire à une autre étape, dans l'ordre du dossier. */
  autres: { etape: Etape; taches: Tache[] }[]
  /** Faites ou sans objet, les dernières traitées d'abord. */
  traitees: Tache[]
}

/** Tâches d'une opération à son étape en cours. `client` compris : une tâche du client n'a pas d'étape d'opération. */
export function tachesOperation(taches: Tache[], etape: Etape): TachesOperation {
  const ouvertes = trierTaches(taches.filter((t) => t.statut === 'a_faire'))
  const ailleurs = (t: Tache) => t.etape !== null && t.etape !== 'client' && t.etape !== etape
  return {
    aFaire: ouvertes.filter((t) => !ailleurs(t)),
    autres: ETAPES.filter((e) => e !== etape)
      .map((e) => ({ etape: e, taches: ouvertes.filter((t) => t.etape === e) }))
      .filter((g) => g.taches.length > 0)
      .sort((a, b) => rangEtape(a.etape) - rangEtape(b.etape)),
    traitees: taches.filter((t) => t.statut !== 'a_faire')
      .sort((a, b) => (b.traiteeLe ?? '').localeCompare(a.traiteeLe ?? '') || a.ordre - b.ordre),
  }
}

// ─── Équipe ───────────────────────────────────────────────────────────────────

export interface ChargePersonne {
  /** null : à attribuer (personne, ou un compte qui n'est plus actif). */
  compte: Compte | null
  groupes: TachesDuJour<TacheDossier>
}

/** Une ligne par personne qui a des tâches à faire : « à attribuer » d'abord, puis qui a le plus de retard. */
export function tachesParPersonne(taches: TacheDossier[], comptes: Compte[], jour: string): ChargePersonne[] {
  const parId = new Map<string | null, TacheDossier[]>()
  for (const t of taches) {
    if (t.statut !== 'a_faire') continue
    const cle = comptes.find((c) => c.id === t.assigneId && c.actif)?.id ?? null
    parId.set(cle, [...(parId.get(cle) ?? []), t])
  }
  return [...parId].map(([id, liste]) => ({ compte: comptes.find((c) => c.id === id) ?? null, groupes: tachesDuJour(liste, jour) }))
    .sort((a, b) => Number(!!a.compte) - Number(!!b.compte)
      || b.groupes.retard.length - a.groupes.retard.length
      || b.groupes.jour.length - a.groupes.jour.length
      || b.groupes.semaine.length - a.groupes.semaine.length
      || (a.compte?.nom ?? '').localeCompare(b.compte?.nom ?? '', 'fr'))
}

// ─── « En faire une tâche » ───────────────────────────────────────────────────

const TITRE_MAX = 120

/**
 * Tâche proposée d'après un commentaire : sa première ligne sans la mention du début, pour la première personne
 * mentionnée. Le texte entier passe en détail quand le titre n'en dit qu'une partie.
 */
export function tacheDepuisCommentaire(contenu: string, comptes: CompteMention[]): { titre: string; description: string; assigneId: string | null } {
  const morceaux = morceauxCommentaire(contenu, comptes)
  const assigneId = morceaux.find((m) => m.type === 'mention' && comptes.some((c) => c.id === m.id && c.actif))
  let debut = true
  const texte = morceaux.map((m) => {
    if (debut && m.type === 'mention') return ''
    if (m.type === 'texte' && m.texte.trim() === '' && debut) return ''
    debut = false
    return m.type === 'mention' ? m.nom : m.texte
  }).join('').replace(/^[\s,:;.-]+/, '').trim()
  const ligne = (texte.split(/\n/).find((l) => l.trim()) ?? '').replace(/\s+/g, ' ').trim()
  const coupe = ligne.length > TITRE_MAX ? `${ligne.slice(0, TITRE_MAX).replace(/\s+\S*$/, '')}…` : ligne
  const titre = coupe.charAt(0).toUpperCase() + coupe.slice(1)
  return {
    titre,
    description: coupe === texte ? '' : texte.slice(0, LIMITES_TACHE.description),
    assigneId: assigneId?.type === 'mention' ? assigneId.id : null,
  }
}

// ─── Aide d'une tâche ─────────────────────────────────────────────────────────

export type BlocAide = { type: 'texte'; texte: string } | { type: 'liste'; points: { titre: string | null; texte: string }[] }

/** Aide mise en forme : les lignes « 1. Prêt : … » deviennent une liste, leur début en gras ; le reste se lit tel quel. */
export function blocsAide(texte: string): BlocAide[] {
  const blocs: BlocAide[] = []
  for (const ligne of texte.split('\n')) {
    const point = /^\d+\.\s+(?:([^:]{1,40}) : )?(.+)$/.exec(ligne)
    const dernier = blocs[blocs.length - 1]
    if (point) {
      const p = { titre: point[1] ?? null, texte: point[2] }
      if (dernier?.type === 'liste') dernier.points.push(p)
      else blocs.push({ type: 'liste', points: [p] })
    } else if (dernier?.type === 'texte') dernier.texte += `\n${ligne}`
    else if (ligne.trim()) blocs.push({ type: 'texte', texte: ligne })
  }
  return blocs
}
