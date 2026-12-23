import { createClient } from '@/lib/supabase/client'
import { PAGE_FIL } from '@/lib/data/fil'

// Notifications du compte connecté (v2, sprint 3, spécification section 6). La RLS ne montre à chacun que les
// siennes (notifications_lire) et ne lui laisse que la date de lecture (notifications_marquer_lue, droit de
// colonne lue_le, heure posée par la base). Textes : lib/data/notifications.ts.

export interface Notification {
  id: number
  type: string
  donnees: Record<string, unknown>
  lien: string
  lueLe: string | null
  creeLe: string
  emailMode: string
  emailEnvoyeLe: string | null
  clientId: string | null
  operationId: string | null
  activiteId: number | null
  clientNom: string | null
  operationAdresse: string | null
  /** Texte du commentaire (mention, commentaire), s'il n'a pas été retiré ; affiché par extraitCommentaire(). */
  contenu: string | null
}

interface LigneNotification {
  id: number
  type: string
  donnees: Record<string, unknown> | null
  lien: string
  lue_le: string | null
  created_at: string
  email_mode: string
  email_envoye_le: string | null
  client_id: string | null
  operation_id: string | null
  activite_id: number | null
  clients: { nom: string } | null
  operations: { adresse: string } | null
  activites: { contenu: string | null; supprime_le: string | null } | null
}

const COLONNES = 'id, type, donnees, lien, lue_le, created_at, email_mode, email_envoye_le, client_id, operation_id, activite_id, '
  + 'clients(nom), operations(adresse), activites(contenu, supprime_le)'

const ligneVersNotification = (l: LigneNotification): Notification => ({
  id: l.id,
  type: l.type,
  donnees: l.donnees ?? {},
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

/** Ce qui attend une réponse : ses mentions non lues, montrées en tête (les plus récentes d'abord). */
export async function listerMentionsNonLues(): Promise<Notification[]> {
  const { data, error } = await createClient().from('notifications').select(COLONNES).eq('type', 'mention').is('lue_le', null)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_FIL)
  if (error) throw error
  return (data as unknown as LigneNotification[]).map(ligneVersNotification)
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
  return (data as unknown as LigneNotification[]).map(ligneVersNotification)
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
