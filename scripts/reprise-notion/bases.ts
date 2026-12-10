// Bases Notion reprises (spécification docs/v2/phase-1.md, section 10) et destination de chacune de leurs
// colonnes. Les codes sont ceux de la colonne base de reprise.notion_brut (migration v2_reprise).
// Identifiants relevés le 5 décembre 2026 : une base (database) peut porter plusieurs sources de données
// depuis la version 2025-09-03 de l'API, la lecture passe par la source.

export type CodeBase = 'suivi_projets' | 'clients_recherche' | 'clients_capsul' | 'interactions' | 'campagne_partenaires_2025'

export interface BaseNotion {
  code: CodeBase
  /** Titre de la base dans Notion. */
  nom: string
  /** Identifiant de la base (database). */
  baseDeDonnees: string
  /** Identifiant de sa source de données, lue par l'API. */
  sourceDeDonnees: string
  /** Effectif connu par la spécification (repère, pas un contrôle bloquant). */
  effectifRepere: number
  /** Ce que la base devient dans Studio, en une ligne. */
  cible: string
}

export const BASES: BaseNotion[] = [
  {
    code: 'suivi_projets',
    nom: 'Suivi Projets Client - Capsul',
    baseDeDonnees: 'b2cfd027-e057-41db-a828-455076310b02',
    sourceDeDonnees: '1bcc8b0b-40d2-4de8-8688-ea82a6de30dd',
    effectifRepere: 151,
    cible: 'operations, operation_membres, operation_partenaires, documents',
  },
  {
    code: 'clients_recherche',
    nom: 'Clients Recherche Capsul',
    baseDeDonnees: '261a55cd-95e7-80ed-ad34-d7e899cff29e',
    sourceDeDonnees: '261a55cd-95e7-8104-b66b-000b6bd9220d',
    effectifRepere: 68,
    cible: 'clients, contacts, client_villes, documents',
  },
  {
    code: 'clients_capsul',
    nom: 'Clients Capsul',
    baseDeDonnees: '425ac87e-d5ee-456f-9819-6a075d7707e1',
    sourceDeDonnees: 'bb72c8f2-5d27-44ec-a888-fabcd9039b50',
    effectifRepere: 107,
    cible: 'complète Clients Recherche : client d\'opération introuvable ailleurs',
  },
  {
    code: 'interactions',
    nom: 'Interactions client',
    baseDeDonnees: '14815d9a-c715-4d27-9616-578244b67bba',
    sourceDeDonnees: 'c7fa250b-afe2-4cc0-857f-ae39f2a522be',
    effectifRepere: 5,
    cible: 'événements import_notion datés, sur le client rapproché',
  },
  {
    code: 'campagne_partenaires_2025',
    nom: 'Liste Clients - Assurance de prêt / Fiscalité',
    baseDeDonnees: '29ba55cd-95e7-808c-ad64-db1bc7faafae',
    sourceDeDonnees: '29ba55cd-95e7-81ce-ae57-000b50f4d61d',
    effectifRepere: 87,
    cible: 'statuts rangés sur le client rapproché (import_notion.campagne_partenaires_2025), base archivée en CSV',
  },
]

export function base(code: CodeBase): BaseNotion {
  const trouvee = BASES.find((b) => b.code === code)
  if (!trouvee) throw new Error(`Base inconnue : ${code}`)
  return trouvee
}

/** Types de propriété tels que l'API les nomme. */
export type TypeNotion =
  | 'title' | 'rich_text' | 'number' | 'select' | 'multi_select' | 'status' | 'date' | 'people' | 'files'
  | 'email' | 'phone_number' | 'formula' | 'relation' | 'checkbox' | 'url' | 'created_time' | 'last_edited_time'
  | 'created_by' | 'last_edited_by' | 'rollup' | 'unique_id' | 'verification' | 'button'

export interface Colonne {
  type: TypeNotion
  /** Destination dans Studio (table.colonne), ou ce qu'elle alimente. */
  destination?: string
  /** Motif, quand la colonne n'est pas reprise. */
  ecartee?: string
  /** Règle ou point à trancher. */
  remarque?: string
  /**
   * Motif, quand une colonne écartée peut manquer dans Notion sans bloquer l'import. Sinon, une colonne de
   * l'inventaire absente de la lecture est une anomalie bloquante (colonne_absente).
   */
  absenteAdmise?: string
}

