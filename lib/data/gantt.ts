// ============================================================
// Vue Gantt des opérations : règles (docs/v2/vue-gantt/README.md)
// ============================================================
// Module pur, sans React ni Supabase, testé par `npx tsx test/gantt.ts`.
// Les dates circulent en jours entiers depuis le 1er janvier 1970 (UTC) :
// l'arithmétique reste exacte, sans fuseau ni heure d'été. Les colonnes date
// arrivent au format « 2026-12-05 » (jourDe) et y repartent (isoDe).
//
// Une barre par opération, découpée par étape à partir des dates en base :
// réelle (l'étape est franchie), prévue (saisie), ou estimée (absente :
// durée par défaut, jamais « en retard »). Seules les dates prévues se
// glissent ; retarder une date décale du même écart les dates prévues qui
// suivent, avancer ne décale rien, « seule » ne déplace que la date tenue.
// Importer, ne jamais recopier.

import { LIBELLES_DATE, rangEtape, type DateOperation, type Etape, type StatutOperation } from './suivi'

// ─── Jours ────────────────────────────────────────────────────────────────────

/** Jours depuis le 1er janvier 1970 (UTC). */
export type Jour = number
const MS_JOUR = 86_400_000

const PARIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
/** « 2026-12-05 », ou un horodatage, lu à l'heure de Paris (comme aujourdhuiParis). */
export function jourDe(valeur: string): Jour {
  const iso = valeur.length > 10 ? PARIS.format(new Date(valeur)) : valeur
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number)
  return Math.round(Date.UTC(a, m - 1, j) / MS_JOUR)
}
export function isoDe(jour: Jour): string {
  return new Date(jour * MS_JOUR).toISOString().slice(0, 10)
}
const date = (jour: Jour) => new Date(jour * MS_JOUR)
/** 0 dimanche … 6 samedi. */
export const jourSemaine = (jour: Jour) => date(jour).getUTCDay()

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']

