import { createClient } from './client'
import { lireErreur } from './clients'
import { EcritureRefusee, ecritureVerifiee } from './ecriture'
import { COLONNES_EVENEMENT, ligneVersEvenement, messageErreurOperation, type Evenement, type LigneEvenement } from './operations'
import { MAX_COMMENTAIRE } from '@/lib/data/mentions'

// Commentaires du fil (v2, sprint 3, spécification section 4) : publier, modifier, retirer. L'auteur, l'heure,
// les mentions et « modifié » sont posés par la base (trigger b_activites_avant) ; la policy limite la
// modification et le retrait à l'auteur, sur un commentaire pas encore retiré. Les notifications suivent
// (c_activites_apres). Le texte reçu est déjà passé par contenuAvecJetons (lib/data/mentions.ts).

/** Publie un commentaire sur une opération, ou sur le client lui-même (operationId null). */
export async function publierCommentaire(cible: { clientId: string; operationId: string | null }, contenu: string): Promise<Evenement> {
  const { data, error } = await createClient()
    .from('activites')
    .insert({ client_id: cible.clientId, operation_id: cible.operationId, type: 'commentaire', contenu })
    .select(COLONNES_EVENEMENT)
    .single()
  if (error) throw error
  return ligneVersEvenement(data as LigneEvenement)
}

const REFUS = 'Ce commentaire ne peut plus être modifié : il a été retiré, ou il n’est pas le vôtre. Rechargez la page.'

/** Modifie le texte de son commentaire (« modifié » posé par la base). */
export async function modifierCommentaire(id: number, contenu: string): Promise<Evenement> {
  const lignes = await ecritureVerifiee(
    createClient().from('activites').update({ contenu }).eq('id', id).select(COLONNES_EVENEMENT),
    REFUS,
  )
  return ligneVersEvenement(lignes[0] as LigneEvenement)
}

/** Retire son commentaire : la base efface le texte et les mentions, et pose l'heure du retrait. */
export async function retirerCommentaire(id: number): Promise<Evenement> {
  const lignes = await ecritureVerifiee(
    createClient().from('activites').update({ supprime_le: new Date().toISOString() }).eq('id', id).select(COLONNES_EVENEMENT),
    REFUS,
  )
  return ligneVersEvenement(lignes[0] as LigneEvenement)
}

/** Message à afficher pour une erreur d'écriture d'un commentaire. */
export function messageErreurCommentaire(err: unknown): string {
  if (err instanceof EcritureRefusee) return err.message
  const { code, message } = lireErreur(err)
  switch (message.trim()) {
    case 'commentaire_vide': return 'Le commentaire est vide.'
    case 'commentaire_retire': return 'Ce commentaire a été retiré : il ne se modifie plus.'
  }
  if (code === '23514') return `Un commentaire fait au plus ${MAX_COMMENTAIRE.toLocaleString('fr-FR')} caractères.`
  if (code === '42501') return 'Votre compte ne peut pas commenter : il n’est pas actif, ou ce client ne vous est pas visible.'
  return messageErreurOperation(err)
}