const CLIENT_COMMUN = {
  'Prénom et nom': {
    type: 'title', destination: 'clients.nom, contacts (prenom, nom)',
    remarque: 'nom tel quel ; personnes découpées sur « et », « / », « & », « , » et « + » ; société détectée (SCI, SARL, SAS) : type_client societe, à vérifier',
  },
  'Date d\'entrée': { type: 'date', destination: 'clients.date_signature_contrat' },
  'Budget': { type: 'number', destination: 'clients.budget', remarque: 'propriété nombre : aucun texte à interpréter' },
  'E-mail': {
    type: 'email', destination: 'contacts.email (personne principale, ou une adresse par personne)',
    remarque: 'en minuscules ; plusieurs adresses (espace, « / », « ; », « , » ou « et ») : réparties entre les personnes, par le prénom lu dans l\'adresse puis dans l\'ordre, à vérifier (décision d\'Alvin du 9 décembre 2026, regles.ts) ; invalide : anomalie bloquante',
  },
  'Téléphone': { type: 'phone_number', destination: 'contacts.telephone (personne principale)', remarque: 'E.164 ; impossible à normaliser : dans les notes, à vérifier' },
  'Informations': { type: 'rich_text', destination: 'clients.notes' },
  'Attribution': { type: 'people', destination: 'clients.charge_id', remarque: 'vide ou ancien collaborateur : aucun chargé (liste « à attribuer »), le nom reste dans import_notion' },
  'Nom': { type: 'formula', ecartee: 'formule tirée de « Prénom et nom »' },
  'Prénom': { type: 'formula', ecartee: 'formule tirée de « Prénom et nom »' },
  'Projets': {
    type: 'relation', ecartee: 'relation vers l\'ancienne base « Projets » de 2024, écartée par la spécification',
    absenteAdmise: 'absente de la lecture du 9 décembre 2026 alors que les 5 bases et « Projets » étaient partagées : base de 2024 supprimée ou relation retirée dans Notion',
  },
} satisfies Record<string, Colonne>