/** « 12 févr. » */
export function jourCourt(jour: Jour): string {
  const d = date(jour)
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`
}
/** « jeu. 12 févr. 2027 » */
export function jourLong(jour: Jour): string {
  const d = date(jour)
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
/** « +14 j », « −3 j » */
export function ecart(jours: number): string {
  return `${jours > 0 ? '+' : jours < 0 ? '−' : ''}${Math.abs(jours)} j`
}

// ─── Règles métier ────────────────────────────────────────────────────────────

/**
 * Durées par défaut d'un segment sans date (jours). Proposées le 5 décembre
 * 2026, à faire valider par Lucas (travaux) et Enzo (décoration) :
 * README, section 2.
 */
export const DUREES_ESTIMEES = { offre: 14, compromis: 90, attente: 21, travaux: 60, deco: 30 } as const
/** Une estimation tombée dans le passé est repoussée à aujourd'hui + 7 jours : elle n'est jamais « en retard ». */
export const MARGE_ESTIMATION = 7
/** Limite d'obtention du prêt en alerte à moins de 7 jours sans accord (comme l'écran Aujourd'hui). */
export const ALERTE_PRET_JOURS = 7
/** Au-delà de 5 opérations en même temps pour un référent, la case de charge est cerclée de rouge. */
export const SEUIL_CHARGE_REFERENT = 5

/** Dates prévues qui s'enchaînent : retarder l'une décale les suivantes. */
export const CHAINE = [
  'date_compromis_prevue', 'date_acte_prevue', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_livraison_prevue',
] as const satisfies readonly DateOperation[]
/** Dates qu'on glisse dans le Gantt : la chaîne, plus la limite d'obtention du prêt (hors chaîne). */
export type CleGantt = (typeof CHAINE)[number] | 'date_limite_pret'
/** Ce qu'on tient en glissant : une date, ou le chantier entier (début et fin des travaux ensemble). */
export type Prise = CleGantt | 'chantier'

export const LIBELLES_PRISE: Record<Prise, string> = {
  date_compromis_prevue: LIBELLES_DATE.date_compromis_prevue,
  date_acte_prevue: LIBELLES_DATE.date_acte_prevue,
  date_limite_pret: LIBELLES_DATE.date_limite_pret,
  date_debut_travaux: LIBELLES_DATE.date_debut_travaux,
  date_fin_travaux_prevue: LIBELLES_DATE.date_fin_travaux_prevue,
  date_livraison_prevue: LIBELLES_DATE.date_livraison_prevue,
  chantier: 'Chantier',
}

export type Phase = 'offre' | 'compromis' | 'attente' | 'travaux' | 'deco'
export const LIBELLES_PHASE: Record<Phase, string> = {
  offre: 'Offre validée', compromis: 'Compromis', attente: 'Avant travaux', travaux: 'Travaux', deco: 'Décoration',
}
/** Libellé court, quand le segment est étroit (redondance du sens porté par la couleur, WCAG 1.4.1). */
export const LIBELLES_PHASE_COURTS: Record<Phase, string> = { offre: 'OV', compromis: 'CP', attente: '', travaux: 'TX', deco: 'DÉCO' }
/** Étape pendant laquelle la phase est en cours. */
const ETAPE_DE_PHASE: Record<Phase, Etape> = {
  offre: 'offre_validee', compromis: 'compromis', attente: 'acte_authentique', travaux: 'travaux', deco: 'decoration',
}

/** Ce que le Gantt lit d'une opération. */
export interface OperationGantt {
  etape: Etape
  statut: StatutOperation
  /** Création (« 2026-11-17 » ou horodatage) : début du pointillé « Sous offre ». */
  creeLe: string
  dates: Partial<Record<DateOperation, string | null>>
}

export type Nature = 'reel' | 'prevu' | 'estime'
export interface DateRetenue {
  jour: Jour
  nature: Nature
  /** Colonne qui la porte quand elle se glisse (prévue ou estimée). */
  cle?: CleGantt
}
/** Les bornes de la barre : compromis, acte, début et fin des travaux, livraison. */
export interface Bornes {
  offre: Jour | null
  compromis: DateRetenue | null
  acte: DateRetenue | null
  debutTravaux: DateRetenue | null
  finTravaux: DateRetenue | null
  livraison: DateRetenue | null
}

const rang = (o: { etape: Etape }) => rangEtape(o.etape)
const R = {
  offre: rangEtape('offre_validee'), compromis: rangEtape('compromis'), acte: rangEtape('acte_authentique'),
  travaux: rangEtape('travaux'), deco: rangEtape('decoration'),
}

/** La date se glisse-t-elle (prévue, et utile à l'étape en cours ou à venir) ? Hors standby, vérifié par l'écran. */
export function estGlissable(o: OperationGantt, cle: CleGantt): boolean {
  const r = rang(o)
  switch (cle) {
    case 'date_compromis_prevue': return r === R.offre
    case 'date_acte_prevue': return r === R.compromis
    case 'date_limite_pret': return r === R.compromis && !o.dates.date_accord_pret && !!o.dates.date_limite_pret
    case 'date_debut_travaux': return r >= R.offre && r <= R.acte
    case 'date_fin_travaux_prevue': return r >= R.offre && r <= R.travaux
    case 'date_livraison_prevue': return r >= R.offre && r <= R.deco
  }
}

/** Date prévue d'une étape pas encore franchie : celles que la propagation décale (même en Offre validée pour l'acte prévu). */
export function estAVenir(o: OperationGantt, cle: (typeof CHAINE)[number]): boolean {
  const r = rang(o)
  if (r < R.offre) return false
  switch (cle) {
    case 'date_compromis_prevue': return r <= R.offre
    case 'date_acte_prevue': return r <= R.compromis
    case 'date_debut_travaux': return r <= R.acte
    case 'date_fin_travaux_prevue': return r <= R.travaux
    case 'date_livraison_prevue': return r <= R.deco
  }
}

/** Dates retenues pour le dessin, à partir des dates stockées (`dates` remplace celles de l'opération, pour un aperçu). */
export function bornes(o: OperationGantt, aujourdhui: Jour, dates = o.dates): Bornes {
  const r = rang(o)
  const j = (d: DateOperation) => (dates[d] ? jourDe(dates[d] as string) : null)
  const reel = (d: DateOperation): DateRetenue | null => (j(d) !== null ? { jour: j(d)!, nature: 'reel' } : null)
  const prevu = (d: CleGantt): DateRetenue | null => (j(d) !== null ? { jour: j(d)!, nature: 'prevu', cle: d } : null)
  const estime = (depuis: Jour, duree: number, cle: CleGantt): DateRetenue =>
    ({ jour: Math.max(depuis + duree, aujourdhui + MARGE_ESTIMATION), nature: 'estime', cle })

  // Étape sautée sans date (on avance librement, et on peut reculer) : l'estimation de l'étape en cours part
  // de la dernière date connue, sinon de la création de l'opération
  const creation = jourDe(o.creeLe)
  const offre = r >= R.offre ? j('date_offre_validee') : null
  let compromis: DateRetenue | null = null
  if (r > R.offre) compromis = reel('date_compromis') ?? prevu('date_compromis_prevue')
  else if (r === R.offre) compromis = prevu('date_compromis_prevue') ?? estime(offre ?? creation, DUREES_ESTIMEES.offre, 'date_compromis_prevue')

  let acte: DateRetenue | null = null
  if (r > R.compromis) acte = reel('date_acte') ?? prevu('date_acte_prevue')
  else if (r === R.compromis) acte = prevu('date_acte_prevue') ?? estime(compromis?.jour ?? offre ?? creation, DUREES_ESTIMEES.compromis, 'date_acte_prevue')
  else if (r === R.offre) acte = prevu('date_acte_prevue')

  let debutTravaux: DateRetenue | null = null
  if (r > R.acte) debutTravaux = reel('date_debut_travaux')
  else if (r >= R.offre) debutTravaux = prevu('date_debut_travaux') ?? (r === R.acte ? estime(acte?.jour ?? compromis?.jour ?? creation, DUREES_ESTIMEES.attente, 'date_debut_travaux') : null)

  let finTravaux: DateRetenue | null = null
  if (r > R.travaux) finTravaux = reel('date_fin_travaux') ?? prevu('date_fin_travaux_prevue')
  else if (r >= R.offre) {
    finTravaux = prevu('date_fin_travaux_prevue')
      ?? (debutTravaux ? estime(debutTravaux.jour, DUREES_ESTIMEES.travaux, 'date_fin_travaux_prevue')
        : r === R.travaux ? estime(acte?.jour ?? creation, DUREES_ESTIMEES.travaux, 'date_fin_travaux_prevue') : null)
  }

  let livraison: DateRetenue | null = null
  if (r >= R.offre) {
    livraison = prevu('date_livraison_prevue')
      ?? (finTravaux ? estime(finTravaux.jour, DUREES_ESTIMEES.deco, 'date_livraison_prevue')
        : r === R.deco ? estime(creation, DUREES_ESTIMEES.deco, 'date_livraison_prevue') : null)
  }

  return { offre, compromis, acte, debutTravaux, finTravaux, livraison }
}

/** Valeur dessinée d'une date qu'on peut glisser (réelle, prévue ou estimée) ; null si elle n'apparaît pas. */
export function valeurDe(o: OperationGantt, cle: CleGantt, aujourdhui: Jour, dates = o.dates): Jour | null {
  if (cle === 'date_limite_pret') return dates.date_limite_pret ? jourDe(dates.date_limite_pret) : null
  const b = bornes(o, aujourdhui, dates)
  const parCle: Record<(typeof CHAINE)[number], DateRetenue | null> = {
    date_compromis_prevue: b.compromis, date_acte_prevue: b.acte, date_debut_travaux: b.debutTravaux,
    date_fin_travaux_prevue: b.finTravaux, date_livraison_prevue: b.livraison,
  }
  return parCle[cle]?.jour ?? null
}

// ─── Segments et jalons ───────────────────────────────────────────────────────

export type StyleSegment = Nature | 'retard' | 'sous_offre'
export interface Segment {
  phase: Phase | 'sous_offre'
  debut: Jour
  fin: Jour
  style: StyleSegment
  /** Partie gauche (pleine) ou droite (à venir) de l'étape en cours, coupée à aujourd'hui. */
  coupe?: 'gauche' | 'droite'
  /** Pas de libellé : l'autre moitié de l'étape en cours, plus large, le porte. */
  muet?: boolean
  /** Retard : jours dépassés et date prévue dépassée. */
  retard?: number
  cle?: CleGantt
}

/** Segments de la barre : étape passée pleine, en cours pleine jusqu'à aujourd'hui, à venir en contour. */
export function segments(o: OperationGantt, aujourdhui: Jour, dates = o.dates): Segment[] {
  const r = rang(o)
  if (r < R.offre) {
    const debut = jourDe(o.creeLe)
    return [{ phase: 'sous_offre', debut: Math.min(debut, aujourdhui), fin: aujourdhui, style: 'sous_offre' }]
  }
  const b = bornes(o, aujourdhui, dates)
  const phases: [Phase, Jour | null, DateRetenue | null][] = [
    ['offre', b.offre, b.compromis],
    ['compromis', b.compromis?.jour ?? null, b.acte],
    ['attente', b.acte?.jour ?? null, b.debutTravaux],
    ['travaux', b.debutTravaux?.jour ?? null, b.finTravaux],
    ['deco', b.finTravaux?.jour ?? null, b.livraison],
  ]
  const debutEstime = (p: Phase) => ({
    offre: false, compromis: b.compromis?.nature === 'estime', attente: b.acte?.nature === 'estime',
    travaux: b.debutTravaux?.nature === 'estime', deco: b.finTravaux?.nature === 'estime',
  }[p])
  const out: Segment[] = []
  const creation = jourDe(o.creeLe)
  let finPrecedente: Jour | null = null
  let apresRetard = false
  for (const [phase, debutBrut, fin] of phases) {
    const rangPhase = rangEtape(ETAPE_DE_PHASE[phase])
    // Début inconnu (étape sautée sans date) : la fin de l'étape d'avant, sinon la création pour l'étape en cours.
    // Après un retard, les étapes suivantes partent d'aujourd'hui : elles ne recouvrent pas les hachures.
    let debut = debutBrut ?? finPrecedente ?? (rangPhase === r ? creation : null)
    if (debut !== null && apresRetard) debut = Math.max(debut, aujourdhui)
    finPrecedente = fin?.jour ?? finPrecedente
    if (debut === null || !fin || fin.jour < debut) continue
    if (fin.jour === debut && phase === 'attente') continue
    const aVenir: StyleSegment = fin.nature === 'estime' || debutEstime(phase) ? 'estime' : 'prevu'
    if (rangPhase < r) {
      out.push({ phase, debut, fin: fin.jour, style: 'reel' })
    } else if (rangPhase > r) {
      out.push({ phase, debut, fin: fin.jour, style: aVenir })
    } else {
      const gauche = Math.min(aujourdhui, fin.jour) - debut
      const droite = fin.jour - Math.max(debut, aujourdhui)
      if (debut < aujourdhui) out.push({ phase, debut, fin: Math.min(aujourdhui, fin.jour), style: 'reel', coupe: fin.jour > aujourdhui ? 'gauche' : undefined, muet: fin.jour > aujourdhui && droite > gauche })
      if (fin.jour > aujourdhui) out.push({ phase, debut: Math.max(debut, aujourdhui), fin: fin.jour, style: aVenir, coupe: debut < aujourdhui ? 'droite' : undefined, muet: debut < aujourdhui && gauche >= droite })
      if (fin.jour < aujourdhui && fin.nature === 'prevu') {
        out.push({ phase, debut: fin.jour, fin: aujourdhui, style: 'retard', retard: aujourdhui - fin.jour, cle: fin.cle })
        apresRetard = true
      }
    }
  }
  return out
}

export type TypeJalon = 'compromis' | 'acte' | 'livraison'
export interface Jalon {
  type: TypeJalon
  jour: Jour
  nature: Nature
  cle?: CleGantt
  /** Date prévue dépassée. */
  depasse: boolean
}
export interface Echeance {
  jour: Jour
  /** Rouge : moins de 7 jours sans accord, ou dépassée sans accord. */
  alerte: boolean
  accordee: boolean
}

/** Losanges : compromis prévu (en Offre validée), acte, livraison. */
export function jalons(o: OperationGantt, aujourdhui: Jour, dates = o.dates): Jalon[] {
  const r = rang(o)
  if (r < R.offre) return []
  const b = bornes(o, aujourdhui, dates)
  const out: Jalon[] = []
  const ajouter = (type: TypeJalon, d: DateRetenue | null, enCours: boolean) => {
    if (!d) return
    out.push({ type, jour: d.jour, nature: d.nature, cle: d.nature === 'reel' ? undefined : d.cle, depasse: enCours && d.nature === 'prevu' && d.jour < aujourdhui })
  }
  if (r === R.offre) ajouter('compromis', b.compromis, true)
  ajouter('acte', b.acte, r <= R.compromis)
  ajouter('livraison', b.livraison, true)
  return out
}

/** Limite d'obtention du prêt, tant que l'acte n'est pas passé. */
export function echeancePret(o: OperationGantt, aujourdhui: Jour, dates = o.dates): Echeance | null {
  if (rang(o) > R.compromis || !dates.date_limite_pret) return null
  const jour = jourDe(dates.date_limite_pret)
  const accordee = !!dates.date_accord_pret
  return { jour, accordee, alerte: !accordee && jour - aujourdhui < ALERTE_PRET_JOURS }
}

/** Un chevauchement : une étape avant la précédente, ou une limite de prêt après l'acte prévu. */
export interface Chevauchement { jour: Jour; texte: string }
export function chevauchements(o: OperationGantt, aujourdhui: Jour, dates = o.dates): Chevauchement[] {
  if (rang(o) < R.offre) return []
  const b = bornes(o, aujourdhui, dates)
  const suite: [DateRetenue | null, string][] = [
    [b.compromis, 'Compromis'], [b.acte, 'Acte'], [b.debutTravaux, 'Début des travaux'], [b.finTravaux, 'Fin des travaux'],
    [b.livraison, 'Livraison'],
  ]
  const out: Chevauchement[] = []
  let precedent: { jour: Jour; libelle: string } | null = null
  for (const [d, libelle] of suite) {
    if (!d || d.nature === 'estime') continue
    if (precedent && d.jour < precedent.jour) out.push({ jour: d.jour, texte: `${libelle} avant ${precedent.libelle.toLowerCase()}` })
    precedent = { jour: d.jour, libelle }
  }
  const pret = echeancePret(o, aujourdhui, dates)
  if (pret && !pret.accordee && b.acte && b.acte.nature !== 'reel' && pret.jour > b.acte.jour) {
    out.push({ jour: pret.jour, texte: 'Limite de prêt après l’acte prévu' })
  }
  return out
}

/** De la première date (offre validée, ou création pour Sous offre) à la dernière dessinée. */
export function etendue(o: OperationGantt, aujourdhui: Jour): [Jour, Jour] {
  const segs = segments(o, aujourdhui)
  const js = jalons(o, aujourdhui)
  const tous = [...segs.flatMap((s) => [s.debut, s.fin]), ...js.map((j) => j.jour)]
  if (tous.length === 0) return [aujourdhui, aujourdhui]
  return [Math.min(...tous), Math.max(...tous)]
}

/** Prochaine date à venir (prévue ou estimée), pour trier les lignes ; Infinity s'il n'y en a pas. */
export function prochaineDate(o: OperationGantt, aujourdhui: Jour): number {
  const b = bornes(o, aujourdhui)
  const v = [b.compromis, b.acte, b.debutTravaux, b.finTravaux, b.livraison].filter((d): d is DateRetenue => !!d && d.nature !== 'reel').map((d) => d.jour)
  const pret = echeancePret(o, aujourdhui)
  if (pret && !pret.accordee) v.push(pret.jour)
  return v.length ? Math.min(...v) : Infinity
}

// ─── Glisser : propagation ────────────────────────────────────────────────────

/** Date minimale d'une prise : jamais avant la date qui la précède. */
function minimum(o: OperationGantt, cle: CleGantt, aujourdhui: Jour, dates: OperationGantt['dates']): Jour {
  const b = bornes(o, aujourdhui, dates)
  const sur = (d: DateRetenue | null) => (d && d.nature !== 'estime' ? d.jour : null)
  const offre = b.offre ?? jourDe(o.creeLe)
  const compromis = sur(b.compromis), acte = sur(b.acte), debut = sur(b.debutTravaux), fin = sur(b.finTravaux)
  switch (cle) {
    case 'date_compromis_prevue': return offre + 1
    case 'date_acte_prevue':
    case 'date_limite_pret': return (compromis ?? offre) + 1
    case 'date_debut_travaux': return acte ?? (compromis ?? offre) + 1
    case 'date_fin_travaux_prevue': return (debut ?? acte ?? compromis ?? offre) + 1
    case 'date_livraison_prevue': return fin ?? debut ?? acte ?? compromis ?? offre
  }
}

export interface Decalage {
  /** Nouvelles dates de l'opération (aperçu). */
  dates: OperationGantt['dates']
  /** Colonnes qui changent, avec leur nouvelle valeur : ce que l'écran enregistre, en une écriture. */
  changements: Partial<Record<CleGantt, string>>
  /** Écart réellement appliqué à la date tenue (après la butée). */
  ecart: number
  /** Dates suivantes décalées par la propagation. */
  suivantes: CleGantt[]
}

/**
 * Déplace une date prévue (ou le chantier) de `delta` jours. Retarder décale
 * du même écart les dates prévues qui suivent et sont saisies (une estimation
 * suit d'elle-même) ; avancer ne décale rien ; `seule` ne déplace que la date
 * tenue. Une date ne recule jamais avant celle qui la précède.
 */
export function decaler(o: OperationGantt, prise: Prise, delta: number, aujourdhui: Jour, seule = false): Decalage {
  const avant = o.dates
  const cles: CleGantt[] = prise === 'chantier' ? ['date_debut_travaux', 'date_fin_travaux_prevue'] : [prise]
  const depart = Object.fromEntries(cles.map((c) => [c, valeurDe(o, c, aujourdhui)])) as Record<CleGantt, Jour | null>
  if (cles.some((c) => depart[c] === null)) return { dates: avant, changements: {}, ecart: 0, suivantes: [] }
  const dates = { ...avant }
  // La butée limite un recul, sans jamais pousser en avant une date qui chevauche déjà (Alt, données reprises)
  let applique = delta
  if (delta < 0) applique = Math.max(delta, Math.min(0, minimum(o, cles[0], aujourdhui, avant) - depart[cles[0]]!))
  if (applique === 0) return { dates: avant, changements: {}, ecart: 0, suivantes: [] }
  for (const c of cles) dates[c] = isoDe(depart[c]! + applique)
  const suivantes: CleGantt[] = []
  if (applique > 0 && !seule && prise !== 'date_limite_pret') {
    const derniere = cles[cles.length - 1] as (typeof CHAINE)[number]
    for (const c of CHAINE.slice(CHAINE.indexOf(derniere) + 1)) {
      if (estAVenir(o, c) && avant[c]) {
        dates[c] = isoDe(jourDe(avant[c] as string) + applique)
        suivantes.push(c)
      }
    }
  }
  const changements: Partial<Record<CleGantt, string>> = {}
  for (const c of [...CHAINE, 'date_limite_pret'] as CleGantt[]) {
    if ((dates[c] ?? null) !== (avant[c] ?? null)) changements[c] = dates[c] as string
  }
  return { dates, changements, ecart: applique, suivantes }
}

// ─── Référence initiale (première date prévue, retrouvée dans le fil) ─────────

export type Reference = Partial<Record<CleGantt, string>>
interface LigneModification { operationId: string; donnees: Record<string, unknown> }

/**
 * Première valeur de chaque date prévue, d'après les lignes « modification »
 * du fil, de la plus ancienne à la plus récente : l'ancienne valeur de la
 * première modification si elle n'était pas vide, sinon la nouvelle. Une date
 * jamais modifiée a pour référence sa valeur actuelle (opérations reprises de
 * Notion comprises, sans historique).
 */
export function referencesInitiales(lignes: LigneModification[]): Map<string, Reference> {
  const refs = new Map<string, Reference>()
  for (const l of lignes) {
    const ref = refs.get(l.operationId) ?? {}
    for (const cle of CHAINE) {
      if (cle in ref) continue
      const paire = l.donnees[cle]
      if (!Array.isArray(paire)) continue
      const [ancienne, nouvelle] = paire as [unknown, unknown]
      const premiere = typeof ancienne === 'string' ? ancienne : typeof nouvelle === 'string' ? nouvelle : null
      if (premiere) ref[cle] = premiere
    }
    refs.set(l.operationId, ref)
  }
  return refs
}

/** Dérive de la dernière date prévue modifiée depuis sa référence (livraison d'abord) ; null si aucune. */
export function derive(o: OperationGantt, reference: Reference | undefined): { cle: CleGantt; jours: number; depuis: string } | null {
  if (!reference) return null
  for (const cle of [...CHAINE].reverse()) {
    const ref = reference[cle], actuelle = o.dates[cle]
    if (ref && actuelle && estGlissable(o, cle) && ref !== actuelle) return { cle, jours: jourDe(actuelle) - jourDe(ref), depuis: ref }
  }
  return null
}

// ─── Échelle ──────────────────────────────────────────────────────────────────

export type Echelle = 'jours' | 'semaines' | 'mois' | 'trimestres'
export const ECHELLES: Echelle[] = ['jours', 'semaines', 'mois', 'trimestres']
export const LIBELLES_ECHELLE: Record<Echelle, string> = { jours: 'Jours', semaines: 'Semaines', mois: 'Mois', trimestres: 'Trimestres' }
type TypeUnite = 'jour' | 'semaine' | 'mois' | 'trimestre' | 'annee'
/** Pixels par jour et unités de l'en-tête (bas : colonnes, haut : regroupement). */
export const NIVEAUX: Record<Echelle, { pixelsParJour: number; bas: TypeUnite; haut: TypeUnite }> = {
  jours: { pixelsParJour: 30, bas: 'jour', haut: 'mois' },
  semaines: { pixelsParJour: 9, bas: 'semaine', haut: 'mois' },
  mois: { pixelsParJour: 3.4, bas: 'mois', haut: 'annee' },
  trimestres: { pixelsParJour: 1.25, bas: 'trimestre', haut: 'annee' },
}
/** Niveaux d'en-tête pour une échelle libre (« Tout voir »). */
export function niveauxPour(pixelsParJour: number): { bas: TypeUnite; haut: TypeUnite } {
  const e: Echelle = pixelsParJour >= 22 ? 'jours' : pixelsParJour >= 6 ? 'semaines' : pixelsParJour >= 2 ? 'mois' : 'trimestres'
  return NIVEAUX[e]
}

const debutMois = (j: Jour) => { const d = date(j); return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / MS_JOUR) }
const plusMois = (j: Jour, n: number) => { const d = date(j); return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1) / MS_JOUR) }
const debutSemaine = (j: Jour) => j - ((jourSemaine(j) + 6) % 7)
export function semaineIso(j: Jour): number {
  const jeudi = j + 3 - ((jourSemaine(j) + 6) % 7)
  const quatreJanvier = Math.round(Date.UTC(date(jeudi).getUTCFullYear(), 0, 4) / MS_JOUR)
  return 1 + Math.round((jeudi - quatreJanvier - 3 + ((jourSemaine(quatreJanvier) + 6) % 7)) / 7)
}

/** Fenêtre du Gantt : du premier jour du mois avant la première date au dernier jour du mois après la dernière, aujourd'hui compris. */
export function fenetre(etendues: [Jour, Jour][], aujourdhui: Jour): { debut: Jour; fin: Jour } {
  let a = aujourdhui - 30, b = aujourdhui + 180
  for (const [x, y] of etendues) { a = Math.min(a, x); b = Math.max(b, y) }
  return { debut: debutMois(a - 10), fin: plusMois(b + 20, 1) }
}

export interface Unite { debut: Jour; fin: Jour; libelle: string }
export function unites(type: TypeUnite, debut: Jour, fin: Jour, pixelsParJour: number): Unite[] {
  const out: Unite[] = []
  const pousser = (a: Jour, b: Jour) => out.push({ debut: a, fin: b, libelle: libelleUnite(type, a, pixelsParJour) })
  if (type === 'jour') for (let j = debut; j < fin; j++) pousser(j, j + 1)
  if (type === 'semaine') for (let j = debutSemaine(debut); j < fin; j += 7) pousser(j, j + 7)
  if (type === 'mois') for (let j = debutMois(debut); j < fin; j = plusMois(j, 1)) pousser(j, plusMois(j, 1))
  if (type === 'trimestre') {
    let j = debutMois(debut)
    while (date(j).getUTCMonth() % 3) j = plusMois(j, -1)
    for (; j < fin; j = plusMois(j, 3)) pousser(j, plusMois(j, 3))
  }
  if (type === 'annee') {
    let j = Math.round(Date.UTC(date(debut).getUTCFullYear(), 0, 1) / MS_JOUR)
    for (; j < fin; ) { const s = Math.round(Date.UTC(date(j).getUTCFullYear() + 1, 0, 1) / MS_JOUR); pousser(j, s); j = s }
  }
  return out
}
function libelleUnite(type: TypeUnite, j: Jour, pixelsParJour: number): string {
  const d = date(j)
  switch (type) {
    case 'jour': return pixelsParJour >= 24 ? `${JOURS[d.getUTCDay()].slice(0, 1).toUpperCase()} ${d.getUTCDate()}` : String(d.getUTCDate())
    case 'semaine': return pixelsParJour * 7 >= 70 ? `S${semaineIso(j)} · ${d.getUTCDate()}/${d.getUTCMonth() + 1}` : `S${semaineIso(j)}`
    case 'mois': return pixelsParJour * 30 >= 160 ? `${MOIS_LONGS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : pixelsParJour * 30 >= 70 ? MOIS_LONGS[d.getUTCMonth()] : MOIS[d.getUTCMonth()]
    case 'trimestre': return `T${Math.floor(d.getUTCMonth() / 3) + 1}`
    case 'annee': return String(d.getUTCFullYear())
  }
}
/** En-tête haut des échelles Jours et Semaines : « décembre 2026 ». */
export const libelleMois = (j: Jour) => `${MOIS_LONGS[date(j).getUTCMonth()]} ${date(j).getUTCFullYear()}`

