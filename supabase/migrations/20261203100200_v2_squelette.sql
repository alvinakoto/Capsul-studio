-- Squelette de la v2 (sprint 1, spécification docs/v2/phase-1.md, sections 2.2 à 2.5).
--
-- Objet : toutes les tables du suivi, vides et fermées, dans l'ordre des conventions (partenaires, clients,
-- contacts, client_villes, operations, operation_membres, operation_partenaires, modeles_taches, activites,
-- taches, documents, notifications, emails), les journaux internes de private, projects.client_id et la
-- fonction private.rang_etape(). La RLS est activée sur chaque table, sans aucune policy : personne ne lit ni
-- n'écrit depuis l'API tant que les migrations des droits ne l'ont pas ouvert (clients, personnes, villes
-- recherchées et partenaires au sprint 1, le reste aux sprints 2 à 5). Aucun trigger dans ce fichier.
--
-- Écarts assumés avec le texte de la spécification (conventions « chaque clé étrangère est indexée », un
-- index partiel ne compte pas, une clé composite demande un index composite) :
--   - « + colonnes d'audit » est développé en created_by, created_at, updated_by, updated_at, et chaque
--     created_by ou updated_by reçoit son index ;
--   - les index partiels qui ne servaient qu'aux clés étrangères deviennent complets
--     (projects.client_id, taches.activite_source_id, documents.activite_id, notifications.*_id) ;
--   - les index (operation_id) seuls deviennent (operation_id, client_id), pour couvrir la clé composite vers
--     operations ; les index de lecture du fil et des tâches ouvertes sont gardés tels quels ;
--   - operations reçoit un index (fiche_id, client_id) pour la clé composite vers projects ;
--   - les contraintes CHECK sans nom reçoivent un nom lisible ;
--   - private.resumes_envoyes.user_id est en RESTRICT (la spécification écrit cascade) : seule notifications
--     garde la cascade vers users.
--
-- Prérequis : la migration v2_socle (pg_trgm, unaccent, private.normaliser).
-- À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête, comme le socle : 5 s pour
-- chaque attente d'un verrou (lock_timeout) et 6 s pour toute la migration (transaction_timeout, connexion
-- coupée au-delà). L'ajout de projects.client_id verrouille projects jusqu'à la fin ; si une autre session la
-- tient, la migration s'annule sans rien changer au lieu de bloquer les fiches derrière elle, et se relance.
--
-- Effet sur l'application en service : aucun. projects reçoit une colonne client_id toujours vide (le code
-- écrit des listes de colonnes explicites) et une contrainte unique (id, client_id) toujours satisfaite.
--
-- Annulation (par apply_migration sous le nom annulation_squelette, dans une transaction, après avoir annulé
-- les migrations suivantes, tables vides) :
--   drop table public.emails, public.notifications, public.documents, public.taches, public.activites,
--     public.modeles_taches, public.operation_partenaires, public.operation_membres, public.operations,
--     public.client_villes, public.contacts ;
--   alter table public.projects drop constraint projects_id_client_uniq, drop column client_id ;
--   drop table public.clients, public.partenaires ;
--   drop table private.journal_erreurs, private.journal_cron, private.resumes_envoyes ;
--   drop function private.rang_etape(text).

-- Au-delà de 5 s d'attente d'un verrou, ou de 6 s pour toute la migration, elle s'annule sans rien changer.
set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- Ordre des étapes, défini une fois ici et dans ETAPES (lib/data/suivi.ts) ; un test compare les deux.
create or replace function private.rang_etape(e text) returns integer
language sql immutable set search_path = '' as $$
  select pg_catalog.array_position(array['sous_offre', 'offre_validee', 'compromis', 'acte_authentique',
                                         'travaux', 'decoration', 'terminee'], e)
$$;
comment on function private.rang_etape(text) is 'Rang d''une étape d''opération (1 pour sous_offre, 7 pour terminee).';
revoke execute on function private.rang_etape(text) from public, anon, authenticated;

-- 2.2 Partenaires ------------------------------------------------------------------------------------------

