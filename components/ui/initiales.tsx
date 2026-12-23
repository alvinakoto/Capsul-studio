import { initiales } from '@/lib/supabase/operations'

// Une personne en deux lettres, dans un rond (cartes, fil d'activité) ; « ? » en or quand personne n'est désigné.
// Le rond est décoratif : le nom se lit à côté, au survol (`titre`) ou dans un texte pour les lecteurs d'écran.
// Importer, ne jamais recopier.

export function Initiales({ nom, titre, grand = false }: { nom: string | null; titre?: string; grand?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-bold ${grand ? 'h-8 min-w-8' : 'h-7 min-w-7'}`}
      style={nom ? { backgroundColor: 'var(--cs-stone)', color: 'var(--cs-navy)' } : { backgroundColor: 'var(--cs-gold-wash)', color: 'var(--cs-gold-deep)' }}
      title={titre}
      aria-hidden="true"
    >
      {nom ? initiales(nom) : '?'}
    </span>
  )
}
