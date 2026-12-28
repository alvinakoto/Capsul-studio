import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { nettoyerNom, nomStockage, type CategorieDocument } from '@/lib/data/documents'
import type { CibleDocument } from '@/lib/supabase/documents'

/**
 * Range dans les documents d'un dossier un PDF fabriqué par Studio (fiche d'analyse), au nom de la personne connectée :
 * `supabase` porte sa session. Mêmes droits et mêmes trois temps que depuis le navigateur (lib/supabase/documents.ts) : la
 * ligne en attente, le fichier, puis confirmer_document. Rend l'identifiant du document.
 */
export async function deposerPdf(supabase: SupabaseClient, cible: CibleDocument, d: { nom: string; categorie: CategorieDocument; pdf: Buffer }): Promise<string> {
  const id = crypto.randomUUID()
  const nom = nettoyerNom(d.nom)
  const chemin = `${id}/${nomStockage(nom, 'pdf')}`
  const { error } = await supabase.from('documents').insert({
    id, client_id: cible.clientId, operation_id: cible.operationId, categorie: d.categorie, nom, storage_path: chemin, type_mime: 'application/pdf', taille_octets: d.pdf.length,
  })
  if (error) throw error
  const envoi = await supabase.storage.from('documents').upload(chemin, d.pdf, { contentType: 'application/pdf', upsert: false })
  if (envoi.error) throw envoi.error
  const confirmation = await supabase.rpc('confirmer_document', { p_id: id, p_nom: nom, p_categorie: d.categorie, p_confidentiel: false })
  if (confirmation.error) throw confirmation.error
  return id
}
