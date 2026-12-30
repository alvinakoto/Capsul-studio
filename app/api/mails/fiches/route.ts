import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { FICHE_CRITERES, nomFiche } from '@/lib/data/mails'
import { chargerFiche, rendreFiche } from '@/lib/pdf/genererFiche'
import { allegerFiche, estAllegement } from '@/lib/serveur/allegerFiche'
import { vientDeStudio } from '@/lib/serveur/appelStudio'
import { preparerPdf } from '@/lib/serveur/deposerDocument'
import { modeMails } from '@/lib/serveur/modeMails'
import { sessionMail } from '@/lib/serveur/sessionMail'

// Prépare une fiche d'analyse à joindre à un mail (v2, sprint 5, étape 3) : le même document que « Fiche commerciale », photos
// réduites. Elle attend dans les documents, visible de la personne seulement (aperçu avant l'envoi), et n'y reste que si le
// mail part. La fiche de critères vierge (FICHE_CRITERES) suit le même chemin. Tout se lit et s'écrit avec les droits de la personne connectée.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const FORMULAIRE = path.join(process.cwd(), 'lib', 'pdf', 'formulaires', 'fiche-de-criteres.pdf')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const refus = (code: string, status: number) => Response.json({ code }, { status })

export async function POST(request: Request) {
  if (modeMails() === 'absent') return refus('mails_eteints', 409)
  if (!vientDeStudio(request)) return refus('refus', 403)
  const d = await request.json().catch(() => null) as { clientId?: unknown; operationId?: unknown; ficheId?: unknown; allegement?: unknown; rang?: unknown } | null
  const { clientId, operationId, ficheId, allegement, rang } = d ?? {}
  if (typeof clientId !== 'string' || !UUID.test(clientId) || typeof ficheId !== 'string' || !(UUID.test(ficheId) || ficheId === FICHE_CRITERES.cle) || !estAllegement(allegement)
    || !(operationId === null || (typeof operationId === 'string' && UUID.test(operationId)))) return refus('refus', 400)
  try {
    const session = await sessionMail(request)
    if ('refus' in session) return refus(session.refus, 401)
    const { supabase } = session
    if (ficheId === FICHE_CRITERES.cle) {
      const pdf = await readFile(FORMULAIRE)
      const depose = await preparerPdf(supabase, { clientId, operationId }, { nom: `${FICHE_CRITERES.nom}.pdf`, categorie: 'autre', pdf, fiche: { id: null, version: FICHE_CRITERES.version } })
      return Response.json({ id: depose.id, taille: pdf.length, version: FICHE_CRITERES.version })
    }
    const fiche = await chargerFiche(supabase, ficheId)
    if (!fiche) return refus('fiche_introuvable', 404)
    if (fiche.clientId !== clientId) return refus('fiche_d_un_autre_client', 409)
    const pdf = await rendreFiche(await allegerFiche(fiche.data, allegement))
    const { adresse, name } = fiche.data.project
    const depose = await preparerPdf(supabase, { clientId, operationId }, {
      nom: nomFiche(adresse ?? name, typeof rang === 'number' ? rang : 1), categorie: 'fiche_projet', pdf, fiche: { id: ficheId, version: fiche.version },
    })
    return Response.json({ id: depose.id, taille: pdf.length, version: fiche.version })
  } catch (err) {
    console.error('[mails] fiche non préparée :', err instanceof Error ? err.message : err)
    return refus('fiche_impossible', 500)
  }
}
