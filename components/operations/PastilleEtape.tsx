import { LIBELLES_ETAPE, LIBELLES_STATUT_OPERATION, rangEtape, type Etape, type StatutOperation } from '@/lib/data/suivi'

// Étape et statut d'une opération en pastilles (cs-pill), couleurs de la charte.
// Libellés : lib/data/suivi.ts.

/** L'étape, de plus en plus soutenue à mesure que le dossier avance. */
export function PastilleEtape({ etape }: { etape: Etape }) {
  const rang = rangEtape(etape)
  const couleurs = etape === 'terminee'
    ? { fond: 'var(--cs-pos-wash)', texte: 'var(--cs-pos)' }
    : rang <= 2
      ? { fond: 'var(--cs-sky)', texte: 'var(--cs-navy)' }
      : rang <= 4
        ? { fond: 'var(--cs-gold-wash)', texte: 'var(--cs-gold-deep)' }
        : { fond: 'var(--cs-navy)', texte: '#fff' }
  return (
    <span className="cs-pill" style={{ backgroundColor: couleurs.fond, color: couleurs.texte }}>
      <i aria-hidden="true" />
      {LIBELLES_ETAPE[etape]}
    </span>
  )
}

/** Le statut, seulement quand il dit autre chose que « en cours ». */
/** `etape` : l'étape affichée juste à côté. Une opération terminée est toujours à l'étape Terminée : sa pastille
 * d'étape dit déjà tout, celle du statut serait un doublon. */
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
