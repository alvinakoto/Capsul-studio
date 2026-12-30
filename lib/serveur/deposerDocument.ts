import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { nettoyerNom, nomStockage, type CategorieDocument } from '@/lib/data/documents'
import type { CibleDocument } from '@/lib/supabase/documents'

/** Un PDF fabriqué par Studio ; `fiche` : la fiche d'analyse dont il est tiré, et ce qu'elle était alors, quand il part par mail ;
 * sans `id`, la fiche de critères vierge, et sa version. */
export interface PdfARanger { nom: string; categorie: CategorieDocument; pdf: Buffer; fiche?: { id: string | null; version: string } }

/**
 * Les deux premiers temps d'un dépôt (lib/supabase/documents.ts), avec les droits de la personne connectée (`supabase`
 * porte sa session) : la ligne en attente, puis le fichier. Elle seule le voit ; jamais confirmé, il s'efface après
 * 24 heures. Une fiche préparée pour un mail en reste là : elle devient un document quand le mail est parti (v2_mails).
 */
export async function preparerPdf(supabase: SupabaseClient, cible: CibleDocument, d: PdfARanger): Promise<{ id: string; nom: string }> {
  const id = crypto.randomUUID()
  const nom = nettoyerNom(d.nom)
  const chemin = `${id}/${nomStockage(nom, 'pdf')}`
  const { error } = await supabase.from('documents').insert({
    id, client_id: cible.clientId, operation_id: cible.operationId, categorie: d.categorie, nom, storage_path: chemin, type_mime: 'application/pdf', taille_octets: d.pdf.length,
    ...(d.fiche ? { fiche_id: d.fiche.id, fiche_version: d.fiche.version } : {}),
  })
  if (error) throw error
  const envoi = await supabase.storage.from('documents').upload(chemin, d.pdf, { contentType: 'application/pdf', upsert: false })
  if (envoi.error) throw envoi.error
  return { id, nom }
}

/** Range aussitôt le PDF dans les documents du dossier : les trois temps. Rend l'identifiant du document. */
export async function deposerPdf(supabase: SupabaseClient, cible: CibleDocument, d: PdfARanger): Promise<string> {
  const { id, nom } = await preparerPdf(supabase, cible, d)
  const confirmation = await supabase.rpc('confirmer_document', { p_id: id, p_nom: nom, p_categorie: d.categorie, p_confidentiel: false })
  if (confirmation.error) throw confirmation.error
  return id
}
