import { SIGNATURE_ENVOI_MAX } from '@/lib/data/signature'
import { vientDeStudio } from '@/lib/serveur/appelStudio'
import { refaireSignature } from '@/lib/serveur/imageSignature'
import { modeMails } from '@/lib/serveur/modeMails'
import { sessionMail } from '@/lib/serveur/sessionMail'

// Signature des mails de la personne connectée (v2, sprint 5, étape 3) : l'image qu'elle choisit, refaite
// (lib/serveur/imageSignature.ts), puis gardée avec ses droits (table signatures_mails).

export const dynamic = 'force-dynamic'

const refus = (code: string, status: number) => Response.json({ code }, { status })

export async function POST(request: Request) {
  if (modeMails() === 'absent') return refus('mails_eteints', 409)
  if (!vientDeStudio(request, 'image/')) return refus('refus', 403)
  if (Number(request.headers.get('content-length')) > SIGNATURE_ENVOI_MAX) return refus('image_trop_lourde', 413)
  try {
    const session = await sessionMail(request)
    if ('refus' in session) return refus(session.refus, 401)
    const recu = Buffer.from(await request.arrayBuffer())
    if (recu.length === 0 || recu.length > SIGNATURE_ENVOI_MAX) return refus('image_trop_lourde', 413)
    const image = await refaireSignature(recu)
    if (!image) return refus('image_illisible', 415)
    const { error } = await session.supabase.from('signatures_mails').upsert({ user_id: session.id, type_mime: image.type, contenu: image.contenu, largeur: image.largeur, hauteur: image.hauteur })
    if (error) throw new Error(error.message)
    return Response.json(image)
  } catch (err) {
    console.error('[mails] signature non gardée :', err instanceof Error ? err.message : err)
    return refus('refus', 500)
  }
}
