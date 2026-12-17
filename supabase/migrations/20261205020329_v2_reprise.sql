-- Schéma de la reprise Notion (sprint 1, spécification docs/v2/phase-1.md, section 10).
--
-- Objet :
--   1. schéma reprise : seuls les scripts de scripts/reprise-notion/ y lisent et y écrivent, en rôle postgres
--      par Supavisor (mode session), comme le prévoit la section 10. L'API ne le voit pas : il n'est pas dans
--      les schémas exposés par PostgREST, et ni anon, ni authenticated, ni service_role n'y a le moindre
--      droit (la RLS, activée sans policy, ferme aussi les tables si le schéma venait à être exposé) ;
--   2. reprise.notion_brut : une ligne par page et par base, telle que l'API de Notion la rend (propriétés en
--      jsonb, fichiers listés à part, texte de la page pour les bases qui en ont), avec l'empreinte sha256 des
--      propriétés pour voir ce qui change d'une lecture à l'autre ;
--   3. reprise.correspondances : page Notion (base, page, rang) vers l'identifiant Studio, par table cible,
--      avec l'empreinte des colonnes importées. C'est la seule clé de reprise, pour toutes les entités : le
--      script cherche toujours par page, jamais par nom. Le rang distingue les personnes découpées dans un même
--      nom ; un client fusionné a plusieurs pages qui pointent vers lui ;
--   4. reprise.anomalies : bloquante, à vérifier ou info, relevées par la lecture, l'import ou les contrôles.
--
-- Codes des bases (colonne base) : suivi_projets (« Suivi Projets Client »), clients_recherche (« Clients
-- Recherche Capsul »), clients_capsul (« Clients Capsul »), interactions (« Interactions client »),
-- campagne_partenaires_2025 (« Liste Clients - Assurance de prêt / Fiscalité », campagne d'octobre 2025).
--
-- Effet sur l'application en service : aucun. Aucune table, policy ni fonction de public ou de private n'est
-- touchée ; aucune table n'est verrouillée en dehors du nouveau schéma.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier). Elle refuse tant que les tables du schéma
-- contiennent des lignes, sauf réglage capsul.annulation_forcee (les correspondances sont les seules clés de
-- reprise : les perdre après un import ferait créer des doublons au passage suivant).

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

create schema reprise;
comment on schema reprise is
  'Reprise Notion (spécification v2, section 10). Scripts de scripts/reprise-notion/ seulement, en rôle postgres : '
  'jamais exposé par l''API, aucun droit pour anon, authenticated ni service_role.';

-- 1. Pages lues ------------------------------------------------------------------------------------------------

create table reprise.notion_brut (
  base text not null check (base in ('suivi_projets', 'clients_recherche', 'clients_capsul', 'interactions',
                                     'campagne_partenaires_2025')),
  page_id uuid not null,
  titre text,                                            -- propriété titre, en texte brut
  proprietes jsonb not null check (pg_catalog.jsonb_typeof(proprietes) = 'object'),   -- telles que l'API les rend
  fichiers jsonb not null default '[]' check (pg_catalog.jsonb_typeof(fichiers) = 'array'),
                                                         -- [{propriete, rang, nom, type: file | external, url}]
  contenu text,                                          -- texte des blocs de la page, si la base en a besoin
  cree_le timestamptz not null,                          -- created_time de Notion
  modifie_le timestamptz not null,                       -- last_edited_time de Notion
  dans_corbeille boolean not null default false,         -- in_trash de Notion
  url text,
  empreinte text not null check (empreinte ~ '^[0-9a-f]{64}$'),   -- sha256 des propriétés, du titre et du contenu
  lu_le timestamptz not null default pg_catalog.now(),   -- dernière lecture qui a vu la page
  primary key (base, page_id)
);
comment on table reprise.notion_brut is
  'Une ligne par page et par base Notion, telle que l''API la rend (spécification v2, section 10). Une page qui '
  'n''apparaît plus dans une lecture garde sa ligne, avec un lu_le plus ancien : la lecture le signale.';

-- 2. Correspondances page Notion -> identifiant Studio ---------------------------------------------------------

create table reprise.correspondances (
  base text not null,
  page_id uuid not null,
  rang smallint not null default 0 check (rang between 0 and 99),   -- personnes découpées dans un même nom
  table_cible text not null check (table_cible in ('clients', 'contacts', 'client_villes', 'operations',
                                                   'operation_membres', 'operation_partenaires', 'activites',
                                                   'documents')),
  cible_id text not null check (cible_id <> ''),       -- identifiant Studio (uuid ou entier selon la table)
  empreinte text not null check (empreinte ~ '^[0-9a-f]{64}$'),   -- sha256 des colonnes importées
  importe_le timestamptz not null default pg_catalog.now(),
  primary key (base, page_id, rang, table_cible),
  constraint correspondances_page foreign key (base, page_id)
    references reprise.notion_brut (base, page_id) on delete restrict
);
create index correspondances_cible_idx on reprise.correspondances (table_cible, cible_id);
comment on table reprise.correspondances is
  'Seule clé de reprise (spécification v2, section 10) : le script cherche toujours par page, jamais par nom. '
  'Plusieurs pages peuvent pointer vers le même identifiant (client fusionné).';

-- 3. Anomalies -------------------------------------------------------------------------------------------------

create table reprise.anomalies (
  id bigint generated always as identity primary key,
  base text,                                             -- vides pour une anomalie qui ne vise aucune page
  page_id uuid,
  gravite text not null check (gravite in ('bloquante', 'a_verifier', 'info')),
  code text not null check (code ~ '^[a-z][a-z0-9_]*$'), -- email_invalide, etape_contradictoire, conflit...
  message text not null check (message <> ''),
  donnees jsonb not null default '{}' check (pg_catalog.jsonb_typeof(donnees) = 'object'),
  releve_le timestamptz not null default pg_catalog.now(),
  constraint anomalies_page check ((base is null) = (page_id is null)),
  constraint anomalies_page_lue foreign key (base, page_id)
    references reprise.notion_brut (base, page_id) on delete cascade
);
create index anomalies_page_idx on reprise.anomalies (base, page_id);
create index anomalies_releve_idx on reprise.anomalies (releve_le);
comment on table reprise.anomalies is
  'Anomalies de la reprise : bloquante (arrête l''import), à vérifier ou info (spécification v2, section 10).';

-- 4. Droits : rien pour l'API ----------------------------------------------------------------------------------

alter table reprise.notion_brut enable row level security;
alter table reprise.correspondances enable row level security;
alter table reprise.anomalies enable row level security;

revoke all on schema reprise from public, anon, authenticated, service_role;
revoke all on all tables in schema reprise from public, anon, authenticated, service_role;
revoke all on all sequences in schema reprise from public, anon, authenticated, service_role;

-- 5. Contrôle final --------------------------------------------------------------------------------------------

do $$
declare
  v_droits text;
  v_expose text;
begin
  -- Aucun droit pour l'API, ni sur le schéma ni sur ses objets (PUBLIC compris)
  select pg_catalog.string_agg(x.droit, ', ' order by x.droit)
    into v_droits
    from (
      select pg_catalog.format('%s sur le schéma pour %s', p.privilege, r.role) as droit
        from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r(role)
       cross join pg_catalog.unnest(array['usage', 'create']) as p(privilege)
       where pg_catalog.has_schema_privilege(r.role, 'reprise', p.privilege)
      union all
      select pg_catalog.format('%s sur %s pour %s', a.privilege_type, c.oid::pg_catalog.regclass,
                               case when a.grantee = 0 then 'PUBLIC' else a.grantee::pg_catalog.regrole::text end)
        from pg_catalog.pg_class c
       cross join lateral pg_catalog.aclexplode(c.relacl) as a
       where c.relnamespace = 'reprise'::pg_catalog.regnamespace
         and (a.grantee = 0 or a.grantee::pg_catalog.regrole::text in ('anon', 'authenticated', 'service_role'))
    ) as x;
  if v_droits is not null then
    raise exception 'v2_reprise annulée : droits inattendus pour l''API (%). Rien n''a été changé.', v_droits;
  end if;

  -- Le schéma ne doit pas figurer dans les schémas exposés par PostgREST (réglage pgrst.db_schemas, s'il est posé
  -- sur le rôle authenticator ; sur la plateforme, la liste se règle dans les paramètres de l'API)
  select c.reglage
    into v_expose
    from pg_catalog.pg_roles r
   cross join lateral pg_catalog.unnest(r.rolconfig) as c(reglage)
   where r.rolname = 'authenticator'
     and c.reglage like 'pgrst.db_schemas=%'
     and 'reprise' = any (pg_catalog.string_to_array(pg_catalog.replace(pg_catalog.split_part(c.reglage, '=', 2), ' ', ''), ','));
  if v_expose is not null then
    raise exception 'v2_reprise annulée : le schéma reprise est exposé par l''API (%). Le retirer des schémas exposés avant d''appliquer. Rien n''a été changé.', v_expose;
  end if;
end $$;
