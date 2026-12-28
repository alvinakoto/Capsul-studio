'use client'

import { useAjoutDocuments, type AmorceDocuments } from './AjoutDocuments'
import { BoutonAjout } from '@/components/suivi/fiche'
import { MOTS_CATEGORIE, documentAttendu } from '@/lib/data/documents'
import type { Tache } from '@/lib/data/taches'

/**
 * « + Ajouter un devis », sur une tâche de la liste qui se termine par un document : le type est déjà choisi, et la fenêtre
 * propose de cocher la tâche. Rien pour les autres tâches.
 */
export function AjoutPourTache({ tache: t, depot, onCocher, onChoix }: {
  tache: Tache
  depot: Pick<AmorceDocuments, 'dossier' | 'noms'>
  onCocher: (t: Tache) => void
  /** Le sélecteur de fichiers vient de s'ouvrir (le panneau de la tâche se ferme). */
  onChoix?: () => void
}) {
  const ajouter = useAjoutDocuments()
  const attendu = documentAttendu(t.modeleId)
  if (!ajouter || !attendu || t.statut !== 'a_faire') return null
  return (
    <BoutonAjout
      onClick={() => {
        ajouter({ ...depot, categorie: attendu.categorie, tache: { titre: t.titre, suffit: attendu.suffit, cocher: () => onCocher(t) } })
        onChoix?.()
      }}
    >
      Ajouter {MOTS_CATEGORIE[attendu.categorie].un}
    </BoutonAjout>
  )
}
