import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from './client'
import { compterClientsATraiter } from './clients'
import type { PointDeLaSemaine } from '@/lib/data/mailDuMatin'

// Mail du matin (v2, sprint 4) : ce que lisent la route qui l'envoie (clé de service) et son aperçu sur la page
// Notifications (compte connecté). Schéma : *_v2_rappels.sql.

/** Partie des admins, le lundi. */
export async function lirePointDeLaSemaine(supabase: SupabaseClient = createClient()): Promise<PointDeLaSemaine> {
  const [clients, { data, error }] = await Promise.all([compterClientsATraiter(supabase), supabase.rpc('pannes_du_matin')])
  if (error) throw error
  // mails_clients : absent d'une base où v2_mails n'est pas encore appliquée
  const pannes = (data as { mails_en_echec: number; incidents: number; mails_clients?: number }[])[0]
  return {
    clientsSansCharge: clients.sansCharge, clientsACompleter: clients.aCompleter,
    mailsEnEchec: pannes?.mails_en_echec ?? 0, mailsClients: pannes?.mails_clients ?? 0, incidents: pannes?.incidents ?? 0,
  }
}

/** Le mien, aujourd'hui : son heure d'envoi, ou `vide` s'il n'y avait rien à dire ; null : pas encore passé. */
export async function monMailDuMatin(): Promise<{ le: string; vide: boolean } | null> {
  const { data, error } = await createClient().rpc('mon_resume')
  if (error) throw error
  const ligne = (data as { envoye_le: string; vide: boolean }[])[0]
  return ligne ? { le: ligne.envoye_le, vide: ligne.vide } : null
}
