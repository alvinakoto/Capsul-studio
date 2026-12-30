import { ArrowLeftIcon } from 'lucide-react'

/**
 * « Retour au mail », en haut de chaque vue de la fenêtre. Il prend le clavier en arrivant : le titre et la suite se lisent dans
 * l'ordre. `attend` : quelque chose s'enregistre, et le résultat se dit ici.
 */
export function RetourMail({ onRetour, attend = false }: { onRetour: () => void; attend?: boolean }) {
  return (
    <button type="button" autoFocus disabled={attend} className="cs-ajout mb-3 !text-[var(--cs-navy)] hover:!bg-[var(--cs-ivory)] disabled:opacity-50" onClick={onRetour}>
      <ArrowLeftIcon size={15} strokeWidth={2.2} aria-hidden="true" />Retour au mail
    </button>
  )
}
