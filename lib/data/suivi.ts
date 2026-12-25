// ============================================================
// Suivi des clients et des opérations (v2) : codes et libellés
// ============================================================
// La base stocke des codes (text + CHECK), jamais un libellé. Chaque liste
// reprend les valeurs et l'ordre des contraintes des migrations
// (supabase/migrations/*_v2_squelette.sql, *_v2_socle.sql) : test/suivi.ts les
// compare. Importer, ne jamais recopier.

// ─── Étapes d'une opération ───────────────────────────────────────────────────
// Ordre fixe, défini ici et dans private.rang_etape (même liste, même ordre).

export const ETAPES = [
  'sous_offre', 'offre_validee', 'compromis', 'acte_authentique', 'travaux', 'decoration', 'terminee',
] as const
export type Etape = (typeof ETAPES)[number]

export const LIBELLES_ETAPE: Record<Etape, string> = {
  sous_offre: 'Sous offre',
  offre_validee: 'Offre validée',
  compromis: 'Compromis',
  acte_authentique: 'Acte authentique',
  travaux: 'Travaux',
  decoration: 'Décoration',
  terminee: 'Terminée',
}

/** Pour une place étroite (en-têtes de colonnes). */
export const LIBELLES_ETAPE_COURTS: Record<Etape, string> = { ...LIBELLES_ETAPE, acte_authentique: 'Acte' }

/** Rang d'une étape, 1 pour sous_offre, 7 pour terminee (comme private.rang_etape). */
export function rangEtape(etape: Etape): number {
  return ETAPES.indexOf(etape) + 1
}

// ─── Clients ──────────────────────────────────────────────────────────────────

/** Statuts saisis (colonne clients.statut). */
export const STATUTS_CLIENT = ['libre', 'sous_proposition', 'standby', 'off', 'termine'] as const
export type StatutClient = (typeof STATUTS_CLIENT)[number]

/** Statuts déduits des opérations en cours (vue clients_liste, sprint 2) : jamais saisis. */
export const STATUTS_CLIENT_DEDUITS = ['sous_offre', 'sous_projet'] as const
export type StatutClientDeduit = (typeof STATUTS_CLIENT_DEDUITS)[number]

/** Les 7 statuts de Notion. */
export const LIBELLES_STATUT_CLIENT: Record<StatutClient | StatutClientDeduit, string> = {
  libre: 'Libre',
  sous_proposition: 'Sous proposition',
  sous_offre: 'Sous offre',
  sous_projet: 'Sous projet',
  standby: 'Standby',
  off: 'OFF',
  termine: 'Terminé',
}

/** Client encore accompagné : ni terminé, ni OFF. La liste des clients s'ouvre sur eux. */
export function estClientActif(statut: string): boolean {
  return statut !== 'termine' && statut !== 'off'
}

export const TYPES_CLIENT = ['particulier', 'societe', 'interne'] as const
export type TypeClient = (typeof TYPES_CLIENT)[number]

export const LIBELLES_TYPE_CLIENT: Record<TypeClient, string> = {
  particulier: 'Particulier',
  societe: 'Société',
  interne: 'Interne',
}

/** Origines dans l'ordre de la base. « inconnue » est réservée à la reprise de Notion (la base la refuse ailleurs). */
export const ORIGINES = [
  'site', 'publicite', 'recommandation_client', 'partenaire', 'linkedin', 'reseaux_sociaux', 'reseau_equipe', 'autre', 'inconnue',
] as const
export type Origine = (typeof ORIGINES)[number]

/** Origines proposées à la saisie : toutes sauf « inconnue » (erreur origine_obligatoire sinon). */
export const ORIGINES_SAISIES = ORIGINES.filter((o): o is Exclude<Origine, 'inconnue'> => o !== 'inconnue')
export type OrigineSaisie = Exclude<Origine, 'inconnue'>

export const LIBELLES_ORIGINE: Record<Origine, string> = {
  site: 'Site',
  publicite: 'Publicité',
  recommandation_client: 'Recommandation client',
  partenaire: 'Partenaire',
  linkedin: 'LinkedIn',
  reseaux_sociaux: 'Autres réseaux sociaux',
  reseau_equipe: 'Réseau de l’équipe',
  autre: 'Autre',
  inconnue: 'Inconnue',
}

// ─── Exploitations ────────────────────────────────────────────────────────────
// LLD : location meublée longue durée, colocation comprise (jamais la location nue).
// LCD : courte durée. RP : résidence principale, seulement comme critère de recherche d'un client.

export const EXPLOITATIONS_RECHERCHEES = ['lld', 'lcd', 'rp'] as const
export type Exploitation = (typeof EXPLOITATIONS_RECHERCHEES)[number]