create table public.partenaires (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(btrim(nom)) between 2 and 120),
  categories text[] not null default '{}' check (categories <@ array['courtier', 'cgp', 'entreprise_apporteuse',
    'entreprise_travaux', 'assurance', 'expert_comptable', 'gestion_locative', 'agence', 'ameublement', 'autre']),
  lien_convention text check (lien_convention ~ '^https://'),    -- Microsoft 365 : un lien, jamais le fichier
  actif boolean not null default true,                           -- désactivé, jamais supprimé
  notes text check (char_length(notes) <= 2000),
  created_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);
comment on table public.partenaires is
  'Courtiers, CGP, entreprises apporteuses ou de travaux, assurances, expert-comptable, gestion locative.';
create unique index partenaires_nom_uniq on public.partenaires (private.normaliser(nom));
create index partenaires_created_by_idx on public.partenaires (created_by);
create index partenaires_updated_by_idx on public.partenaires (updated_by);

-- 2.2 Clients ----------------------------------------------------------------------------------------------

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  stade text not null default 'client' check (stade in ('prospect', 'client')),   -- 'prospect' : Phase 2
  type_client text not null default 'particulier' check (type_client in ('particulier', 'societe', 'interne')),
  nom text not null check (char_length(btrim(nom)) between 2 and 120),             -- affiché tel quel
  statut text not null default 'libre' check (statut in ('libre', 'sous_proposition', 'standby', 'off', 'termine')),
  charge_id uuid references public.users(id) on delete restrict,                   -- vide ou inactif : « à attribuer »
  date_signature_contrat date,                                                     -- « Date d'entrée » de Notion
  budget numeric(12,2) check (budget >= 0),
  exploitations_recherchees text[] not null default '{}' check (exploitations_recherchees <@ array['lld', 'lcd', 'rp']),
  ville_indifferente boolean not null default false,                               -- « Peu importe »
  villes_hors_catalogue text[] not null default '{}',
  notes text check (char_length(notes) <= 5000),
  origine text not null default 'inconnue' check (origine in ('site', 'publicite', 'recommandation_client',
    'partenaire', 'reseaux_sociaux', 'reseau_equipe', 'autre', 'inconnue')),     -- 'inconnue' : reprise seulement
  apporteur_partenaire_id uuid references public.partenaires(id) on delete restrict,
  parrain_client_id uuid references public.clients(id) on delete restrict,
  origine_precision text check (char_length(origine_precision) <= 200),
  a_completer boolean not null default false,                                      -- créé par la reprise sans fiche client
  notion_id text unique,                                                           -- page principale, figée
  import_notion jsonb,                                                             -- ligne brute, figée
  created_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  constraint clients_signature_ou_reprise check (stade <> 'client' or date_signature_contrat is not null
    or notion_id is not null or import_notion is not null or type_client = 'interne'),
  constraint clients_origine_partenaire_check check (origine <> 'partenaire' or apporteur_partenaire_id is not null),
  constraint clients_parrain_check check (parrain_client_id <> id)
);
comment on table public.clients is
  'Dossier d''un foyer, d''un groupe ou d''une société qui a signé le contrat d''accompagnement.';
create index clients_charge_id_idx on public.clients (charge_id);
create index clients_apporteur_partenaire_id_idx on public.clients (apporteur_partenaire_id);
create index clients_parrain_client_id_idx on public.clients (parrain_client_id);
create index clients_created_by_idx on public.clients (created_by);
create index clients_updated_by_idx on public.clients (updated_by);
create index clients_nom_trgm on public.clients using gin (private.normaliser(nom) extensions.gin_trgm_ops);

-- 2.2 Personnes ----------------------------------------------------------------------------------------------

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,        -- cascade : effacement RGPD seulement
  prenom text check (char_length(prenom) <= 60),
  nom text check (char_length(nom) <= 80),
  email text check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telephone text check (telephone ~ '^\+[1-9][0-9]{7,14}$'),    -- E.164, normalisé par lib/utils/telephone.ts
  est_principal boolean not null default false,
  hubspot_id text unique,                                         -- rapprochement de la Phase 2
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contacts_prenom_ou_nom_check check (coalesce(btrim(prenom), '') <> '' or coalesce(btrim(nom), '') <> '')
);
comment on table public.contacts is 'Personnes d''un client : elles portent le mail et le téléphone.';
create index contacts_client_id_idx on public.contacts (client_id);
create unique index contacts_un_principal on public.contacts (client_id) where est_principal;
create unique index contacts_email_client on public.contacts (client_id, email) where email is not null;
create index contacts_email_idx on public.contacts (email) where email is not null;
create index contacts_telephone_idx on public.contacts (telephone) where telephone is not null;

