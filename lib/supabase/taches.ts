import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from './client'
import type { Compte } from './charge'
import { lireErreur } from './clients'
import { EcritureRefusee, ecritureVerifiee } from './ecriture'
import { messageErreurOperation } from './operations'
import { LIMITES_TACHE, type RoleTache, type StatutTache, type Tache, type TacheDossier } from '@/lib/data/taches'
import type { Etape, RolePartenaireOperation, StatutOperation } from '@/lib/data/suivi'

// Tâches (v2, sprint 4) : lecture et écriture, sur le modèle de lib/supabase/operations.ts. Schéma : *_v2_squelette.sql ;
// création, échéances, droits et préparation d'un dossier déjà ouvert : *_v2_taches.sql.
//
// Droits (option 2) : tout membre actif lit les tâches et en crée sur un dossier qu'il voit ; une tâche se modifie par
// son responsable, son auteur, ceux qui peuvent modifier le dossier et les admins. Une tâche de la liste ne se supprime
// pas ; une tâche libre, par son auteur ou un admin. Qui l'a faite et quand, les notifications : posés par la base.

interface LigneTache {
  id: string
  client_id: string
  operation_id: string | null
  modele_id: string | null
  etape: string | null
  titre: string
  description: string | null
  role_cible: string | null
  assigne_id: string | null
  echeance: string | null
  echeance_ref: string | null
  echeance_jours: number | null
  echeance_auto: boolean
  statut: string
  traitee_le: string | null
  traitee_par: string | null
  activite_source_id: number | null
  ordre: number
  created_by: string | null
  created_at: string
  modeles_taches: { role_partenaire: string | null } | null
}

const COLONNES = 'id, client_id, operation_id, modele_id, etape, titre, description, role_cible, assigne_id, echeance, echeance_ref, '
  + 'echeance_jours, echeance_auto, statut, traitee_le, traitee_par, activite_source_id, ordre, created_by, created_at, modeles_taches(role_partenaire)'

const ligneVersTache = (l: LigneTache): Tache => ({
  id: l.id,
  clientId: l.client_id,
  operationId: l.operation_id,
  modeleId: l.modele_id,
  etape: l.etape as Etape | 'client' | null,
  titre: l.titre,
  description: l.description,
  roleCible: l.role_cible as RoleTache | null,
  rolePartenaire: (l.modeles_taches?.role_partenaire ?? null) as RolePartenaireOperation | null,
  assigneId: l.assigne_id,
  echeance: l.echeance,
  echeanceRef: l.echeance_ref,
  echeanceJours: l.echeance_jours,
  echeanceAuto: l.echeance_auto,
  statut: l.statut as StatutTache,
  traiteeLe: l.traitee_le,
  traiteePar: l.traitee_par,
  activiteSourceId: l.activite_source_id,
  ordre: l.ordre,
  creePar: l.created_by,
  creeLe: l.created_at,
})

// ─── Droits, tels que la base les applique ────────────────────────────────────

/** Prévision de la policy taches_modifier. `peutModifierDossier` : peutModifierOperation ou peutModifierClient. */
export function peutModifierTache(t: Pick<Tache, 'assigneId' | 'creePar'>, moi: Compte | null, peutModifierDossier: boolean): boolean {
  return !!moi?.actif && (peutModifierDossier || t.assigneId === moi.id || t.creePar === moi.id)
}

/** Prévision de la policy taches_supprimer : une tâche libre, par son auteur ou un admin. */
export function peutSupprimerTache(t: Pick<Tache, 'modeleId' | 'creePar'>, moi: Compte | null): boolean {
  return !!moi?.actif && t.modeleId === null && (t.creePar === moi.id || moi.admin)
}

// ─── Lecture ──────────────────────────────────────────────────────────────────

/** Toutes les tâches d'une opération, faites comprises. */
export async function listerTachesOperation(operationId: string): Promise<Tache[]> {
  const { data, error } = await createClient().from('taches').select(COLONNES).eq('operation_id', operationId).order('ordre')
  if (error) throw error
  return (data as unknown as LigneTache[]).map(ligneVersTache)
}

/** Tâches du client lui-même (sans opération), faites comprises. */
export async function listerTachesClient(clientId: string): Promise<Tache[]> {
  const { data, error } = await createClient().from('taches').select(COLONNES).eq('client_id', clientId).is('operation_id', null).order('ordre')
  if (error) throw error
  return (data as unknown as LigneTache[]).map(ligneVersTache)
}

type LigneTacheDossier = LigneTache & { clients: { nom: string } | null; operations: { adresse: string; statut: string } | null }

const COLONNES_DOSSIER = `${COLONNES}, clients(nom), operations(adresse, statut)`

const ligneVersTacheDossier = (l: LigneTacheDossier): TacheDossier => ({
  ...ligneVersTache(l), clientNom: l.clients?.nom ?? '', adresse: l.operations?.adresse ?? null,
  operationStatut: (l.operations?.statut ?? null) as StatutOperation | null,
})

const PAGE = 1000

/** Tâches à faire, avec leur dossier : celles d'une personne, ou de toute l'équipe (`null`). */
export async function listerTachesAFaire(assigneId: string | null, supabase: SupabaseClient = createClient()): Promise<TacheDossier[]> {
  const lignes: LigneTacheDossier[] = []
  for (let page = 0; ; page++) {
    let requete = supabase.from('taches').select(COLONNES_DOSSIER).eq('statut', 'a_faire')
    if (assigneId) requete = requete.eq('assigne_id', assigneId)
    const { data, error } = await requete.order('echeance', { ascending: true, nullsFirst: false }).order('id').range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    lignes.push(...(data as unknown as LigneTacheDossier[]))
    if (data.length < PAGE) break
  }
  return lignes.map(ligneVersTacheDossier)
}

