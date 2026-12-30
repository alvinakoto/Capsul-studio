'use client'

import { useCallback, useRef, useState } from 'react'
import { useRelecture } from './relecture'
import { listerMails, surMailsModifies, type MailDossier } from '@/lib/supabase/mails'

// Mails d'un dossier ouvert à l'écran (v2, sprint 5, étape 3) : ceux que la personne a le droit de lire. Lus avec la page, puis
// relus quand un mail part d'ici ou que le fil en reçoit un en temps réel. Le fil y lit l'objet et les destinataires.

export function useMailsDossier({ clientId, operationId }: { clientId: string; operationId: string | null }, initiaux: MailDossier[]) {
  const [mails, setMails] = useState(initiaux)
  const derniere = useRef(0)
  const relire = useCallback(() => {
    const n = ++derniere.current
    return listerMails({ clientId, operationId })
      .then((l) => { if (n === derniere.current) setMails(l) })
      .catch((err) => console.error('Lecture des mails échouée :', err))
  }, [clientId, operationId])
  useRelecture(relire, surMailsModifies)
  return { mails, relire }
}

/** Première lecture, avec la page : un échec n'enlève que l'objet des mails dans le fil. */
export const lireMailsPage = (cible: { clientId: string; operationId: string | null }): Promise<MailDossier[]> =>
  listerMails(cible).catch((err) => { console.error('Lecture des mails échouée :', err); return [] })
