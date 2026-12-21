// Formatage des montants à l'écran (pendant UI de lib/pdf/helpers.ts).
// Les espaces insécables de toLocaleString('fr-FR') sont gardés : contrairement
// au PDF, le navigateur les rend correctement et ils évitent qu'un montant soit
// coupé en fin de ligne. L'unité et le signe sont eux aussi accrochés par une
// espace insécable (\u00a0) : jamais « 2 495 » d'un côté et « € » de l'autre.
const INSECABLE = '\u00a0'

export function euros(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return Math.round(n).toLocaleString('fr-FR') + INSECABLE + '€'
}

/** Montant signé, « + 1 568 € » / « − 212 € » (vrai signe moins). */
export function eurosSigne(n: number): string {
  const abs = Math.abs(Math.round(n)).toLocaleString('fr-FR') + INSECABLE + '€'
  return (n < 0 ? '−' : '+') + INSECABLE + abs
}

/** Surface au dixième au plus, « 72,5 m² ». */
export function m2(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + INSECABLE + 'm²'
}

export function pct(n: number | null | undefined, decimales = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return n.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }) + INSECABLE + '%'
}