/** Des tâches précises, faites comprises, avec leur dossier : celles dont parlent des notifications. */
export async function listerTachesParId(ids: string[], supabase: SupabaseClient = createClient()): Promise<TacheDossier[]> {
  const { data, error } = await supabase.from('taches').select(COLONNES_DOSSIER).in('id', ids)
  if (error) throw error
  return (data as unknown as LigneTacheDossier[]).map(ligneVersTacheDossier)
}

/** Une tâche que l'étape en cours créerait (préparation d'un dossier déjà ouvert). */
export interface TacheProposee {
  modeleId: string
  titre: string
  aide: string | null
  assigneId: string | null
  echeance: string | null
}

/** Liste de l'étape en cours, avant de la créer. */
export async function lireModelesEtape(operationId: string): Promise<TacheProposee[]> {
  const { data, error } = await createClient().rpc('modeles_etape', { p_op: operationId })
  if (error) throw error
  return (data as { modele_id: string; titre: string; aide: string | null; assigne_id: string | null; echeance: string | null }[])
    .map((l) => ({ modeleId: l.modele_id, titre: l.titre, aide: l.aide, assigneId: l.assigne_id, echeance: l.echeance }))
}

// ─── Écriture ─────────────────────────────────────────────────────────────────

// La pastille du menu et « Aujourd'hui » se relisent après chaque écriture d'une tâche, d'où qu'elle vienne
const abonnes = new Set<() => void>()
const prevenir = () => abonnes.forEach((f) => f())

/** Appelle `f` après chaque écriture d'une tâche ; rend de quoi se désabonner. */
export function surTachesModifiees(f: () => void): () => void {
  abonnes.add(f)
  return () => { abonnes.delete(f) }
}

const REFUS = 'Modification refusée : seuls le responsable de la tâche, son auteur, ceux qui interviennent sur le dossier et les admins la modifient. Rechargez la page.'

export interface NouvelleTache {
  clientId: string
  operationId: string | null
  titre: string
  description: string
  assigneId: string | null
  echeance: string | null
  /** Commentaire d'où elle vient. */
  activiteSourceId?: number | null
}

/** Crée une tâche libre ; la base prévient son responsable, et note dans le fil celle qui vient d'un commentaire. */
export async function creerTache(n: NouvelleTache): Promise<Tache> {
  const [ligne] = await ecritureVerifiee(
    createClient().from('taches').insert({
      client_id: n.clientId, operation_id: n.operationId, titre: n.titre.trim(), description: n.description.trim() || null,
      assigne_id: n.assigneId, echeance: n.echeance, activite_source_id: n.activiteSourceId ?? null,
    }).select(COLONNES),
    REFUS,
  )
  prevenir()
  return ligneVersTache(ligne as unknown as LigneTache)
}

/** Colonnes modifiables d'une tâche, telles que la base les nomme. */
export type ColonnesTache = Partial<{ titre: string; description: string | null; assigne_id: string | null; echeance: string | null; statut: StatutTache }>

/** Modifie des tâches (une, ou toutes celles qu'on passe sans objet d'un coup) et les rend telles que la base les a enregistrées. */
export async function modifierTaches(ids: string[], colonnes: ColonnesTache): Promise<Tache[]> {
  if (ids.length === 0) return []
  const lignes = await ecritureVerifiee(createClient().from('taches').update(colonnes).in('id', ids).select(COLONNES), REFUS)
  prevenir()
  return (lignes as unknown as LigneTache[]).map(ligneVersTache)
}

export async function supprimerTache(id: string): Promise<void> {
  await ecritureVerifiee(createClient().from('taches').delete().eq('id', id).select('id'), 'Suppression refusée : seuls son auteur et les admins suppriment une tâche. Rechargez la page.')
  prevenir()
}

/** Dossier déjà ouvert : crée les tâches de l'étape en cours, celles de `faites` déjà faites ; rend le nombre qui reste. */
export async function preparerTaches(operationId: string, faites: string[]): Promise<number> {
  const { data, error } = await createClient().rpc('preparer_taches_etape', { p_op: operationId, p_faites: faites })
  if (error) throw error
  prevenir()
  return data as number
}

// ─── Traduction des erreurs ───────────────────────────────────────────────────

const ERREURS: Record<string, string> = {
  compte_inactif: 'Cette personne n’a plus de compte actif : choisissez quelqu’un d’autre.',
  taches_deja_preparees: 'Les tâches de cette étape viennent d’être préparées par quelqu’un d’autre. Rechargez la page.',
  operation_fermee: 'Cette opération est terminée ou abandonnée : il n’y a plus de tâches à préparer.',
  operation_introuvable: 'Cette opération n’existe plus. Rechargez la page.',
  acces_refuse: 'Seuls ceux qui interviennent sur ce dossier et les admins préparent ses tâches. Rejoignez l’opération d’abord.',
}

/** Erreur levée par ce module (ou par la base) → message en français pour l'écran. */
export function messageErreurTache(err: unknown): string {
  if (err instanceof EcritureRefusee) return err.message
  const { code, message } = lireErreur(err)
  if (ERREURS[message.trim()]) return ERREURS[message.trim()]
  if (code === '23514') {
    return message.includes('description')
      ? `Le détail fait au plus ${LIMITES_TACHE.description} caractères.` : `La tâche fait de 1 à ${LIMITES_TACHE.titre} caractères.`
  }
  if (code === '42501') return REFUS
  return messageErreurOperation(err)
}