/** Exploitations d'une opération (sans RP). */
export const EXPLOITATIONS_OPERATION = ['lld', 'lcd'] as const

export const LIBELLES_EXPLOITATION: Record<Exploitation, string> = {
  lld: 'LLD',
  lcd: 'LCD',
  rp: 'RP',
}

export const DESCRIPTIONS_EXPLOITATION: Record<Exploitation, string> = {
  lld: 'location meublée longue durée, colocation comprise',
  lcd: 'courte durée',
  rp: 'résidence principale',
}

// ─── Partenaires ──────────────────────────────────────────────────────────────

export const CATEGORIES_PARTENAIRE = [
  'courtier', 'cgp', 'entreprise_apporteuse', 'entreprise_travaux', 'assurance', 'expert_comptable',
  'gestion_locative', 'agence', 'ameublement', 'autre',
] as const
export type CategoriePartenaire = (typeof CATEGORIES_PARTENAIRE)[number]

export const LIBELLES_CATEGORIE_PARTENAIRE: Record<CategoriePartenaire, string> = {
  courtier: 'Courtier',
  cgp: 'CGP',
  entreprise_apporteuse: 'Entreprise apporteuse',
  entreprise_travaux: 'Entreprise de travaux',
  assurance: 'Assurance',
  expert_comptable: 'Expert-comptable',
  gestion_locative: 'Gestion locative',
  agence: 'Agence',
  ameublement: 'Ameublement',
  autre: 'Autre',
}

// ─── Fonctions des comptes (users.fonctions) ──────────────────────────────────

export const FONCTIONS = ['charge', 'deco', 'travaux', 'gestion', 'direction', 'partenariats'] as const
export type Fonction = (typeof FONCTIONS)[number]

export const LIBELLES_FONCTION: Record<Fonction, string> = {
  charge: 'Chargé',
  deco: 'Déco',
  travaux: 'Travaux',
  gestion: 'Gestion',
  direction: 'Direction',
  partenariats: 'Partenariats',
}

// ─── Opérations (sprint 2) ────────────────────────────────────────────────────

export const STATUTS_OPERATION = ['en_cours', 'standby', 'terminee', 'abandonnee'] as const
export type StatutOperation = (typeof STATUTS_OPERATION)[number]

export const LIBELLES_STATUT_OPERATION: Record<StatutOperation, string> = {
  en_cours: 'En cours',
  standby: 'Standby',
  terminee: 'Terminée',
  abandonnee: 'Abandonnée',
}

export const MOTIFS_ABANDON = [
  'offre_refusee', 'financement_refuse', 'retractation_client', 'retractation_vendeur', 'doublon', 'archive_notion', 'autre',
] as const
export type MotifAbandon = (typeof MOTIFS_ABANDON)[number]

/** Motifs proposés à la saisie : « archivé dans Notion » est réservé à la reprise (erreur motif_reserve_reprise sinon). */
export const MOTIFS_ABANDON_SAISIS = MOTIFS_ABANDON.filter(
  (m): m is Exclude<MotifAbandon, 'archive_notion'> => m !== 'archive_notion',
)

export const LIBELLES_MOTIF_ABANDON: Record<MotifAbandon, string> = {
  offre_refusee: 'Offre refusée',
  financement_refuse: 'Financement refusé',
  retractation_client: 'Rétractation du client',
  retractation_vendeur: 'Rétractation du vendeur',
  doublon: 'Doublon',
  archive_notion: 'Archivé dans Notion',
  autre: 'Autre',
}

export const NATURES_OPERATION = ['locatif', 'rp', 'marchand'] as const
export type NatureOperation = (typeof NATURES_OPERATION)[number]

export const LIBELLES_NATURE: Record<NatureOperation, string> = {
  locatif: 'Locatif',
  rp: 'Résidence principale',
  marchand: 'Achat-revente',
}

/** Rôles des intervenants d'une opération. Le référent (« charge ») suit operations.charge_id, posé par la base. */
export const ROLES_INTERVENANT = ['charge', 'deco', 'travaux', 'suivi'] as const
export type RoleIntervenant = (typeof ROLES_INTERVENANT)[number]

/** Rôles qu'on ajoute à la main (la base refuse « charge » : le référent se change depuis l'opération). */
export const ROLES_INTERVENANT_SAISIS = ['suivi', 'deco', 'travaux'] as const satisfies readonly RoleIntervenant[]

export const LIBELLES_ROLE_INTERVENANT: Record<RoleIntervenant, string> = {
  charge: 'Référent',
  deco: 'Déco',
  travaux: 'Travaux',
  suivi: 'Suivi',
}

