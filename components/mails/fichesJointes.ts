'use client'

import { useEffect, useEffectEvent, useRef } from 'react'
import { clePiece, pdfAttendu, type PiecePreparee } from './redaction'
import { messageErreurMails, preparerFiche, type FichePreparee } from '@/lib/supabase/mails'

/**
 * Prépare le PDF de chaque fiche jointe à un mail, une seule fois par PDF attendu. Une fiche à refaire en attend un autre : celui
 * d'avant, s'il arrive encore, ne va nulle part. Retirée puis remise, elle retrouve le sien.
 */
export function usePreparationFiches({ moi, clientId, operationId, attendues, onPdf }: {
  moi: string
  clientId: string
  operationId: string | null
  /** Celles qui attendent leur PDF (Redacteur.enPreparation) ; liste stable. */
  attendues: PiecePreparee[]
  /** Ce PDF (pdfAttendu) est prêt, ou n'a pas pu l'être. */
  onPdf: (attendu: string, m: Pick<PiecePreparee, 'pdf'> | Pick<PiecePreparee, 'erreur'>) => void
}) {
  const demandes = useRef(new Map<string, Promise<FichePreparee>>())
  const poser = useEffectEvent(onPdf)
  useEffect(() => {
    for (const p of attendues) {
      const attendu = pdfAttendu(p)
      const demande = demandes.current.get(attendu) ?? preparerFiche({
        moi, clientId, operationId, ficheId: clePiece(p), ...(p.type === 'fiche' ? { allegement: p.allegement, rang: p.rang } : { allegement: 'legere', rang: 1 }),
      })
      demandes.current.set(attendu, demande)
      demande.then(
        (pdf) => poser(attendu, { pdf }),
        (err) => {
          demandes.current.delete(attendu)
          poser(attendu, { erreur: messageErreurMails(err) })
        },
      )
    }
  }, [attendues, moi, clientId, operationId])
}
