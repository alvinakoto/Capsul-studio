// Dates du suivi (v2) : « aujourd'hui » se compte à l'heure de Paris, comme
// private.aujourdhui() en base. Les dates sans heure (colonnes date) circulent
// au format « 2026-12-04 ».

const PARIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Jour de cet instant à Paris, « 2026-12-04 ». */
export const jourParis = (instant: Date | number): string => PARIS.format(instant)

/** Date du jour à Paris, « 2026-12-04 ». */
export function aujourdhuiParis(): string {
  return jourParis(new Date())
}

/** « 2026-12-04 » décalée de n jours (négatif : avant). */
export function decalerJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

/** « 1er janvier » : en français, le premier du mois ne se dit pas « 1 janvier ». */
export const premierDuMois = (t: string): string => t.replace(/(^|\s)1 (?=\p{L})/u, '$11er ')

/** « 4 décembre 2026 » pour une date sans heure ou un horodatage. */
export function dateLongue(valeur: string | null | undefined): string {
  if (!valeur) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? new Date(`${valeur}T12:00:00Z`) : new Date(valeur)
  if (Number.isNaN(d.getTime())) return ''
  return premierDuMois(d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }))
}

/** « 15 octobre », avec l'année si ce n'est pas celle d'aujourd'hui (« 16 janvier 2027 », ou « 16 janv. 2027 » en court). */
export function jourEtMois(iso: string, court = false, aujourdhui: string = aujourdhuiParis()): string {
  const complete = dateLongue(iso)
  if (iso.slice(0, 4) === aujourdhui.slice(0, 4)) return complete.replace(/ \d{4}$/, '')
  return court
    ? premierDuMois(new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' }))
    : complete
}

const COMPLET = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const COMPLET_AVEC_ANNEE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** « lundi 4 janvier », avec l'année au-delà de dix mois. */
export function jourComplet(iso: string, aujourdhui: string = aujourdhuiParis()): string {
  const loin = iso < decalerJours(aujourdhui, -300) || iso > decalerJours(aujourdhui, 300)
  return premierDuMois((loin ? COMPLET_AVEC_ANNEE : COMPLET).format(new Date(`${iso}T12:00:00Z`)))
}

const HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** « 9 h 05 », à l'heure de Paris. */
export function heure(d: Date): string {
  const [h, min] = HEURE.format(d).split(':')
  return `${Number(h)}\u00a0h\u00a0${min}`
}

const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/**
 * Le jour d'un moment, comme on le dit : « aujourd'hui », « hier », « lundi » (moins d'une semaine), puis « 5 déc. »,
 * avec l'année si elle a changé.
 */
export function jourDit(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const jour = PARIS.format(d)
  const aujourdhui = PARIS.format(maintenant)
  const jours = Math.round((Date.parse(`${aujourdhui}T12:00:00Z`) - Date.parse(`${jour}T12:00:00Z`)) / 86_400_000)
  if (jours === 0) return 'aujourd’hui'
  if (jours === 1) return 'hier'
  if (jours > 1 && jours < 7) return JOURS_SEMAINE[new Date(`${jour}T12:00:00Z`).getUTCDay()]
  return premierDuMois(d.toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'short', timeZone: 'Europe/Paris', ...(jour.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: 'numeric' }),
  }))
}

/**
 * Un moment comme on le dit : « à l'instant », « il y a 20 min », « aujourd'hui à 9 h 05 », « hier à 15 h 54 »,
 * « lundi à 10 h 12 », puis « 5 déc. à 10 h 12 ». La date complète reste au survol (components/ui/quand.tsx).
 */
export function quand(iso: string, maintenant: Date = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const minutes = Math.floor((maintenant.getTime() - d.getTime()) / 60_000)
  if (minutes < 1 && minutes > -5) return 'à l’instant'
  if (minutes >= 1 && minutes < 60) return `il y a ${minutes}\u00a0min`
  return `${jourDit(iso, maintenant)} à\u00a0${heure(d)}`   // l'heure ne se sépare pas de son « à »
}