-- 2.2 Villes recherchées -------------------------------------------------------------------------------------

create table public.client_villes (
  client_id uuid not null references public.clients(id) on delete cascade,
  ville_id uuid not null references public.villes(id) on delete restrict,
  primary key (client_id, ville_id)
);
comment on table public.client_villes is 'Villes du catalogue recherchées par un client.';
create index client_villes_ville_id_idx on public.client_villes (ville_id);

-- 2.2 Fiches rattachées à un client ------------------------------------------------------------------------

alter table public.projects add column client_id uuid references public.clients(id) on delete set null;
alter table public.projects add constraint projects_id_client_uniq unique (id, client_id);   -- cible de operations
create index projects_client_id_idx on public.projects (client_id);
comment on column public.projects.client_id is 'Client auquel la fiche est proposée (null : fiche non rattachée).';

-- 2.3 Opérations ---------------------------------------------------------------------------------------------

create table public.operations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  fiche_id uuid unique,                                   -- fiche retenue, du même client (clé composite plus bas)
  adresse text not null check (char_length(btrim(adresse)) between 3 and 200),
  ville_id uuid references public.villes(id) on delete restrict,
  ville_autre text check (char_length(btrim(ville_autre)) between 2 and 80),   -- hors catalogue
  type_bien text check (type_bien in ('studio', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6+', 'maison', 'immeuble', 'lot', 'local')),
  nature text not null default 'locatif' check (nature in ('locatif', 'rp', 'marchand')),
  exploitations text[] not null default '{}' check (exploitations <@ array['lld', 'lcd']),
  projet_supp boolean not null default false,
  etape text not null default 'sous_offre' check (etape in ('sous_offre', 'offre_validee', 'compromis',
    'acte_authentique', 'travaux', 'decoration', 'terminee')),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'standby', 'terminee', 'abandonnee')),
  motif_abandon text check (motif_abandon in ('offre_refusee', 'financement_refuse', 'retractation_client',
    'retractation_vendeur', 'doublon', 'archive_notion', 'autre')),
  charge_id uuid references public.users(id) on delete restrict,              -- référent
  charge_historique text,                                 -- reprise : premier nom de « Personne assignées »
  intervenants_historiques text[] not null default '{}',  -- reprise : anciens collaborateurs
  date_offre_validee date,
  date_compromis date,
  date_limite_pret date,
  date_accord_pret date,
  date_acte_prevue date,
  date_acte date,
  date_debut_travaux date,
  date_fin_travaux_prevue date,
  date_fin_travaux date,
  date_livraison_prevue date,
  date_livraison date,
  date_revente date,
  date_cloture date,                                      -- posée par trigger ; vide pour l'historique repris
  prix_affiche numeric(12,2),
  prix_achat numeric(12,2),                               -- prix obtenu, celui de l'acte
  budget_travaux numeric(12,2),
  budget_decoration numeric(12,2),
  honoraires_achat_factures numeric(12,2),                -- null = inconnu, 0 = rien facturé
  honoraires_travaux_factures numeric(12,2),
  retro_commission_travaux numeric(12,2),                 -- reçues par Capsul ; null = inconnu
  commission_courtier numeric(12,2),
  financement_mode text check (financement_mode in ('courtier_partenaire', 'banque_client', 'comptant')),
  montant_pret numeric(12,2),
  prix_revente numeric(12,2),
  lien_whatsapp text check (lien_whatsapp ~ '^https://chat\.whatsapp\.com/'),
  lien_canva text check (lien_canva ~ '^https://'),
  lien_3d text check (lien_3d ~ '^https://'),
  notion_id text unique,                                  -- figés comme sur clients
  import_notion jsonb,
  created_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  constraint operations_id_client_uniq unique (id, client_id),    -- cible des clés étrangères composites
  constraint operations_fiche_du_client foreign key (fiche_id, client_id)
    references public.projects (id, client_id) deferrable initially deferred,
  constraint operations_terminee_check check ((etape = 'terminee') = (statut = 'terminee')),
  constraint operations_abandon_check check ((motif_abandon is not null) = (statut = 'abandonnee')),
  constraint operations_referent_check check (statut not in ('en_cours', 'standby') or charge_id is not null),
  constraint operations_ville_check check (ville_id is null or ville_autre is null),
  constraint operations_revente_check check ((prix_revente is null and date_revente is null) or nature = 'marchand'),
  constraint operations_montants_check check (least(prix_affiche, prix_achat, budget_travaux, budget_decoration,
    honoraires_achat_factures, honoraires_travaux_factures, retro_commission_travaux, commission_courtier,
    montant_pret, prix_revente) >= 0)
);
comment on table public.operations is 'Achat suivi d''un bien, de l''offre à la livraison (« projet » dans Notion).';
create index operations_client_id_idx on public.operations (client_id);
create index operations_fiche_client_idx on public.operations (fiche_id, client_id);
create index operations_charge_id_idx on public.operations (charge_id);
create index operations_ville_id_idx on public.operations (ville_id);
create index operations_created_by_idx on public.operations (created_by);
create index operations_updated_by_idx on public.operations (updated_by);
create index operations_actives on public.operations (etape) where statut in ('en_cours', 'standby');