// ─── Charge ───────────────────────────────────────────────────────────────────

export interface CaseCharge { debut: Jour; fin: Jour; operations: number; jalons: number }
/** Opérations en cours et jalons (compromis, acte, livraison) de chaque période. */
export function charge(ops: OperationGantt[], periodes: Unite[], aujourdhui: Jour): CaseCharge[] {
  // De l'offre validée à la livraison prévue : une opération Sous offre ne compte pas ; un jalon estimé non plus
  const pre = ops.filter((o) => rang(o) >= R.offre)
    .map((o) => ({ etendue: etendue(o, aujourdhui), jalons: jalons(o, aujourdhui).filter((j) => j.nature !== 'estime').map((j) => j.jour) }))
  return periodes.map((u) => ({
    debut: u.debut,
    fin: u.fin,
    operations: pre.filter((p) => p.etendue[0] < u.fin && p.etendue[1] >= u.debut).length,
    jalons: pre.reduce((s, p) => s + p.jalons.filter((j) => j >= u.debut && j < u.fin).length, 0),
  }))
}
/** Jalons de l'équipe par période, par type. */
export function jalonsParPeriode(ops: OperationGantt[], periodes: Unite[], aujourdhui: Jour): Record<TypeJalon, number>[] {
  const tous = ops.flatMap((o) => jalons(o, aujourdhui)).filter((j) => j.nature !== 'estime')
  return periodes.map((u) => {
    const c: Record<TypeJalon, number> = { compromis: 0, acte: 0, livraison: 0 }
    for (const j of tous) if (j.jour >= u.debut && j.jour < u.fin) c[j.type]++
    return c
  })
}