export const COLONNES: Record<CodeBase, Record<string, Colonne>> = {
  suivi_projets: {
    'Adresse du projet': { type: 'title', destination: 'operations.adresse' },
    'Client': { type: 'rich_text', destination: 'operations.client_id', remarque: 'par rapprochement (clé de nom, mail) ; texte brut gardé dans import_notion' },
    'Etape': { type: 'status', destination: 'operations.etape', remarque: 'avec État, par la table Étape × État de la section 10' },
    'État': { type: 'status', destination: 'operations.statut, motif_abandon', remarque: 'option « En ccours » (sic) = en cours ; Archivé : abandonnee, motif archive_notion' },
    'Date offre validée': { type: 'date', destination: 'operations.date_offre_validee' },
    'Date signature compromis': { type: 'date', destination: 'operations.date_compromis' },
    'Date limite obtention prêt': { type: 'date', destination: 'operations.date_limite_pret', remarque: 'aucune date d\'accord inventée' },
    'Date acte authentique': { type: 'date', destination: 'operations.date_acte ou date_acte_prevue', remarque: 'passée : date_acte ; à venir : date_acte_prevue' },
    'Prix d\'achat': { type: 'number', destination: 'operations.prix_affiche' },
    'Montant négocié': { type: 'number', destination: 'operations.prix_achat', remarque: 'prix_affiche moins la valeur absolue de la remise ; remise d\'au moins la moitié du prix : vide et anomalie' },
    'Budget Travaux': { type: 'number', destination: 'operations.budget_travaux' },
    'Budget Décoration': { type: 'number', destination: 'operations.budget_decoration' },
    'Honoraires CAPSUL achat': { type: 'number', destination: 'operations.honoraires_achat_factures', remarque: 'vide : null ; 0 : 0 (la différence compte pour les projets supp.)' },
    'Personne assignées': { type: 'people', destination: 'operations.charge_historique, charge_id (référent), operation_membres, intervenants_historiques', remarque: 'par membres.json ; premier nom : charge_historique ; premier chargé actif : référent' },
    'Type': { type: 'select', destination: 'operations.type_bien', remarque: 'Lot de deux appartements : lot ; Local : local' },
    'Ville': { type: 'select', destination: 'operations.ville_id ou ville_autre', remarque: 'Albi : ville_autre ; Autre : à compléter depuis l\'adresse' },
    'Étiquettes': { type: 'multi_select', destination: 'operations.nature, projet_supp', remarque: 'Projet Marchand : marchand ; Projet Immo (clé en main type Capsul, décision d\'Alvin du 9 décembre 2026) ou sans étiquette : locatif ; Projet supp. : projet_supp' },
    'Devis validés': { type: 'files', destination: 'documents (devis)' },
    'Fiche projet': { type: 'files', destination: 'documents (fiche_projet)', remarque: 'une fiche Studio de même adresse et de même ville est proposée comme fiche liée, non liée par défaut' },
    'Résumé': { type: 'rich_text', destination: 'operations.import_notion', remarque: 'contrôlé vide ; sinon gardé dans import_notion' },
  },
  clients_recherche: {
    ...CLIENT_COMMUN,
    'État client': { type: 'status', destination: 'clients.statut', remarque: 'Sous offre et Sous projet : libre (déduits des opérations) ; contrôle : une opération en cours ou en standby existe' },
    'Exploitation': { type: 'multi_select', destination: 'clients.exploitations_recherchees', remarque: 'LLD, LCD, RP ; seulement RP : nature à vérifier' },
    'Villes': { type: 'multi_select', destination: 'client_villes, ville_indifferente, villes_hors_catalogue', remarque: 'Peu importe : ville_indifferente ; hors catalogue : villes_hors_catalogue' },
    'Fiche de renseignements': { type: 'files', destination: 'documents (confidentiel, sans opération)' },
  },
  clients_capsul: {
    ...CLIENT_COMMUN,
    'État client': { type: 'status', ecartee: 'remplacé par une règle : Terminé si toutes les opérations du client sont terminées, sinon Libre' },
    'Villes': { type: 'select', destination: 'client_villes, ville_indifferente, villes_hors_catalogue', remarque: 'une seule ville par client dans cette base' },
  },
  interactions: {
    'Nom': { type: 'title', destination: 'activites (événement import_notion), texte', remarque: 'avec le texte de la page' },
    'Date': { type: 'date', destination: 'activites.created_at', remarque: 'événement daté de l\'interaction' },
    'Client': { type: 'relation', destination: 'activites.client_id', remarque: 'relation vers « Clients Capsul », par correspondances' },
    'Type': { type: 'select', destination: 'activites.donnees', remarque: 'Appel client, Demande du client' },
    'Créé par': { type: 'people', destination: 'activites.donnees', remarque: 'auteur gardé en texte (événement sans auteur)' },
  },
  campagne_partenaires_2025: {
    'Prénom et nom': { type: 'title', destination: 'rapprochement du client', remarque: 'mêmes règles que les bases clients' },
    'E-mail': { type: 'email', destination: 'rapprochement du client (mail identique)', remarque: 'plusieurs adresses : chacune sert au rapprochement (regles.ts)' },
    'Téléphone': { type: 'phone_number', ecartee: 'sert seulement à vérifier le rapprochement' },
    'Assurance prêt': { type: 'status', destination: 'clients.import_notion.campagne_partenaires_2025.assurance_emprunteur' },
    'Fiscalité': { type: 'status', destination: 'clients.import_notion.campagne_partenaires_2025.expert_comptable' },
    'État': { type: 'status', destination: 'clients.import_notion.campagne_partenaires_2025.statut', remarque: 'statut général de la campagne, gardé avec les deux autres (décision d\'Alvin du 9 décembre 2026)' },
    'État client': { type: 'status', ecartee: 'copie de l\'état client, Clients Recherche fait foi' },
    'Date d\'entrée': { type: 'date', ecartee: 'copie, Clients Recherche fait foi' },
    'Villes': { type: 'multi_select', ecartee: 'copie, Clients Recherche fait foi' },
    'Nom': { type: 'formula', ecartee: 'formule tirée de « Prénom et nom »' },
    'Prénom': { type: 'formula', ecartee: 'formule tirée de « Prénom et nom »' },
    'Projets': {
    type: 'relation', ecartee: 'relation vers l\'ancienne base « Projets » de 2024, écartée par la spécification',
    absenteAdmise: 'absente de la lecture du 9 décembre 2026 alors que les 5 bases et « Projets » étaient partagées : base de 2024 supprimée ou relation retirée dans Notion',
  },
  },
}
