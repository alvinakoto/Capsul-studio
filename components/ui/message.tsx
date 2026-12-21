import type { ReactNode } from 'react'

// Message flottant en bas d'écran, au-dessus de la barre d'onglets (--cs-nav-bas) : confirmation
// d'une action (« Étape : Compromis · 12 rue X »), ou erreur en rouge. La page qui l'affiche le
// retire après quelques secondes. Partagé par la vue Gantt et les listes (modification rapide).

export function MessageFlottant({ texte, erreur = false, action }: {
  texte: string
  erreur?: boolean
  /** Bouton à côté du texte (« Annuler » dans le Gantt). */
  action?: ReactNode
}) {
  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-[90] flex items-center gap-3.5 rounded-xl py-2.5 pl-4 pr-3 text-[13px] max-w-[calc(100vw-32px)]"
      style={{ bottom: 'calc(var(--cs-nav-bas) + 18px)', backgroundColor: erreur ? 'var(--cs-neg)' : 'var(--cs-navy)', color: '#fff', boxShadow: '0 12px 30px -12px rgba(14,34,64,.6)' }}
      role="status"
    >
      <span>{texte}</span>
      {action}
    </div>
  )
}
