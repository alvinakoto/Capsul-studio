import { LIBELLES_ETAPE, LIBELLES_STATUT_OPERATION, type Etape, type StatutOperation } from '@/lib/data/suivi'

// Étape et statut d'une opération en pastilles (cs-pill), couleurs de la charte.
// Libellés : lib/data/suivi.ts.

/**
 * Une couleur par étape, la même partout : barres du Gantt (variables --cs-g-*, globals.css), pastilles et colonnes.
 * `vive` : le point ; `fond` et `texte` : la pastille (contraste d'au moins 4,5:1).
 */
export const COULEURS_ETAPE: Record<Etape, { vive: string; fond: string; texte: string }> = {
  sous_offre: { vive: '#A39D90', fond: '#F1EEE8', texte: '#4A4F5A' },
  offre_validee: { vive: 'var(--cs-g-offre)', fond: '#E9F0F7', texte: '#234567' },
  compromis: { vive: 'var(--cs-g-compromis)', fond: '#DCE6F0', texte: '#1F3F62' },
  acte_authentique: { vive: 'var(--cs-navy)', fond: '#DEE2E9', texte: 'var(--cs-navy)' },
  travaux: { vive: 'var(--cs-g-travaux)', fond: 'var(--cs-gold-wash)', texte: 'var(--cs-gold-deep)' },
  decoration: { vive: 'var(--cs-g-deco)', fond: '#EEE8F2', texte: '#573F67' },
  terminee: { vive: 'var(--cs-pos)', fond: 'var(--cs-pos-wash)', texte: 'var(--cs-pos)' },
}

export function PastilleEtape({ etape }: { etape: Etape }) {
  const c = COULEURS_ETAPE[etape]
  return (
    <span className="cs-pill" style={{ backgroundColor: c.fond, color: c.texte }}>
      <i style={{ backgroundColor: c.vive }} aria-hidden="true" />
      {LIBELLES_ETAPE[etape]}
    </span>
  )
}

/**
 * Le statut, seulement quand il dit autre chose que « en cours ». `etape` : l'étape affichée juste à côté. Une opération
 * terminée est toujours à l'étape Terminée : sa pastille d'étape dit déjà tout, celle du statut serait un doublon.
 */
export function PastilleStatutOperation({ statut, etape }: { statut: StatutOperation; etape?: Etape }) {
  if (statut === 'en_cours' || (statut === 'terminee' && etape === 'terminee')) return null
  const couleurs = statut === 'abandonnee'
    ? { fond: 'var(--cs-neg-wash)', texte: 'var(--cs-neg)' }
    : statut === 'terminee'
      ? { fond: 'var(--cs-pos-wash)', texte: 'var(--cs-pos)' }
      : { fond: 'var(--cs-stone)', texte: 'var(--cs-ink)' }
  return (
    <span className="cs-pill" style={{ backgroundColor: couleurs.fond, color: couleurs.texte }}>
      <i aria-hidden="true" />
      {LIBELLES_STATUT_OPERATION[statut]}
    </span>
  )
}
