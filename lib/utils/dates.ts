// Dates du suivi (v2) : « aujourd'hui » se compte à l'heure de Paris, comme
// private.aujourdhui() en base. Les dates sans heure (colonnes date) circulent
// au format « 2026-12-04 ».

const PARIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Date du jour à Paris, « 2026-12-04 ». */
export function aujourdhuiParis(): string {
  return PARIS.format(new Date())
}

/** « 2026-12-04 » décalée de n jours (négatif : avant). */
export function decalerJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

/** « 4 décembre 2026 » pour une date sans heure ou un horodatage. */
export function dateLongue(valeur: string | null | undefined): string {
  if (!valeur) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? new Date(`${valeur}T12:00:00Z`) : new Date(valeur)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
}
