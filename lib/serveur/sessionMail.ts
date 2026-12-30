import 'server-only'
import { ENTETE_COMPTE } from '@/lib/data/mails'
import { createClient } from '@/lib/supabase/server'

type Client = Awaited<ReturnType<typeof createClient>>

/**
 * Session de la personne dont la fenêtre est ouverte. Deux comptes peuvent se suivre dans le même navigateur : une fenêtre
 * restée ouverte dans un autre onglet enverrait sinon le mail de l'un depuis la boîte de l'autre.
 */
export async function sessionMail(request: Request): Promise<{ supabase: Client; id: string } | { refus: 'session_perdue' | 'autre_compte' }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { refus: 'session_perdue' }
  return request.headers.get(ENTETE_COMPTE) === user.id ? { supabase, id: user.id } : { refus: 'autre_compte' }
}
