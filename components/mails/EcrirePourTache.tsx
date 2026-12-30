'use client'

import { MailIcon } from 'lucide-react'
import { useEcrireMail } from './EcrireMail'
import type { AmorceMail } from './redaction'
import { mailAttendu } from '@/lib/data/mails'
import type { Tache } from '@/lib/data/taches'

/**
 * « Écrire le mail », sur une tâche de la liste qui se fait en écrivant au client : le bon modèle est déjà choisi, et la fenêtre
 * propose de cocher la tâche. Rien pour les autres tâches, ni quand les mails partent d'Outlook.
 */
export function EcrirePourTache({ tache: t, mail, onCocher, onChoix }: {
  tache: Tache
  mail: Pick<AmorceMail, 'client' | 'operation' | 'onClient'>
  onCocher: (t: Tache) => void
  /** La fenêtre s'ouvre : le panneau de la tâche se ferme. */
  onChoix?: () => void
}) {
  const ecrire = useEcrireMail()
  const attendu = mailAttendu(t.modeleId)
  if (!ecrire || !attendu || t.statut !== 'a_faire') return null
  return (
    <button
      type="button" aria-haspopup="dialog" className="cs-ajout mr-3.5"
      onClick={() => {
        ecrire({ ...mail, modele: attendu.modele, tache: { titre: t.titre, suffit: attendu.suffit, cocher: () => onCocher(t) } })
        onChoix?.()
      }}
    >
      <MailIcon size={14} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      Écrire le mail
    </button>
  )
}