export const ROLES_PARTENAIRE_OPERATION = [
  'courtier', 'assurance_emprunteur', 'entreprise_travaux', 'gestion_locative', 'expert_comptable', 'agence', 'autre',
] as const
export type RolePartenaireOperation = (typeof ROLES_PARTENAIRE_OPERATION)[number]

export const LIBELLES_ROLE_PARTENAIRE: Record<RolePartenaireOperation, string> = {
  courtier: 'Courtier',
  assurance_emprunteur: 'Assurance emprunteur',
  entreprise_travaux: 'Entreprise de travaux',
  gestion_locative: 'Gestion locative',
  expert_comptable: 'Expert-comptable',
  agence: 'Agence',
  autre: 'Autre',
}

export const MODES_FINANCEMENT = ['courtier_partenaire', 'banque_client', 'comptant'] as const
export type ModeFinancement = (typeof MODES_FINANCEMENT)[number]

export const LIBELLES_MODE_FINANCEMENT: Record<ModeFinancement, string> = {
  courtier_partenaire: 'Courtier partenaire',
  banque_client: 'Banque du client',
  comptant: 'Achat comptant',
}

/** Dates d'une opération (colonnes date_*, sans date_cloture, posée par la base). */
export const DATES_OPERATION = [
  'date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret', 'date_acte_prevue',
  'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux', 'date_livraison_prevue', 'date_livraison',
  'date_revente',
] as const
export type DateOperation = (typeof DATES_OPERATION)[number]

export const LIBELLES_DATE: Record<DateOperation, string> = {
  date_offre_validee: 'Offre validée',
  date_compromis_prevue: 'Compromis prévu',
  date_compromis: 'Compromis',
  date_limite_pret: 'Limite d’obtention du prêt',
  date_accord_pret: 'Accord de prêt',
  date_acte_prevue: 'Acte prévu',
  date_acte: 'Acte authentique',
  date_debut_travaux: 'Début des travaux',
  date_fin_travaux_prevue: 'Fin des travaux prévue',
  date_fin_travaux: 'Fin des travaux',
  date_livraison_prevue: 'Livraison prévue',
  date_livraison: 'Livraison',
  date_revente: 'Revente',
}

/** Montants d'une opération (colonnes numeric(12,2)). */
export const MONTANTS_OPERATION = [
  'prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures',
  'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier', 'montant_pret', 'prix_revente',
] as const
export type MontantOperation = (typeof MONTANTS_OPERATION)[number]

export const LIBELLES_MONTANT: Record<MontantOperation, string> = {
  prix_affiche: 'Prix affiché',
  prix_achat: 'Prix d’achat',
  budget_travaux: 'Budget travaux',
  budget_decoration: 'Budget décoration',
  honoraires_achat_factures: 'Honoraires d’acquisition facturés',
  honoraires_travaux_factures: 'Honoraires sur travaux facturés',
  retro_commission_travaux: 'Rétro-commission travaux',
  commission_courtier: 'Commission du courtier',
  montant_pret: 'Montant du prêt',
  prix_revente: 'Prix de revente',
}

/**
 * Feuille de changement d'étape (spécification, section 3, « Jalons ») : la
 * date de l'événement, obligatoire et préremplie à aujourd'hui, puis les dates
 * prévues, facultatives. Revenir à « Sous offre » ne demande aucune date.
 */
export interface Jalon {
  evenement: DateOperation | null
  prevues: DateOperation[]
}

export function jalon(etape: Etape, nature: NatureOperation): Jalon {
  switch (etape) {
    case 'sous_offre': return { evenement: null, prevues: [] }
    case 'offre_validee': return { evenement: 'date_offre_validee', prevues: ['date_compromis_prevue'] }
    case 'compromis': return { evenement: 'date_compromis', prevues: ['date_limite_pret', 'date_acte_prevue'] }
    case 'acte_authentique': return { evenement: 'date_acte', prevues: ['date_debut_travaux'] }
    case 'travaux': return { evenement: 'date_debut_travaux', prevues: ['date_fin_travaux_prevue'] }
    case 'decoration': return { evenement: 'date_fin_travaux', prevues: ['date_livraison_prevue'] }
    case 'terminee': return { evenement: nature === 'marchand' ? 'date_revente' : 'date_livraison', prevues: [] }
  }
}

/** Étape suivante, pour le bouton « Passer à : … » ; null sur la dernière. */
export function etapeSuivante(etape: Etape): Etape | null {
  const i = ETAPES.indexOf(etape)
  return i >= 0 && i < ETAPES.length - 1 ? ETAPES[i + 1] : null
}