create table public.operation_membres (
  operation_id uuid not null references public.operations(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  role text not null check (role in ('charge', 'deco', 'travaux', 'suivi')),
  ajoute_par uuid references public.users(id) on delete restrict,   -- posés par trigger
  ajoute_le timestamptz not null default now(),
  primary key (operation_id, user_id)
);
comment on table public.operation_membres is 'Intervenants d''une opération : référent, déco, travaux, suivi.';
create index operation_membres_user_id_idx on public.operation_membres (user_id);
create index operation_membres_ajoute_par_idx on public.operation_membres (ajoute_par);
create unique index operation_un_charge on public.operation_membres (operation_id) where role = 'charge';

create table public.operation_partenaires (
  operation_id uuid not null references public.operations(id) on delete restrict,
  partenaire_id uuid not null references public.partenaires(id) on delete restrict,
  role text not null check (role in ('courtier', 'assurance_emprunteur', 'entreprise_travaux', 'gestion_locative',
    'expert_comptable', 'agence', 'autre')),
  created_by uuid references public.users(id) on delete restrict,      -- posés par trigger
  created_at timestamptz not null default now(),
  primary key (operation_id, partenaire_id, role)
);
comment on table public.operation_partenaires is 'Partenaires d''une opération (courtier, assurance, gestion locative...).';
create index operation_partenaires_partenaire_id_idx on public.operation_partenaires (partenaire_id);
create index operation_partenaires_created_by_idx on public.operation_partenaires (created_by);

-- 2.4 Modèles de tâches -------------------------------------------------------------------------------------

create table public.modeles_taches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                                   -- 'compromis.devis_signes'
  etape text not null check (etape in ('client', 'sous_offre', 'offre_validee', 'compromis', 'acte_authentique',
    'travaux', 'decoration', 'terminee')),
  ordre smallint not null,
  titre text not null check (char_length(titre) between 3 and 140),
  aide text check (char_length(aide) <= 1000),
  role_cible text not null check (role_cible in ('charge', 'deco', 'travaux', 'gestion')),
  echeance_ref text check (echeance_ref in ('date_etape', 'date_compromis', 'date_limite_pret', 'date_accord_pret',
    'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_livraison_prevue')),
  echeance_jours smallint check (echeance_jours between -180 and 365),
  natures text[] not null default '{locatif,rp,marchand}'
    check (cardinality(natures) > 0 and natures <@ array['locatif', 'rp', 'marchand']),
  sauf_comptant boolean not null default false,                -- tâches 18 et 19 : rien à financer
  sauf_interne boolean not null default false,                 -- tâches 43 et 44 : achats-reventes de Lucas
  role_partenaire text check (role_partenaire in ('courtier', 'assurance_emprunteur', 'gestion_locative', 'expert_comptable')),
  actif boolean not null default true,                         -- un modèle se désactive, il ne se supprime pas
  created_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  constraint modeles_taches_echeance_check check ((echeance_ref is null) = (echeance_jours is null))
);
comment on table public.modeles_taches is 'Checklist : modèles des tâches créées à chaque étape.';
create index modeles_taches_created_by_idx on public.modeles_taches (created_by);
create index modeles_taches_updated_by_idx on public.modeles_taches (updated_by);

-- 2.5 Fil d'activité (avant taches, qui y fait référence) ---------------------------------------------------

