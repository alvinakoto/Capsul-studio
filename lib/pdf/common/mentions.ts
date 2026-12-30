// ============================================================
// PDF — Mentions de protection (fiche commerciale, rapport, diagnostic)
// ============================================================
// Source unique des textes, affichés dans l'encart « À savoir » (Encart.tsx) :
// une correction (direction, juriste) se fait ici et s'applique aux trois
// documents. Ne jamais recopier un de ces textes dans un composant.
//
// Textes de Lucas (décembre 2026), repris mot pour mot : estimations
// locatives, vérification avant compromis, 2e phrase du financement. La 1re
// phrase du financement est rendue dynamique (taux et durée du projet) : la
// version « taux moyen sur 20 ans du trimestre de référence » était inexacte
// pour les taux saisis par le chargé et pour les crédits sur 25 ans.
// Tous les flux étant avant impôt (fiscalité hors périmètre), les mentions
// le disent sans vocabulaire fiscal.

import { SOCIETE } from '@/lib/data/societe'

// ─── Financement ──────────────────────────────────────────────────────────────

/**
 * Financement, fiche et rapport. `taux` est déjà formaté comme dans le tableau
 * de la même page ; `estime` = interrupteur « Estimation » du taux.
 */
export function mentionFinancement(taux: string, dureeAnnees: number, estime: boolean): string {
  const source = estime ? ", estimé d'après les taux moyens observés au moment de l'étude" : ''
  return (
    `La simulation retient un taux de ${taux} sur ${dureeAnnees} ans${source}. ` +
    'Le taux applicable à votre projet et le montant de vos mensualités seront à confirmer ' +
    'auprès de votre banque ou de votre courtier. ' +
    'Frais de dossier et de garantie du prêt non inclus.'
  )
}

/** Financement, diagnostic : le taux a été saisi par le prospect, pas choisi par Capsul. */
export function mentionFinancementDiagnostic(taux: string, dureeAnnees: number): string {
  return (
    `Simulation établie avec le taux de ${taux} sur ${dureeAnnees} ans saisi sur notre simulateur. ` +
    'Le taux applicable à votre projet et le montant de vos mensualités seront à confirmer ' +
    'auprès de votre banque ou de votre courtier.'
  )
}

/** Rapport, page Amortissement. */
export const MENTION_ECHEANCIER =
  "Échéancier indicatif, établi sur le taux de la simulation : l'échéancier définitif figurera dans l'offre de prêt de votre banque."

// ─── Loyers ───────────────────────────────────────────────────────────────────

export const MENTION_LOYERS =
  "Les estimations de revenus locatifs, en longue comme en courte durée, s'appuient sur les données internes de CAPSUL, " +
  'les résultats observés sur des projets comparables réalisés pour nos clients et les recommandations de nos partenaires locaux. ' +
  "Elles ne constituent pas une garantie de loyer, de taux d'occupation ou de prix par nuit."

/** Courte durée : en-tête en gras, puis le texte. */
export const MENTION_COURTE_DUREE = {
  tete: 'Location courte durée',
  texte:
    "selon la commune et le règlement de copropriété, elle peut nécessiter une déclaration ou un enregistrement en mairie, " +
    "voire une autorisation de changement d'usage. Sa faisabilité pour ce bien est à vérifier avant le compromis.",
}

// ─── Estimations, impôt, compromis ───────────────────────────────────────────

export const MENTION_VERIFICATION_COMPROMIS =
  'Les éléments estimatifs de cette simulation financière seront vérifiés et, si nécessaire, actualisés avant la signature du compromis de vente.'

export const MENTION_IMPOT =
  "L'imposition des loyers dépend de votre situation personnelle et n'est pas prise en compte dans cette simulation."

/** Ligne du bandeau navy de la page Scénario (fiche). */
export const MENTION_AVANT_IMPOT_BANDEAU = 'Montants avant impôt, établis sur les estimations détaillées ci-dessous.'

/** Notes sous les chiffres de la couverture (fiche). */
export const NOTE_ESTIMATION = 'Estimation'

// ─── Bilan mensuel (fiche, page Scénario) ─────────────────────────────────────

export const BILAN_EXCEDENT = 'Selon ces estimations, les loyers couvrent les charges et la mensualité de crédit.'
export const BILAN_EFFORT = "Effort d'épargne à prévoir chaque mois, avant impôt. Il contribue au remboursement du capital emprunté."

// ─── Travaux et DPE (fiche) ───────────────────────────────────────────────────

export const LIBELLE_DPE_VISE = 'DPE visé (objectif)'
/** Sous les pastilles DPE du bandeau Travaux : tient sur une ligne, la phrase complète est dans l'encart. */
export const NOTE_DPE_VISE = 'Objectif, à confirmer par un DPE'
export const MENTION_BUDGET_TRAVAUX =
  'Budget travaux estimé avant les devis définitifs des entreprises : il sera confirmé par les devis signés.'
export const MENTION_DPE_VISE =
  'Le DPE visé est un objectif : seul le diagnostic réalisé après les travaux par un professionnel certifié fera foi.'

// ─── Projection patrimoniale (rapport) ────────────────────────────────────────

export const MENTION_PROJECTION =
  'Projection indicative, non contractuelle. Hypothèses : revalorisation du bien de 0 % par an (conservateur) ou de 2 % par an (réaliste), ' +
  'loyers et charges constants sur 20 ans. Montants avant impôt sur les revenus et sur la plus-value, hors frais de revente. ' +
  "La valeur d'un bien peut aussi baisser."

// ─── Diagnostic (simulateur du site, envoyé automatiquement par Make) ─────────

export const DIAG_AUTOMATIQUE =
  'Simulation générée automatiquement à partir des seules informations saisies sur notre simulateur, sans vérification ni visite du bien par Capsul. ' +
  'Elle ne constitue pas un conseil en investissement, fiscal ou juridique.'
export const DIAG_VERDICT =
  'Verdict calculé automatiquement à partir de vos saisies, sans tenir compte de votre situation personnelle.'
export const DIAG_LEVIERS =
  'Pistes générales à étudier avec un professionnel : elles ne constituent pas une recommandation personnalisée.'
export const DIAG_IMPOT =
  "Ce cash-flow est calculé avant impôt. L'imposition des loyers dépend de votre situation personnelle et n'est pas prise en compte."
export const DIAG_EVOLUTIONS_PASSEES =
  "Les évolutions passées ne préjugent pas des évolutions futures ; la valeur d'un bien peut aussi baisser."

/** Projection « Dans le temps » du diagnostic (suivie de DIAG_EVOLUTIONS_PASSEES). */
export const DIAG_PROJECTION =
  'Projection indicative : loyers et charges constants, sans revalorisation du bien, avant impôt et hors frais de revente.'

/** Sources de la page « La ville » du diagnostic (texte de l'ancienne page Marché). */
export const DIAG_SOURCES_MARCHE =
  "Sources : données issues des observations terrain de Capsul, complétées par MeilleursAgents, SeLoger, Orpi et les statistiques DVF (mise à jour avril 2026). " +
  "Ces chiffres sont indicatifs et peuvent varier selon le quartier, l'état du bien et la période de transaction. Ils ne constituent pas un conseil d'investissement."

/** Dernière page du diagnostic : identification de Capsul (adresse de contact du site). */
export const MENTIONS_LEGALES_DIAGNOSTIC =
  `${SOCIETE.nom} · SIRET ${SOCIETE.siret} · ${SOCIETE.adresse} · www.${SOCIETE.site} · contact@${SOCIETE.site} · 09 78 81 03 30`
