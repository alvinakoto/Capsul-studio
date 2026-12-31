import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { listerTachesParId } from '@/lib/supabase/taches'
import { PAGE_FIL } from '@/lib/data/fil'
import { tachesCitees, type NotificationATexte, type OperationRappelee } from '@/lib/data/notifications'
import type { DateOperation, Etape, StatutOperation } from '@/lib/data/suivi'
import type { TacheDossier } from '@/lib/data/taches'

// Notifications du compte connecté (v2, sprint 3, spécification section 6). La RLS ne montre à chacun que les
// siennes (notifications_lire) et ne lui laisse que la date de lecture (notifications_marquer_lue, droit de
// colonne lue_le, heure posée par la base ; remise à vide : non lue, depuis v2_alertes). Chacune est rendue avec ce dont
// elle parle, tel que c'est maintenant (completer). Textes : lib/data/notifications.ts.

export interface Notification extends NotificationATexte {
  id: number
  destinataireId: string
  lien: string
  lueLe: string | null
  creeLe: string
  emailMode: string
  emailEnvoyeLe: string | null
  clientId: string | null
  operationId: string | null
  activiteId: number | null
  /** Texte du commentaire (mention, commentaire), s'il n'a pas été retiré ; affiché par extraitCommentaire(). */
  contenu: string | null
}

interface LigneNotification {
  id: number
  destinataire_id: string
  type: string
  donnees: Record<string, unknown> | null
  lien: string
  lue_le: string | null
  created_at: string
  email_mode: string
  email_envoye_le: string | null
  client_id: string | null
  operation_id: string | null
  tache_id: string | null
  activite_id: number | null
  clients: { nom: string } | null
  operations: { adresse: string } | null
  activites: { contenu: string | null; supprime_le: string | null } | null
}

const COLONNES = 'id, destinataire_id, type, donnees, lien, lue_le, created_at, email_mode, email_envoye_le, client_id, operation_id, tache_id, activite_id, '
  + 'clients(nom), operations(adresse), activites(contenu, supprime_le)'

const ligneVersNotification = (l: LigneNotification): Notification => ({
  id: l.id,
  destinataireId: l.destinataire_id,
  type: l.type,
  // Une tâche confiée avant v2_alertes ne porte son identifiant que dans sa colonne
  donnees: { ...(l.tache_id ? { taches: [l.tache_id] } : {}), ...l.donnees },
  lien: l.lien,
  lueLe: l.lue_le,
  creeLe: l.created_at,
  emailMode: l.email_mode,
  emailEnvoyeLe: l.email_envoye_le,
  clientId: l.client_id,
  operationId: l.operation_id,
  activiteId: l.activite_id,
  clientNom: l.clients?.nom ?? null,
  operationAdresse: l.operations?.adresse ?? null,
  contenu: l.activites && !l.activites.supprime_le ? l.activites.contenu : null,
})

type AComplementer = Pick<Notification, 'type' | 'donnees' | 'operationId'>
const DATES_RAPPELEES = ['date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret', 'date_acte_prevue', 'date_acte',
  'date_debut_travaux', 'date_livraison_prevue', 'date_livraison'] as const satisfies readonly DateOperation[]
type LigneRappelee = { id: string; etape: string; statut: string; charge_id: string | null } & Record<(typeof DATES_RAPPELEES)[number], string | null>

/**
 * Notifications avec ce dont elles parlent, tel que c'est maintenant : leurs tâches, et l'opération d'une échéance. Si la
 * lecture échoue, elles sont rendues telles quelles : une phrase moins précise vaut mieux qu'une liste vide.
 */
export async function completer<T extends AComplementer>(
  notifications: T[], supabase: SupabaseClient = createClient(),
): Promise<(T & Pick<NotificationATexte, 'taches' | 'operation'>)[]> {
  const idsTaches = [...new Set(notifications.flatMap((n) => tachesCitees(n.donnees)))]
  const idsOperations = [...new Set(notifications.flatMap((n) => (n.type === 'echeance' && n.operationId ? [n.operationId] : [])))]
  if (idsTaches.length + idsOperations.length === 0) return notifications
  try {
    const [taches, operations] = await Promise.all([
      idsTaches.length > 0 ? listerTachesParId(idsTaches, supabase) : [],
      idsOperations.length > 0 ? listerOperationsRappelees(idsOperations, supabase) : [],
    ])
    const parId = new Map(taches.map((t) => [t.id, t]))
    const operationParId = new Map(operations)
    return notifications.map((n) => ({
      ...n,
      taches: tachesCitees(n.donnees).map((id) => parId.get(id)).filter((t): t is TacheDossier => !!t),
      operation: n.type === 'echeance' && n.operationId ? operationParId.get(n.operationId) ?? null : null,
    }))
  } catch (err) {
    console.error('Lecture de ce que citent les notifications échouée :', err)
    return notifications
  }
}