create table public.activites (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  type text not null check (type in ('commentaire', 'evenement')),
  evenement text check (evenement in ('client_cree', 'statut_client', 'client_charge', 'operation_creee', 'etape',
    'statut', 'charge', 'modification', 'membre_ajoute', 'membre_retire', 'partenaire_ajoute', 'tache_creee',
    'document_ajoute', 'document_supprime', 'email_envoye', 'fiche_liee', 'import_notion')),
  auteur_id uuid references public.users(id) on delete restrict,      -- vide : automatisme ou reprise
  contenu text check (char_length(contenu) <= 5000),                   -- mentions en jetons <@uuid> ; vidé au retrait
  mentions uuid[] not null default '{}',                                -- extraites des jetons par trigger
  donnees jsonb not null default '{}',                                  -- {"etape":["compromis","acte_authentique"]}
  created_at timestamptz not null default now(),                        -- posée par la base (hors reprise)
  modifie_le timestamptz,
  supprime_le timestamptz,
  constraint activites_operation_client_fkey foreign key (operation_id, client_id)
    references public.operations (id, client_id) on update cascade on delete restrict,
  constraint activites_commentaire_check check ((type = 'commentaire') = (evenement is null)),
  constraint activites_auteur_check check (type = 'evenement' or auteur_id is not null)
);
comment on table public.activites is 'Fil interne d''un client et de ses opérations : commentaires et événements.';
create index activites_client_id_created_at_idx on public.activites (client_id, created_at desc);
create index activites_operation_client_idx on public.activites (operation_id, client_id);
create index activites_operation_id_created_at_idx on public.activites (operation_id, created_at desc)
  where operation_id is not null;
create index activites_auteur_id_idx on public.activites (auteur_id);
create unique index activites_import_notion_uniq on public.activites ((donnees->>'notion_ref'))
  where evenement = 'import_notion';                                    -- clé de reprise des événements repris

-- 2.4 Tâches -------------------------------------------------------------------------------------------------

create table public.taches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  modele_id uuid references public.modeles_taches(id) on delete restrict,
  etape text,                                                  -- copiée du modèle : regroupement à l'écran
  titre text not null check (char_length(btrim(titre)) between 1 and 200),
  description text check (char_length(description) <= 2000),
  role_cible text check (role_cible in ('charge', 'deco', 'travaux', 'gestion')),
  assigne_id uuid references public.users(id) on delete restrict,   -- vide ou inactif : « à attribuer »
  echeance date,
  echeance_ref text,                                           -- copiés du modèle (instantané)
  echeance_jours smallint,
  echeance_auto boolean not null default true,                 -- false dès qu'une personne change la date
  statut text not null default 'a_faire' check (statut in ('a_faire', 'faite', 'sans_objet')),
  traitee_le timestamptz,
  traitee_par uuid references public.users(id) on delete restrict,
  activite_source_id bigint references public.activites(id) on delete set null,   -- créée depuis un commentaire
  ordre smallint not null default 0,
  created_by uuid references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  constraint taches_operation_client_fkey foreign key (operation_id, client_id)
    references public.operations (id, client_id) on update cascade on delete restrict,
  constraint taches_traitee_check check ((statut = 'a_faire') = (traitee_le is null))
);
comment on table public.taches is 'Actions avec un responsable et une échéance, issues d''un modèle ou libres.';
create unique index taches_modele_operation on public.taches (operation_id, modele_id)
  where operation_id is not null and modele_id is not null;      -- génération idempotente
create unique index taches_modele_client on public.taches (client_id, modele_id)
  where operation_id is null and modele_id is not null;
create index taches_ouvertes on public.taches (assigne_id, echeance) where statut = 'a_faire';
create index taches_client_id_idx on public.taches (client_id);
create index taches_operation_client_idx on public.taches (operation_id, client_id);
create index taches_modele_id_idx on public.taches (modele_id);
create index taches_assigne_id_idx on public.taches (assigne_id);
create index taches_traitee_par_idx on public.taches (traitee_par);
create index taches_activite_source_id_idx on public.taches (activite_source_id);
create index taches_created_by_idx on public.taches (created_by);
create index taches_updated_by_idx on public.taches (updated_by);

-- 2.5 Documents ----------------------------------------------------------------------------------------------

