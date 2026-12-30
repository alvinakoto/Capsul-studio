import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Client « clé de service » (SUPABASE_SERVICE_ROLE_KEY, variable serveur, jamais NEXT_PUBLIC) : la RLS ne
// s'applique pas à lui. Réservé aux routes /api/cron/* (spécification v2, section 6), appelées par les tâches
// planifiées de la base avec le secret CRON_SECRET, et à la note du résultat d'un mail (lib/serveur/envoyerMail.ts), que
// la personne ne doit pas pouvoir écrire elle-même. Jamais importé par une page ou un composant : 'server-only' fait
// échouer la construction si cela arrive.

export function clientService(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !cle) throw new Error('Variable NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY absente.')
  return createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}
