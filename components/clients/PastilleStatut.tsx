import { LIBELLES_STATUT_CLIENT, type StatutClient, type StatutClientDeduit } from '@/lib/data/suivi'

// Statut d'un client en pastille (cs-pill), couleurs de la charte. Libellés : lib/data/suivi.ts.

const COULEURS: Record<StatutClient | StatutClientDeduit, { fond: string; texte: string }> = {
  libre: { fond: 'var(--cs-pos-wash)', texte: 'var(--cs-pos)' },
  sous_proposition: { fond: 'var(--cs-gold-wash)', texte: 'var(--cs-gold-deep)' },
  sous_offre: { fond: 'var(--cs-sky)', texte: 'var(--cs-navy)' },
  sous_projet: { fond: 'var(--cs-sky)', texte: 'var(--cs-navy)' },
  standby: { fond: 'var(--cs-stone)', texte: 'var(--cs-ink)' },
  off: { fond: 'var(--cs-stone)', texte: 'var(--cs-mist)' },
  termine: { fond: 'var(--cs-stone)', texte: 'var(--cs-navy)' },
}

export default function PastilleStatut({ statut }: { statut: string }) {
  const couleurs = COULEURS[statut as StatutClient] ?? COULEURS.standby
  return (
    <span className="cs-pill" style={{ backgroundColor: couleurs.fond, color: couleurs.texte }}>
      <i aria-hidden="true" />
      {LIBELLES_STATUT_CLIENT[statut as StatutClient] ?? statut}
    </span>
  )
}
