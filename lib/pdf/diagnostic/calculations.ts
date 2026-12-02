import type {
  AnneeCredit,
  DiagnosticPayload,
  DiagnosticPayloadRaw,
  Jalon,
  MarcheCascade,
} from './types';
import { fmtInt, toNumber } from './format';
import { REALISATIONS, type Realisation } from '@/lib/data/realisations';
import { findRealisationPhotoPath } from '@/lib/pdf/common/realisationPhoto';

const NUMERIC_KEYS: Array<keyof DiagnosticPayloadRaw> = [
  'rentabiliteBrute',
  'rentabiliteNette',
  'cashFlowMensuel',
  'cashFlowAnnuel',
  'mensualiteTotale',
  'coutTotalAcquisition',
  'capitalEmprunte',
  'fraisNotaire',
  'coutTotalCredit',
  'prixBien',
  'apport',
  'dureeAnnees',
  'tauxInteret',
  'tauxMensuel',
  'mensualiteCredit',
  'interetsMois',
  'capitalMois',
  'assuranceMensuelle',
  'loyerMensuel',
  'loyerAnnuelNet',
  'taxeFonciere',
  'chargesCoproMensuelles',
  'assurancePnoAnnuelle',
  'recettesMensuelles',
  'depensesMensuelles',
];

/** Coerce tous les champs numériques du payload brut (webhook → JSON). */
export function normalizePayload(raw: DiagnosticPayloadRaw): DiagnosticPayload {
  const out: Record<string, unknown> = { ...raw };
  for (const key of NUMERIC_KEYS) {
    out[key] = toNumber(raw[key]) ?? 0;
  }
  return out as DiagnosticPayload;
}

/** Vacance locative retenue par le simulateur : 5 % du loyer. */
export const TAUX_VACANCE = 0.05;

// ─── Textes ───────────────────────────────────────────────────────────────────

/** Prénom tel qu'affiché : majuscule initiale (« france » → « France »). */
export function prenomAffiche(p: DiagnosticPayload): string {
  const prenom = (p.prenom || '').trim();
  return prenom.charAt(0).toUpperCase() + prenom.slice(1);
}

/** « 1 décembre 2026 » → « 1er décembre 2026 ». */
export function dateLisible(p: DiagnosticPayload): string {
  return (p.dateRapport || '').replace(/^1 /, '1er ');
}

/** Année civile de la simulation, lue dans la date formatée par Framer. */
export function anneeDuRapport(p: DiagnosticPayload): number {
  const m = (p.dateRapport || '').match(/(\d{4})/);
  return m ? Number(m[1]) : new Date().getFullYear();
}

/** Le simulateur finance prix + travaux (crédit + apport) : les frais de notaire restent à part. */
export function coutTotalProjet(p: DiagnosticPayload): number {
  return p.coutTotalAcquisition + p.fraisNotaire;
}

export function aUnCredit(p: DiagnosticPayload): boolean {
  return p.capitalEmprunte > 0 && p.dureeAnnees > 0;
}

/** Seuil du simulateur (SimulateurRentabilite.tsx, Framer) entre « autofinancé », « équilibre » et « effort ». */
const SEUIL_EQUILIBRE = 100;

/**
 * Titre de la page « L'essentiel », tiré du cash-flow. '\n' marque un retour
 * à la ligne voulu.
 */
export function titreVerdict(p: DiagnosticPayload): { debut: string[]; chiffre: string; fin: string } {
  // Mêmes seuils que le verdict affiché par le simulateur du site (±100 €),
  // pour que l'écran et le rapport disent la même chose.
  const cf = Math.round(p.cashFlowMensuel);
  if (cf >= SEUIL_EQUILIBRE) {
    return { debut: ["Votre projet s'autofinance :", '\n', 'il dégage'], chiffre: `${fmtInt(cf)} €`, fin: 'par mois.' };
  }
  if (cf >= 0) {
    return { debut: ["Votre projet est à l'équilibre :", '\n', 'il dégage'], chiffre: `${fmtInt(cf)} €`, fin: 'par mois.' };
  }
  if (cf >= -SEUIL_EQUILIBRE) {
    return { debut: ["Votre projet est presque à l'équilibre :", '\n', 'il vous demande'], chiffre: `${fmtInt(-cf)} €`, fin: 'par mois.' };
  }
  return { debut: ["Votre projet demande un effort d'épargne de"], chiffre: `${fmtInt(-cf)} €`, fin: 'par mois.' };
}

