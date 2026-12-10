-- 09. Schéma de la reprise Notion (migration v2_reprise, spécification section 10), joué sous postgres :
-- structure des trois tables, contraintes, et aucun droit pour l'API (anon, authenticated, service_role, PUBLIC).
-- Le fichier 10_reprise_api.sql vérifie la même fermeture depuis une vraie session de l'API.
begin;
set local client_min_messages = warning;
select plan(26);

-- 1. Structure
select has_schema('reprise', 'Le schéma reprise existe');
select tables_are('reprise', array['notion_brut', 'correspondances', 'anomalies'],
  'Le schéma reprise contient exactement notion_brut, correspondances et anomalies');
select col_is_pk('reprise', 'notion_brut', array['base', 'page_id'], 'notion_brut : une ligne par base et par page');
select col_is_pk('reprise', 'correspondances', array['base', 'page_id', 'rang', 'table_cible'],
  'correspondances : clé (base, page, rang, table cible)');
select fk_ok('reprise', 'correspondances', array['base', 'page_id'], 'reprise', 'notion_brut', array['base', 'page_id'],
  'Une correspondance vise une page lue');
select fk_ok('reprise', 'anomalies', array['base', 'page_id'], 'reprise', 'notion_brut', array['base', 'page_id'],
  'Une anomalie de page vise une page lue');
select is_empty($$
  select c.relname from pg_catalog.pg_class c
   where c.relnamespace = 'reprise'::pg_catalog.regnamespace and c.relkind = 'r' and not c.relrowsecurity
$$, 'La RLS est activée sur les trois tables (sans policy : fermées si le schéma venait à être exposé)');
select is_empty($$
  select p.polname from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
   where c.relnamespace = 'reprise'::pg_catalog.regnamespace
$$, 'Aucune policy sur les tables du schéma reprise');

-- 2. Droits : rien pour l'API
select is_empty($$
  select r.role || ' : ' || p.privilege
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r(role)
   cross join pg_catalog.unnest(array['usage', 'create']) as p(privilege)
   where pg_catalog.has_schema_privilege(r.role, 'reprise', p.privilege)
$$, 'Ni anon, ni authenticated, ni service_role n''a de droit sur le schéma reprise');
select is_empty($$
  select c.oid::pg_catalog.regclass::text || ' : ' || a.privilege_type
    from pg_catalog.pg_class c
   cross join lateral pg_catalog.aclexplode(c.relacl) as a
   where c.relnamespace = 'reprise'::pg_catalog.regnamespace
     and (a.grantee = 0 or a.grantee::pg_catalog.regrole::text in ('anon', 'authenticated', 'service_role'))
$$, 'Aucun droit accordé sur les tables et séquences du schéma reprise, à PUBLIC compris');
select is_empty($$
  select r.role || ' : ' || t.tbl
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r(role)
   cross join pg_catalog.unnest(array['reprise.notion_brut', 'reprise.correspondances', 'reprise.anomalies']) as t(tbl)
   where pg_catalog.has_table_privilege(r.role, t.tbl, 'select, insert, update, delete, truncate')
$$, 'Aucun rôle de l''API ne peut lire ni écrire les tables du schéma reprise');

-- 3. Contraintes de notion_brut
select lives_ok($$
  insert into reprise.notion_brut (base, page_id, titre, proprietes, cree_le, modifie_le, empreinte)
  values ('suivi_projets', '11111111-1111-4111-8111-111111111111', '3 rue de l''Essai', '{"Ville": {"select": {"name": "Reims"}}}',
          '2025-03-01T10:00:00Z', '2026-12-01T10:00:00Z', repeat('a', 64))
$$, 'Une page lue s''enregistre (fichiers et corbeille par défaut)');
select is((select pg_catalog.jsonb_typeof(fichiers) || ' ' || dans_corbeille::text from reprise.notion_brut
            where page_id = '11111111-1111-4111-8111-111111111111'), 'array false',
  'Par défaut : liste de fichiers vide, page hors corbeille');