create table public.documents (
  id uuid primary key,                          -- généré par le navigateur : chemin connu avant l'envoi
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  activite_id bigint references public.activites(id) on delete set null,   -- photo jointe à un commentaire
  categorie text not null check (categorie in ('fiche_renseignements', 'offre', 'compromis', 'financement', 'devis',
    'fiche_projet', 'acte', 'facture', 'plan', 'photo', 'autre')),
  nom text not null check (char_length(btrim(nom)) between 1 and 200),
  storage_path text not null unique check (storage_path like id::text || '/%'),   -- '<id>/<nom-normalise.ext>'
  type_mime text,
  taille_octets bigint check (taille_octets between 1 and 26214400),
  statut text not null default 'televersement' check (statut in ('televersement', 'disponible')),
  confidentiel boolean not null default false,  -- imposé à vrai par trigger pour fiche_renseignements et financement
  sha256 text,
  notion_ref text unique,                       -- figée (reprise)
  ajoute_par uuid references public.users(id) on delete restrict,          -- posés par trigger (sauf reprise)
  created_at timestamptz not null default now(),
  constraint documents_operation_client_fkey foreign key (operation_id, client_id)
    references public.operations (id, client_id) on update cascade on delete restrict
);
comment on table public.documents is 'Pièces d''un client ou d''une opération, rangées dans le bucket privé documents.';
create index documents_client_id_idx on public.documents (client_id);
create index documents_operation_client_idx on public.documents (operation_id, client_id);
create index documents_activite_id_idx on public.documents (activite_id);
create index documents_ajoute_par_idx on public.documents (ajoute_par);

-- 2.5 Notifications ------------------------------------------------------------------------------------------

