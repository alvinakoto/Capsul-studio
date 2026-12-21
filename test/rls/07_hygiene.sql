-- 07. Hygiène du schéma : contrôles du catalogue, joués sous postgres, qui reprennent les conventions de la
-- spécification (section 2, « Conventions et ordre d'application ») et les avertissements que get_advisors ne
-- doit pas montrer (function_search_path_mutable, unindexed_foreign_keys).
-- Chaque contrôle liste les objets en défaut : le message d'échec dit quoi corriger.
-- Les objets qui appartiennent à une extension (pg_trgm, unaccent, uuid-ossp...) sont exclus.
begin;
set local client_min_messages = warning;
select plan(17);

-- 1. Les 13 tables de 2.2 à 2.5 existent
select is_empty($$
  select t from unnest(array['partenaires', 'clients', 'contacts', 'client_villes', 'operations', 'operation_membres',
                             'operation_partenaires', 'modeles_taches', 'activites', 'taches', 'documents', 'notifications',
                             'emails']) as t
   where pg_catalog.to_regclass('public.' || t) is null
$$, 'Les 13 tables du squelette (2.2 à 2.5) existent dans public');

-- 2. Fonctions : search_path fixé, droits d'exécution retirés à PUBLIC et à anon
select is_empty($$
  select p.oid::pg_catalog.regprocedure::text
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and not exists (select 1 from pg_catalog.pg_depend d
                      where d.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from pg_catalog.unnest(p.proconfig) as c where c like 'search_path=%')
$$, 'Toute fonction des schémas public et private fixe son search_path');

select is_empty($$
  select p.oid::pg_catalog.regprocedure::text
    from pg_catalog.pg_proc p
   where p.pronamespace = 'private'::pg_catalog.regnamespace
     and exists (select 1 from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) as a
                  where a.grantee = 0 and a.privilege_type = 'EXECUTE')
$$, 'Aucune fonction du schéma private n''est exécutable par PUBLIC');

select is_empty($$
  select p.oid::pg_catalog.regprocedure::text
    from pg_catalog.pg_proc p
   where p.pronamespace = 'private'::pg_catalog.regnamespace
     and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
$$, 'Aucune fonction du schéma private n''est exécutable par anon');

select is_empty($$
  select p.oid::pg_catalog.regprocedure::text
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::pg_catalog.regnamespace
     and not exists (select 1 from pg_catalog.pg_depend d
                      where d.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.objid = p.oid and d.deptype = 'e')
     and p.proname <> 'update_updated_at'   -- fonction de trigger antérieure à la v2, droits par défaut conservés
     and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
$$, 'Aucune nouvelle fonction du schéma public n''est exécutable par anon (creer_client, clients_similaires...)');

select is_empty($$
  select p.oid::pg_catalog.regprocedure::text
    from pg_catalog.pg_proc p
   where p.pronamespace = 'private'::pg_catalog.regnamespace
     and p.prorettype = 'pg_catalog.trigger'::pg_catalog.regtype
     and pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
$$, 'Aucune fonction de trigger du schéma private n''est exécutable par authenticated');

-- 3. Clés étrangères : chacune couverte par un index complet (non partiel) dont les premières colonnes sont
--    exactement celles de la clé, dans le même ordre ; celles vers users en RESTRICT, sauf notifications (seule
--    exception des conventions ; private.resumes_envoyes, en cascade dans le texte de 2.5, suit la règle)
select is_empty($$
  select pg_catalog.format('%s.%s (%s)', c.conrelid::pg_catalog.regclass, c.conname,
           (select pg_catalog.string_agg(a.attname, ', ' order by k.n)
              from pg_catalog.unnest(c.conkey) with ordinality as k(attnum, n)
              join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum))
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
   where c.contype = 'f'
     and t.relnamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and not exists (
       select 1 from pg_catalog.pg_index i
        where i.indrelid = c.conrelid
          and i.indisvalid
          and i.indpred is null
          and (pg_catalog.string_to_array(i.indkey::text, ' ')::smallint[])[1:pg_catalog.cardinality(c.conkey)] = c.conkey)
$$, 'Toute clé étrangère de public et private est couverte par un index complet qui commence par ses colonnes');

select is_empty($$
  select pg_catalog.format('%s.%s', c.conrelid::pg_catalog.regclass, c.conname)
    from pg_catalog.pg_constraint c
   where c.contype = 'f'
     and c.confrelid = 'public.users'::pg_catalog.regclass
     and c.confdeltype <> 'r'
     and c.conrelid <> 'public.notifications'::pg_catalog.regclass
$$, 'Toute clé étrangère vers users est en ON DELETE RESTRICT, sauf celle de notifications (un compte se désactive, il ne se supprime pas)');

-- 4. Codes en text et CHECK, jamais d'ENUM
select is_empty($$
  select t.typnamespace::pg_catalog.regnamespace || '.' || t.typname
    from pg_catalog.pg_type t
   where t.typtype = 'e' and t.typnamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
$$, 'Aucun type ENUM dans public ni private');