// ─── Crédit ──────────────────────────────────────────────────────────────────

/**
 * Échéancier exact, mois par mois, regroupé par année. Le dernier mois solde les
 * écarts d'arrondi de la mensualité. (L'ancien rapport approximait les intérêts
 * d'une année sur le capital restant du début d'année.)
 */
export function amortissement(p: DiagnosticPayload): AnneeCredit[] {
  const n = Math.round(p.dureeAnnees * 12);
  if (!aUnCredit(p) || n <= 0) return [];
  const r = p.tauxInteret / 100 / 12;
  const calculee = r === 0 ? p.capitalEmprunte / n : (p.capitalEmprunte * r) / (1 - Math.pow(1 + r, -n));
  const mensualite = p.mensualiteCredit > 0 ? p.mensualiteCredit : calculee;

  const annees: AnneeCredit[] = [];
  let restant = p.capitalEmprunte;
  let capitalAnnee = 0;
  let interetsAnnee = 0;
  for (let m = 1; m <= n; m++) {
    const interets = restant * r;
    const capital = m === n ? restant : Math.min(restant, mensualite - interets);
    restant -= capital;
    capitalAnnee += capital;
    interetsAnnee += interets;
    if (m % 12 === 0 || m === n) {
      annees.push({
        annee: Math.ceil(m / 12),
        capital: Math.round(capitalAnnee),
        interets: Math.round(interetsAnnee),
        restantDu: Math.max(0, Math.round(restant)),
      });
      capitalAnnee = 0;
      interetsAnnee = 0;
    }
  }
  return annees;
}

// ─── Le mois : du loyer au cash-flow ─────────────────────────────────────────

/**
 * Cascade du mois. Les montants affichés s'additionnent exactement au cash-flow
 * du simulateur : l'écart d'arrondi est réparti sur les lignes dont la partie
 * décimale est la plus forte (plus fort reste, comme mensualiserSansEcart).
 */
export function cascadeMensuelle(p: DiagnosticPayload): MarcheCascade[] {
  const loyer = Math.round(p.loyerMensuel);
  const postes = [
    { libelle: 'Vacance locative', detail: '5 % du loyer, un peu moins de trois semaines sans locataire par an', exact: p.loyerMensuel * TAUX_VACANCE },
    { libelle: 'Charges de copropriété', detail: 'Part du propriétaire', exact: p.chargesCoproMensuelles },
    { libelle: 'Taxe foncière', detail: `${fmtInt(p.taxeFonciere)} € par an, ramenés au mois`, exact: p.taxeFonciere / 12 },
    { libelle: 'Assurance PNO', detail: 'Assurance propriétaire non occupant', exact: p.assurancePnoAnnuelle / 12 },
    { libelle: 'Mensualité de crédit', detail: 'Capital, intérêts et assurance emprunteur', exact: p.mensualiteTotale },
  ];

  const cible = loyer - Math.round(p.cashFlowMensuel); // total des retraits affichés
  const bas = postes.map((x) => Math.floor(Math.max(0, x.exact)));
  let reste = cible - bas.reduce((a, b) => a + b, 0);
  let montants: number[];
  if (reste >= 0 && reste <= postes.length) {
    montants = [...bas];
    const ordre = postes
      .map((x, i) => ({ i, frac: Math.max(0, x.exact) - bas[i] }))
      .sort((a, b) => b.frac - a.frac);
    for (const { i } of ordre) {
      if (reste <= 0) break;
      montants[i] += 1;
      reste -= 1;
    }
  } else {
    // Payload incohérent (cash-flow saisi à la main ?) : arrondi simple
    montants = postes.map((x) => Math.round(x.exact));
  }

  const lignes: MarcheCascade[] = [{ libelle: 'Loyer', montant: loyer, type: 'depart' }];
  postes.forEach((x, i) => {
    if (montants[i] !== 0) lignes.push({ libelle: x.libelle, detail: x.detail, montant: -montants[i], type: 'retrait' });
  });
  lignes.push({ libelle: 'Cash-flow', montant: Math.round(p.cashFlowMensuel), type: 'resultat' });
  return lignes;
}

