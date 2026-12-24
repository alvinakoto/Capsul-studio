// ============================================================
// Fiche d'une opération : frise des étapes, dates à suivre
// ============================================================
// Règles pures de la fiche (lot 2 de la reprise de l'interface, décembre 2026), testées par test/operations.ts :
// « où en est-on, qu'est-ce qui vient ». Les échéances et les dates à compléter gardent les règles des listes
// (prochaineEcheance, datesACompleter). Importer, ne jamais recopier.

import { DATES_OPERATION, ETAPES, LIBELLES_ETAPE, jalon, rangEtape, type DateOperation, type Etape } from './suivi'
import type { Operation } from '@/lib/supabase/operations'
import { jourEtMois } from '@/lib/utils/dates'

type DonneesFiche = Pick<Operation, 'etape' | 'statut' | 'nature' | 'dates' | 'dateCloture' | 'financementMode'>

const ouverte = (o: Pick<Operation, 'statut'>) => o.statut === 'en_cours' || o.statut === 'standby'

/** « Compromis depuis le 16 novembre », ou l'étape seule quand sa date n'est pas saisie. */
export function situationEtape(o: Pick<Operation, 'etape' | 'nature'>, dateDe: (cle: DateOperation) => string | null): string {
  const cle = jalon(o.etape, o.nature).evenement
  const date = cle && dateDe(cle)
  return `${LIBELLES_ETAPE[o.etape]}${date ? ` depuis le ${jourEtMois(date)}` : ''}`
}

// ─── Frise ────────────────────────────────────────────────────────────────────

export interface PasFrise {
  etape: Etape
  libelle: string
  /** Franchie, en cours, ou à venir. */
  etat: 'fait' | 'ici' | 'avenir'
  /** Date qui se lit sous l'étape : celle où elle a commencé, ou celle prévue pour une étape à venir. */
  date: string | null
  /** Colonne de la date où l'étape a commencé, à compléter si elle manque ; null pour « Sous offre ». */
  cle: DateOperation | null
}

const LIBELLES_FRISE: Record<Etape, string> = {
  sous_offre: 'Sous offre',
  offre_validee: 'Offre validée',
  compromis: 'Compromis',
  acte_authentique: 'Acte',
  travaux: 'Travaux',
  decoration: 'Décoration',
  terminee: 'Livraison',
}

/** Date prévue d'une étape à venir. */
const DATE_PREVUE: Partial<Record<Etape, DateOperation>> = {
  compromis: 'date_compromis_prevue',
  acte_authentique: 'date_acte_prevue',
  travaux: 'date_debut_travaux',
  decoration: 'date_fin_travaux_prevue',
  terminee: 'date_livraison_prevue',
}

/**
 * Les étapes du dossier, de l'offre validée à la livraison (la revente pour un achat-revente). « Sous offre »
 * n'apparaît que tant que l'opération y est : ensuite, elle n'apprend plus rien.
 */
export function friseOperation(o: DonneesFiche): PasFrise[] {
  const rang = rangEtape(o.etape)
  return ETAPES.filter((e) => e !== 'sous_offre' || o.etape === 'sous_offre').map((etape) => {
    const r = rangEtape(etape)
    // Une opération terminée a franchi toutes ses étapes, livraison comprise
    const etat = r < rang || o.etape === 'terminee' ? 'fait' : r === rang ? 'ici' : 'avenir'
    const cle = jalon(etape, o.nature).evenement
    const prevue = DATE_PREVUE[etape]
    const date = etat === 'avenir'
      ? (prevue ? o.dates[prevue] : null)
      : (cle ? o.dates[cle] : null) ?? (etape === 'terminee' ? o.dateCloture : null)
    return { etape, libelle: etape === 'terminee' && o.nature === 'marchand' ? 'Revente' : LIBELLES_FRISE[etape], etat, date, cle }
  })
}

// ─── Dates à suivre ───────────────────────────────────────────────────────────

/**
 * Dates prévues qui comptent depuis l'étape en cours, dans l'ordre du dossier : ce que le bandeau montre, ou
 * propose d'ajouter. La limite de prêt n'est plus à suivre une fois le prêt accordé, ni pour un achat comptant.
 */
export function datesASuivre(o: DonneesFiche): DateOperation[] {
  if (!ouverte(o)) return []
  switch (o.etape) {
    case 'sous_offre': return []
    case 'offre_validee': return ['date_compromis_prevue', 'date_acte_prevue']
    case 'compromis': return [
      ...(o.dates.date_accord_pret || o.financementMode === 'comptant' ? [] : ['date_limite_pret' as const]),
      'date_acte_prevue',
    ]
    case 'acte_authentique': return ['date_debut_travaux', 'date_fin_travaux_prevue', 'date_livraison_prevue']
    case 'travaux': return ['date_fin_travaux_prevue', 'date_livraison_prevue']
    case 'decoration': return ['date_livraison_prevue']
    case 'terminee': return []
  }
}

/**
 * Les deux dates du bandeau : la prochaine échéance (ou, sans échéance, la première date qui manque), puis la
 * suivante, saisie ou à ajouter. `echeance` : la date qui porte la prochaine échéance, null sans échéance.
 */
export function datesDuBandeau(o: DonneesFiche, echeance: DateOperation | null, aEcheance: boolean): { premiere: DateOperation | null; seconde: DateOperation | null } {
  const suivies = datesASuivre(o)
  const premiere = echeance ?? (aEcheance ? null : suivies.find((d) => !o.dates[d]) ?? null)
  return { premiere, seconde: suivies.find((d) => d !== premiere) ?? null }
}

/**
 * Dates saisies montrées dans la colonne « Dates » : celles de l'étape en cours et tout ce qui est prévu ensuite.
 * Les étapes franchies se lisent sur la frise ; les autres (compromis prévu, limite de prêt passée…) dans « Tout
 * modifier ».
 */
export function datesDeLaColonne(o: DonneesFiche): DateOperation[] {
  const rang = rangEtape(o.etape)
  const montrees = new Set<DateOperation>()
  for (const etape of ETAPES) {
    if (rangEtape(etape) < rang) continue
    const { evenement, prevues } = jalon(etape, o.nature)
    for (const d of [evenement, ...prevues]) if (d && o.dates[d]) montrees.add(d)
  }
  // Ce que le bandeau suit et qui est saisi (la livraison prévue pendant les travaux)
  for (const d of datesASuivre(o)) if (o.dates[d]) montrees.add(d)
  if (o.dates.date_accord_pret) montrees.delete('date_limite_pret')
  return DATES_OPERATION.filter((d) => montrees.has(d))
}

/** Dates que la fiche peut porter, dans l'ordre du dossier : la revente seulement pour un achat-revente. */
export const GROUPES_DATES: { titre: string; dates: DateOperation[] }[] = [
  { titre: 'Offre et compromis', dates: ['date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret'] },
  { titre: 'Acte', dates: ['date_acte_prevue', 'date_acte'] },
  { titre: 'Travaux et livraison', dates: ['date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux', 'date_livraison_prevue', 'date_livraison'] },
  { titre: 'Revente', dates: ['date_revente'] },
]