async function listerOperationsRappelees(ids: string[], supabase: SupabaseClient): Promise<[string, OperationRappelee][]> {
  const { data, error } = await supabase.from('operations').select(`id, etape, statut, charge_id, ${DATES_RAPPELEES.join(', ')}`).in('id', ids)
  if (error) throw error
  return (data as unknown as LigneRappelee[]).map(({ id, etape, statut, charge_id, ...dates }) =>
    [id, { etape: etape as Etape, statut: statut as StatutOperation, chargeId: charge_id, dates }])
}

const lues = (data: unknown): Promise<Notification[]> => completer((data as LigneNotification[]).map(ligneVersNotification))

/** Une notification qui vient d'arriver (message à l'écran) ; null : retirée entre-temps. */
export async function lireNotification(id: number): Promise<Notification | null> {
  const { data, error } = await createClient().from('notifications').select(COLONNES).eq('id', id)
  if (error) throw error
  return (await lues(data))[0] ?? null
}

/** Ce qui attend une réponse : ses mentions non lues, montrées en tête (les plus récentes d'abord). */
export async function listerMentionsNonLues(): Promise<Notification[]> {
  const { data, error } = await createClient().from('notifications').select(COLONNES).eq('type', 'mention').is('lue_le', null)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_FIL)
  if (error) throw error
  return lues(data)
}

/** Ses notifications, de la plus récente à la plus ancienne, par pages de 30 (après `avant`) : toutes, ou les non lues. */
export async function listerNotifications(nonLues: boolean, avant?: { creeLe: string; id: number }): Promise<Notification[]> {
  let requete = createClient().from('notifications').select(COLONNES)
  if (nonLues) requete = requete.is('lue_le', null)
  if (avant) {
    const heure = `"${avant.creeLe.replace(/"/g, '')}"`
    requete = requete.or(`created_at.lt.${heure},and(created_at.eq.${heure},id.lt.${Math.trunc(avant.id)})`)
  }
  const { data, error } = await requete.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_FIL)
  if (error) throw error
  return lues(data)
}

/** Nombre de notifications non lues. */
export async function compterNonLues(): Promise<number> {
  const { count, error } = await createClient().from('notifications').select('id', { count: 'exact', head: true }).is('lue_le', null)
  if (error) throw error
  return count ?? 0
}

/** Nombre de mentions pas encore lues : ce qui attend une réponse. */
export async function compterMentions(): Promise<number> {
  const { count, error } = await createClient().from('notifications').select('id', { count: 'exact', head: true })
    .eq('type', 'mention').is('lue_le', null)
  if (error) throw error
  return count ?? 0
}

/** Ouvrir une notification la marque lue (heure posée par la base ; déjà lue, rien ne change). */
export async function marquerLue(id: number): Promise<void> {
  const { error } = await createClient().from('notifications').update({ lue_le: new Date().toISOString() }).eq('id', id).is('lue_le', null)
  if (error) throw error
}

/** « Marquer comme non lue ». Sans v2_alertes, la base garde la date de lecture sans rien dire : on la relit. */
export async function marquerNonLue(id: number): Promise<void> {
  const { data, error } = await createClient().from('notifications').update({ lue_le: null }).eq('id', id).select('lue_le')
  if (error) throw error
  if ((data as { lue_le: string | null }[]).some((l) => l.lue_le)) throw new Error('notification_restee_lue')
}

/** « Tout marquer comme lu ». */
export async function toutMarquerLu(): Promise<void> {
  const { error } = await createClient().from('notifications').update({ lue_le: new Date().toISOString() }).is('lue_le', null)
  if (error) throw error
}

/** Incident des tâches planifiées (admins, public.etat_planification). */
export interface Incident {
  survenuLe: string
  statut: number | null
  detail: string
}

/** Incidents des 7 derniers jours, du plus récent au plus ancien ; refusé (42501) à qui n'est pas admin. */
export async function etatPlanification(): Promise<Incident[]> {
  const { data, error } = await createClient().rpc('etat_planification')
  if (error) throw error
  return ((data ?? []) as { survenu_le: string; statut: number | null; detail: string }[])
    .map((l) => ({ survenuLe: l.survenu_le, statut: l.statut, detail: l.detail }))
    .sort((a, b) => Date.parse(b.survenuLe) - Date.parse(a.survenuLe))
}

/** Incidents à signaler par le bandeau rouge : moins de 24 heures. */
export function incidentsRecents(incidents: Incident[], maintenant = Date.now()): Incident[] {
  return incidents.filter((i) => maintenant - Date.parse(i.survenuLe) < 24 * 3600 * 1000)
}

/** Studio en production (studio.capsul-france.com) : les mails partent vraiment ; ailleurs, ils sont simulés. */
export function mailsReels(hote: string): boolean {
  return hote === 'studio.capsul-france.com'
}