/**
 * Loyer qui annule le cash-flow, avec les mêmes charges, le même crédit et la même
 * vacance que le simulateur. Arrondi aux 10 € supérieurs (« environ »).
 */
export function loyerEquilibre(p: DiagnosticPayload): number {
  const sorties = p.mensualiteTotale + p.chargesCoproMensuelles + p.taxeFonciere / 12 + p.assurancePnoAnnuelle / 12;
  return Math.ceil(sorties / (1 - TAUX_VACANCE) / 10) * 10;
}

// ─── Dans le temps ────────────────────────────────────────────────────────────

/**
 * Projection jusqu'à la fin du crédit, tous les 5 ans. Hypothèses prudentes et
 * dites dans la mention : loyers et charges constants, aucune revalorisation du
 * bien, avant impôt. « Possédé » = coût d'achat (travaux compris) − capital
 * restant dû ; « versé » = apport + frais de notaire + effort cumulé.
 */
export function projectionCredit(p: DiagnosticPayload, credit: AnneeCredit[]): { jalons: Jalon[]; fin: Jalon } {
  const debut = anneeDuRapport(p);
  const duree = Math.max(1, credit.length || Math.round(p.dureeAnnees));
  const effortAnnuel = Math.max(0, -p.cashFlowAnnuel);
  const excedentAnnuel = Math.max(0, p.cashFlowAnnuel);
  const jalon = (a: number): Jalon => {
    const restantDu = credit[a - 1]?.restantDu ?? 0;
    return {
      annee: a,
      calendrier: debut + a,
      possede: Math.round(p.coutTotalAcquisition - restantDu),
      verse: Math.round(p.apport + p.fraisNotaire + effortAnnuel * a),
      excedent: Math.round(excedentAnnuel * a),
      restantDu,
    };
  };
  const annees = [5, 10, 15, 20, 25, 30].filter((a) => a < duree);
  annees.push(duree);
  return { jalons: annees.map(jalon), fin: jalon(duree) };
}

// ─── Réalisations ─────────────────────────────────────────────────────────────

/** Projet de Lucas Ulmann, dirigeant de Capsul : jamais présenté comme une réalisation client. */
const REALISATIONS_EXCLUES = new Set(['lucas-troyes']);

export type RealisationRapport = Realisation & { photo: string };

/** Écart relatif entre deux budgets : 100 k€ contre 150 k€ pèse autant que 300 k€ contre 450 k€. */
const ecartBudget = (a: number, b: number) => Math.abs(Math.log(Math.max(a, 1) / Math.max(b, 1)));

/** Une réalisation de la ville du prospect passe en tête si son budget reste dans cette fourchette. */
const ECART_MAX_MEME_VILLE = Math.log(1.4);

const sansAccent = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Les réalisations au budget le plus proche de celui du prospect, avec photo.
 * La première (grande photo de la mosaïque) est un projet de sa ville quand il
 * y en a un à moins de 40 % d'écart de budget ; les autres suivent par budget.
 */
export function realisationsProches(budget: number, ville: string | null = null, nombre = 3): RealisationRapport[] {
  const parBudget = REALISATIONS
    .filter((r) => !REALISATIONS_EXCLUES.has(r.slug))
    .map((r) => ({ ...r, photo: findRealisationPhotoPath(r.slug) }))
    .filter((r): r is RealisationRapport => r.photo !== null)
    .sort((a, b) => ecartBudget(a.budgetTotal, budget) - ecartBudget(b.budgetTotal, budget));
  const locale = ville
    ? parBudget.find((r) => sansAccent(r.ville) === sansAccent(ville) && ecartBudget(r.budgetTotal, budget) <= ECART_MAX_MEME_VILLE)
    : undefined;
  return (locale ? [locale, ...parBudget.filter((r) => r !== locale)] : parBudget).slice(0, nombre);
}