create table public.notifications (
  id bigint generated always as identity primary key,
  destinataire_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('mention', 'commentaire', 'tache_attribuee', 'taches_etape', 'etape', 'rejoint',
    'echeance', 'taches_du_jour')),
  client_id uuid references public.clients(id) on delete cascade,
  operation_id uuid references public.operations(id) on delete cascade,
  tache_id uuid references public.taches(id) on delete cascade,
  activite_id bigint references public.activites(id) on delete cascade,
  donnees jsonb not null default '{}',          -- codes et chiffres ; le texte est composé par lib/data/notifications.ts
  lien text not null check (lien ~ '^/[^/]'),   -- chemin interne seulement (refuse « //domaine »)
  cle_dedup text not null unique,               -- fournie par tout producteur : rejouable sans doublon
  email_mode text not null default 'aucun' check (email_mode in ('aucun', 'rapide', 'resume')),
  lue_le timestamptz,
  email_envoye_le timestamptz,
  email_tentatives smallint not null default 0,
  email_verrou_jusqua timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.notifications is 'Notifications, insérées seulement par private.notifier().';
create index notifications_destinataire on public.notifications (destinataire_id, created_at desc);
create index notifications_non_lues on public.notifications (destinataire_id, created_at desc) where lue_le is null;
create index notifications_a_envoyer on public.notifications (created_at)
  where email_mode = 'rapide' and lue_le is null and email_envoye_le is null;
create index notifications_client_id_idx on public.notifications (client_id);
create index notifications_operation_id_idx on public.notifications (operation_id);
create index notifications_tache_id_idx on public.notifications (tache_id);
create index notifications_activite_id_idx on public.notifications (activite_id);

-- 2.5 Mails --------------------------------------------------------------------------------------------------

create table public.emails (                    -- Phase 1 : envois ; Phase 2 : réponses, même table
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  sens text not null default 'sortant' check (sens in ('sortant', 'entrant')),
  utilisateur_id uuid not null references public.users(id) on delete restrict,   -- boîte de l'expéditeur, imposée
  expediteur text not null,                                                      -- imposé par trigger
  destinataires text[] not null check (cardinality(destinataires) between 1 and 10),
  copies text[] not null default '{}',
  objet text not null check (char_length(btrim(objet)) between 1 and 200),
  corps text not null check (char_length(corps) <= 20000),
  pieces_jointes uuid[] not null default '{}',   -- documents disponibles du même client, vérifiés par trigger
  statut text not null default 'en_cours' check (statut in ('en_cours', 'envoye', 'echec')),
  erreur text,
  cle_idempotence uuid not null unique,          -- créée à l'ouverture du formulaire : un double clic n'envoie qu'un mail
  conversation_id text,                          -- remplis en Phase 2
  internet_message_id text unique,
  created_at timestamptz not null default now(),
  envoye_le timestamptz,
  constraint emails_operation_client_fkey foreign key (operation_id, client_id)
    references public.operations (id, client_id) on update cascade on delete restrict
);
comment on table public.emails is 'Mails envoyés aux clients depuis la boîte Outlook du chargé.';
create index emails_client_id_created_at_idx on public.emails (client_id, created_at desc);
create index emails_operation_client_idx on public.emails (operation_id, client_id);
create index emails_utilisateur_id_idx on public.emails (utilisateur_id);

-- Journaux internes (schéma private, non exposé par l'API) ------------------------------------------------

create table private.journal_erreurs (
  id bigint generated always as identity primary key,
  source text not null,
  message text,
  contexte jsonb,
  created_at timestamptz not null default now()
);
create table private.journal_cron (
  id bigint generated always as identity primary key,
  statut integer,
  detail text,
  created_at timestamptz not null default now()
);
-- Journal des résumés du matin. La spécification écrit « on delete cascade », mais ses conventions
-- (« les clés étrangères vers users sont en RESTRICT : un compte se désactive, il ne se supprime pas ») ne
-- font d'exception que pour notifications : RESTRICT, comme les autres clés vers users.
create table private.resumes_envoyes (
  user_id uuid not null references public.users(id) on delete restrict,
  jour date not null,
  envoye_le timestamptz not null default now(),
  primary key (user_id, jour)
);

-- Fermeture : RLS sans policy, aucun droit pour anon -----------------------------------------------------------

alter table public.partenaires enable row level security;
alter table public.clients enable row level security;
alter table public.contacts enable row level security;
alter table public.client_villes enable row level security;
alter table public.operations enable row level security;
alter table public.operation_membres enable row level security;
alter table public.operation_partenaires enable row level security;
alter table public.modeles_taches enable row level security;
alter table public.activites enable row level security;
alter table public.taches enable row level security;
alter table public.documents enable row level security;
alter table public.notifications enable row level security;
alter table public.emails enable row level security;

-- Droits de table explicites, pour ne pas dépendre des privilèges par défaut de la plateforme. En production
-- (image 17.6), une nouvelle table de public et ses séquences (ici celles des colonnes identity, qui n'en ont
-- pas besoin pour une insertion) reçoivent tous les droits pour anon, authenticated et service_role ; sur une
-- image plus récente (branche de recette, 17.12, constaté le 4 décembre 2026), authenticated et service_role
-- n'y reçoivent plus ni lecture ni écriture. Ces lignes donnent le même résultat sur les deux : tous les
-- droits pour authenticated et service_role (la RLS filtre les lignes), aucun pour anon.
grant all on table public.partenaires, public.clients, public.contacts, public.client_villes, public.operations,
  public.operation_membres, public.operation_partenaires, public.modeles_taches, public.activites, public.taches,
  public.documents, public.notifications, public.emails
  to authenticated, service_role;
grant all on sequence public.activites_id_seq, public.notifications_id_seq to authenticated, service_role;
revoke all on table public.partenaires, public.clients, public.contacts, public.client_villes, public.operations,
  public.operation_membres, public.operation_partenaires, public.modeles_taches, public.activites, public.taches,
  public.documents, public.notifications, public.emails
  from anon;
revoke all on sequence public.activites_id_seq, public.notifications_id_seq from anon;

-- Journaux : jamais lus ni écrits depuis l'API, seulement par des fonctions SECURITY DEFINER (sprints 3 et 4).
alter table private.journal_erreurs enable row level security;
alter table private.journal_cron enable row level security;
alter table private.resumes_envoyes enable row level security;
revoke all on table private.journal_erreurs, private.journal_cron, private.resumes_envoyes
  from public, anon, authenticated;

-- Droits de colonnes de la section 2.5 : ils ne font que restreindre (les policies viennent au sprint 3).
revoke insert, update, delete on public.notifications from authenticated;    -- insérées par private.notifier()
grant update (lue_le) on public.notifications to authenticated;
revoke update on public.documents from authenticated;
grant update (nom, categorie, operation_id, activite_id, confidentiel) on public.documents to authenticated;
revoke update, delete on public.emails from authenticated;                    -- statut posé par la route serveur
