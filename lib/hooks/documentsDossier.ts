'use client'

import { useCallback, useRef, useState } from 'react'
import { useRelecture } from './relecture'
import type { DocumentDossier } from '@/lib/data/documents'
import { listerDocuments, surDocumentsModifies, type CibleDocument } from '@/lib/supabase/documents'

// Documents d'un dossier ouvert à l'écran (v2, sprint 5) : lus avec la page, puis relus après chaque écriture d'ici et quand le
// fil reçoit en temps réel l'ajout, la suppression ou la reprise d'un collègue (prevenirDocuments). Lus avec les droits de la
// personne : la liste, et les noms que le fil en tire, ne montrent que ce qu'elle peut ouvrir.

/** `initiaux` null : la lecture a échoué, la carte le dit et propose de réessayer. */
export function useDocumentsDossier({ clientId, operationId }: CibleDocument, initiaux: DocumentDossier[] | null) {
  const [documents, setDocuments] = useState(initiaux)
  const derniere = useRef(0)
  const relire = useCallback(() => {
    const n = ++derniere.current
    return listerDocuments({ clientId, operationId })
      .then((l) => { if (n === derniere.current) setDocuments(l) })
      .catch((err) => console.error('Lecture des documents échouée :', err))
  }, [clientId, operationId])
  /** Document tel que la base vient de l'enregistrer : l'écran n'attend pas la relecture. */
  const remplacer = useCallback((ecrit: DocumentDossier) => {
    derniere.current++   // une lecture partie avant l'écriture ne la recouvre pas
    setDocuments((l) => l?.map((d) => (d.id === ecrit.id ? ecrit : d)) ?? null)
  }, [])
  useRelecture(relire, surDocumentsModifies)
  return { documents, relire, remplacer }
}

/** Première lecture, avec la page : un échec ne ferme pas la fiche, seule la carte Documents le montre. */
export const lireDocumentsPage = (cible: CibleDocument): Promise<DocumentDossier[] | null> =>
  listerDocuments(cible).catch((err) => { console.error('Lecture des documents échouée :', err); return null })
