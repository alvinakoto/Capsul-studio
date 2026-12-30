import type { EtatEnvoi } from '@/lib/data/mails'
import { envoyerMail, lireDemande } from '@/lib/serveur/envoyerMail'
import { vientDeStudio } from '@/lib/serveur/appelStudio'
import { modeMails, preuveVercel } from '@/lib/serveur/modeMails'
import { sessionMail } from '@/lib/serveur/sessionMail'

// Envoyer un mail à un client depuis la boîte Outlook de la personne connectée (v2, sprint 5, étape 3). Répond un EtatEnvoi :
// l'écran garde le texte et dit quoi faire. Réponse perdue en route, ou erreur imprévue (500 sans corps) : l'écran demande à la
// base, par la clé du mail, où il en est (lib/supabase/mails.ts).

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const refus = (code: string, status: number) => Response.json({ id: null, statut: 'echec', code, simule: false } satisfies EtatEnvoi, { status })

export async function POST(request: Request) {
  const mode = modeMails()
  if (mode === 'absent') return refus('mails_eteints', 409)
  if (!vientDeStudio(request)) return refus('refus', 403)
  const demande = lireDemande(await request.json().catch(() => null))
  if (!demande) return refus('refus', 400)
  // Page ouverte avant un changement de réglage : elle annonce un essai alors que le client recevrait le mail, ou l'inverse
  if (demande.mode !== mode) return refus('mode_change', 409)
  try {
    const session = await sessionMail(request)
    if ('refus' in session) return refus(session.refus, 401)
    const reponse = await envoyerMail({ supabase: session.supabase, utilisateur: session.id, mode, preuve: preuveVercel(request.headers), demande })
    return Response.json(reponse)
  } catch (err) {
    console.error('[mails] envoi interrompu :', err instanceof Error ? err.message : err)
    return new Response(null, { status: 500 })
  }
}
