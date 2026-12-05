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

export const TYPES_CLIENT = ['particulier', 'societe', 'interne'] as const
export type TypeClient = (typeof TYPES_CLIENT)[number]

export const LIBELLES_TYPE_CLIENT: Record<TypeClient, string> = {
  particulier: 'Particulier',
  societe: 'Société',
  interne: 'Interne',
}

/** Origines dans l'ordre de la base. « inconnue » est réservée à la reprise de Notion (la base la refuse ailleurs). */
export const ORIGINES = [
  'site', 'publicite', 'recommandation_client', 'partenaire', 'reseaux_sociaux', 'reseau_equipe', 'autre', 'inconnue',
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
  reseaux_sociaux: 'Réseaux sociaux',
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