select throws_ok($$
  insert into reprise.notion_brut (base, page_id, proprietes, cree_le, modifie_le, empreinte)
  values ('projets_2024', '22222222-2222-4222-8222-222222222222', '{}', now(), now(), repeat('b', 64))
$$, '23514', null, 'Une base hors des cinq bases reprises est refusée (l''ancienne base « Projets » est écartée)');
select throws_ok($$
  insert into reprise.notion_brut (base, page_id, proprietes, cree_le, modifie_le, empreinte)
  values ('clients_recherche', '22222222-2222-4222-8222-222222222222', '[]', now(), now(), repeat('b', 64))
$$, '23514', null, 'Des propriétés qui ne sont pas un objet JSON sont refusées');
select throws_ok($$
  insert into reprise.notion_brut (base, page_id, proprietes, cree_le, modifie_le, empreinte)
  values ('clients_recherche', '22222222-2222-4222-8222-222222222222', '{}', now(), now(), 'pas-une-empreinte')
$$, '23514', null, 'Une empreinte qui n''est pas un sha256 en hexadécimal est refusée');
select throws_ok($$
  insert into reprise.notion_brut (base, page_id, proprietes, cree_le, modifie_le, empreinte)
  values ('suivi_projets', '11111111-1111-4111-8111-111111111111', '{}', now(), now(), repeat('c', 64))
$$, '23505', null, 'Une même page ne s''enregistre qu''une fois par base');

-- 4. Correspondances
select lives_ok($$
  insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte)
  values ('suivi_projets', '11111111-1111-4111-8111-111111111111', 0, 'operations',
          '33333333-3333-4333-8333-333333333333', repeat('d', 64))
$$, 'Une correspondance page -> opération s''enregistre');
select throws_ok($$
  insert into reprise.correspondances (base, page_id, table_cible, cible_id, empreinte)
  values ('clients_recherche', '44444444-4444-4444-8444-444444444444', 'clients', 'x', repeat('d', 64))
$$, '23503', null, 'Une correspondance vers une page jamais lue est refusée');
select throws_ok($$
  insert into reprise.correspondances (base, page_id, table_cible, cible_id, empreinte)
  values ('suivi_projets', '11111111-1111-4111-8111-111111111111', 'projects', 'x', repeat('d', 64))
$$, '23514', null, 'Une table cible hors du suivi est refusée (les fiches d''analyse ne sont pas reprises)');
select throws_ok($$
  delete from reprise.notion_brut where page_id = '11111111-1111-4111-8111-111111111111'
$$, '23503', null, 'Une page qui a une correspondance ne se supprime pas : la clé de reprise est gardée');

-- 5. Anomalies
select lives_ok($$
  insert into reprise.anomalies (base, page_id, gravite, code, message)
  values ('suivi_projets', '11111111-1111-4111-8111-111111111111', 'a_verifier', 'etape_contradictoire',
          'État Archivé et étape Terminé')
$$, 'Une anomalie de page s''enregistre');
select lives_ok($$
  insert into reprise.anomalies (gravite, code, message, donnees)
  values ('bloquante', 'pages_manquantes', 'Pages par base : écart', '{"base": "suivi_projets", "ecart": 1}')
$$, 'Une anomalie sans page (contrôle chiffré) s''enregistre');
select throws_ok($$
  insert into reprise.anomalies (base, gravite, code, message) values ('suivi_projets', 'info', 'x', 'y')
$$, '23514', null, 'Une anomalie qui nomme une base sans page est refusée');
select throws_ok($$
  insert into reprise.anomalies (gravite, code, message) values ('grave', 'x', 'y')
$$, '23514', null, 'Une gravité hors de bloquante, a_verifier et info est refusée');
select throws_ok($$
  insert into reprise.anomalies (gravite, code, message) values ('info', 'Code Avec Espaces', 'y')
$$, '23514', null, 'Un code d''anomalie hors du format snake_case est refusé');

select * from finish();
rollback;