-- 5. RLS et policies
select is_empty($$
  select c.relname::text
    from pg_catalog.pg_class c
   where c.relnamespace = 'public'::pg_catalog.regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
$$, 'Toute table du schéma public a la RLS activée');

select is_empty($$
  select pg_catalog.format('%s : %s', tablename, policyname)
    from pg_catalog.pg_policies
   where schemaname = 'public' and 'public' = any (roles)
$$, 'Aucune policy « to public » sur les tables de public (projects, project_images, villes, users et les nouvelles tables)');

select is_empty($$
  select policyname::text
    from pg_catalog.pg_policies
   where schemaname = 'storage' and tablename = 'objects' and 'public' = any (roles)
$$, 'Aucune policy « to public » sur storage.objects (seuls les buckets project-images et villes existent au sprint 1)');

select is_empty($$
  select pg_catalog.format('%s.%s : %s', schemaname, tablename, policyname)
    from pg_catalog.pg_policies
   where schemaname in ('public', 'storage')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(auth\.role\(\)|->>\s*''role'')'
$$, 'Aucune policy ne teste le rôle du jeton (auth.role() ou ->> ''role'') : la clause « to » et private.is_admin() en tiennent lieu');

-- Conventions : dans une policy, auth.uid(), private.est_membre_actif() et private.is_admin(), qui ne dépendent
-- pas de la ligne, sont écrits (select ...) pour n'être évalués qu'une fois par requête (avertissement
-- auth_rls_initplan de get_advisors). pg_policies les rend alors « ( SELECT auth.uid() AS uid) ».
select is_empty($$
  select pg_catalog.format('%s.%s : %s (%s)', p.schemaname, p.tablename, p.policyname, f.fn)
    from pg_catalog.pg_policies p
   cross join lateral (select coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') as e) x
   cross join lateral pg_catalog.unnest(array['auth.uid()', 'auth.jwt()', 'private.est_membre_actif()', 'private.is_admin()']) as f(fn)
   where p.schemaname in ('public', 'storage')
     and (pg_catalog.length(x.e) - pg_catalog.length(pg_catalog.replace(x.e, f.fn, ''))) / pg_catalog.length(f.fn)
       > (pg_catalog.length(x.e) - pg_catalog.length(pg_catalog.replace(x.e, 'SELECT ' || f.fn, ''))) / pg_catalog.length('SELECT ' || f.fn)
$$, 'Dans les policies, auth.uid(), auth.jwt(), private.est_membre_actif() et private.is_admin() sont tous écrits (select ...)');

-- 6. anon n'a aucun droit sur les nouvelles tables, ni sur la table ni sur une colonne
select is_empty($$
  select t from unnest(array['partenaires', 'clients', 'contacts', 'client_villes', 'operations', 'operation_membres',
                             'operation_partenaires', 'modeles_taches', 'activites', 'taches', 'documents', 'notifications',
                             'emails']) as t
   where case when pg_catalog.to_regclass('public.' || t) is null then false
              else pg_catalog.has_table_privilege('anon', 'public.' || t,
                     'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                or pg_catalog.has_any_column_privilege('anon', 'public.' || t, 'SELECT, INSERT, UPDATE, REFERENCES')
         end
$$, 'anon n''a aucun droit, de table ni de colonne, sur les 13 nouvelles tables');

-- 7. Aucun de nos triggers posés sur une table gérée par Supabase (schémas auth, storage, realtime) ne dépend
--    d'une de ses colonnes, par une liste « update of » ou une clause when : PostgreSQL refuserait alors au
--    service Auth ou Storage tout changement de type de cette colonne (0A000) et sa suppression (2BP01).
select is_empty($$
  select pg_catalog.format('%s : %s (colonne %s)', t.tgrelid::pg_catalog.regclass, t.tgname, a.attname)
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_proc f on f.oid = t.tgfoid
    join pg_catalog.pg_depend d on d.classid = 'pg_catalog.pg_trigger'::pg_catalog.regclass and d.objid = t.oid
                               and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
                               and d.refobjid = t.tgrelid and d.refobjsubid <> 0
    join pg_catalog.pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where c.relnamespace::pg_catalog.regnamespace::text in ('auth', 'storage', 'realtime')
     and f.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and not t.tgisinternal
$$, 'Aucun de nos triggers sur une table d''auth, de storage ou de realtime ne dépend d''une colonne (il bloquerait les migrations du service)');

-- 8. Les colonnes de users ajoutées par le socle : compte inactif par défaut
select is(tests.valeur($$
  select pg_catalog.pg_get_expr(d.adbin, d.adrelid)
    from pg_catalog.pg_attrdef d
    join pg_catalog.pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
   where d.adrelid = 'public.users'::pg_catalog.regclass and a.attname = 'actif'
$$), 'false', 'users.actif vaut false par défaut : un compte inscrit n''a accès à rien avant activation');

select * from finish();
rollback;
