import { suiviActif } from '@/lib/drapeauSuivi'
import { genererFichePdf } from '@/lib/pdf/genererFiche'
import { deposerPdf } from '@/lib/serveur/deposerDocument'
import { createClient } from '@/lib/supabase/server'

// « Garder la fiche en PDF » (v2, sprint 5, spécification section 5) : fabrique la fiche d'analyse retenue par une opération et
// la range dans ses documents, en « fiche projet ». Les chiffres montrés au client restent ainsi figés, alors que le
// simulateur continue de s'enregistrer tout seul. Proposé au passage en Compromis, et depuis la fiche de l'opération.
// Tout se lit et s'écrit avec les droits de la personne connectée.

export const dynamic = 'force-dynamic'

const refus = (erreur: string, status: number) => Response.json({ erreur }, { status })

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!suiviActif() || !/^[0-9a-f-]{36}$/i.test(id)) return refus('operation_introuvable', 404)
  try {
    const supabase = await createClient()
    const { data: operation, error } = await supabase.from('operations').select('client_id, fiche_id, adresse').eq('id', id).maybeSingle()
    if (error) throw error
    if (!operation) return refus('operation_introuvable', 404)
    if (!operation.fiche_id) return refus('sans_fiche', 409)
    const fiche = await genererFichePdf(supabase, operation.fiche_id)
    if (!fiche) return refus('fiche_introuvable', 404)
    const documentId = await deposerPdf(supabase, { clientId: operation.client_id, operationId: id }, { nom: `Fiche ${operation.adresse}.pdf`, categorie: 'fiche_projet', pdf: fiche.pdf })
    return Response.json({ documentId })
  } catch (err) {
    console.error('Fiche non gardée en PDF :', err)
    return refus('echec', 500)
  }
}
