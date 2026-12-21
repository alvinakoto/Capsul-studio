-- Annulation de la migration surfaces_multiples (colonnes projects.surface_type et projects.surfaces). À appliquer
-- par apply_migration sous le nom annulation_surfaces_multiples. Ce fichier porte la version de la migration
-- qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier,
-- section 12).
--
-- Quand s'en servir : les colonnes posent un problème en production et aucune migration corrective ne peut passer
-- à temps. Indépendante des annulations de la v2 : elle peut passer avant ou après elles.
--
-- Prérequis :
--   - la migration surfaces_multiples appliquée ;
--   - aucune version de l'application en service qui lise ou écrive ces colonnes : redéployer d'abord une version
--     d'avant les surfaces multiples, sinon l'enregistrement des fiches et leur PDF échouent (colonne introuvable).
--
-- Ce qui est perdu : le type des surfaces principales et les surfaces en plus. Refus tant qu'une fiche en a,
-- forçable par capsul.annulation_forcee = 'on' ajouté juste après les deux lignes de bornes (README, section 4),
-- après les avoir exportés (select id, surface_type, surfaces from public.projects where surface_type is not null
-- or surfaces <> '[]'::jsonb). La surface principale (surface_m2) reste.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée (ou en partie) ;
--   - si un objet dépend d'une des deux colonnes, en dehors des deux contraintes de la migration (index,
--     statistique étendue, autre contrainte, vue...) ;
--   - si une colonne, un domaine ou un type composite stocke une ligne entière de projects (type de ligne de la
--     table, direct, en tableau ou par un domaine) : supprimer les colonnes les ferait disparaître de ces valeurs
--     sans erreur ;
--   - si une fiche a un type de surface ou des surfaces en plus (forçable, voir plus haut).
--   Ce qu'il ne voit pas : une fonction qui citerait les colonnes dans son corps (aucune dépendance enregistrée),
--   un appel extérieur.
--
-- Application (README, sections 3 et 12) : apply_migration, nom annulation_surfaces_multiples, texte de ce fichier
-- à l'identique, en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/
-- sous la version donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; alter table
-- verrouille un instant projects.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_attnums smallint[];
  v_dependants text;
  v_lignes bigint;
begin
  select pg_catalog.array_agg(a.attnum order by a.attnum) into v_attnums
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname in ('surface_type', 'surfaces')
     and not a.attisdropped;
  if coalesce(pg_catalog.cardinality(v_attnums), 0) <> 2 then
    raise exception 'annulation_surfaces_multiples refusée : les colonnes projects.surface_type et projects.surfaces ne sont pas toutes les deux là (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Objets qui dépendent des colonnes, hors la valeur par défaut et les deux contraintes de la migration
  -- (supprimées avec elles). Une vue
  -- dépend par sa règle _RETURN : on nomme la vue.
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype in ('n', 'a')
     and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
     and d.refobjid = 'public.projects'::pg_catalog.regclass
     and d.refobjsubid = any (v_attnums)
     and d.classid <> 'pg_catalog.pg_attrdef'::pg_catalog.regclass   -- valeur par défaut de surfaces, retirée avec elle
     and not (d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass
              and d.objid in (select c.oid from pg_catalog.pg_constraint c
                               where c.conrelid = 'public.projects'::pg_catalog.regclass
                                 and c.conname in ('projects_surface_type_check', 'projects_surfaces_check')));
  if v_dependants is not null then
    raise exception 'annulation_surfaces_multiples refusée : des objets se servent de projects.surface_type ou de projects.surfaces (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Valeurs qui stockent une ligne entière de projects : colonne d'une table (hors projects elle-même), domaine ou
  -- type composite, du type de ligne de la table, de son type tableau ou d'un domaine sur eux.
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t where t.oid = 'public.projects'::pg_catalog.regtype
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_dependants
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0
     and a.attrelid <> 'public.projects'::pg_catalog.regclass;
  if v_dependants is not null then
    raise exception 'annulation_surfaces_multiples refusée : des colonnes stockent des lignes entières de projects (%), qui perdraient les colonnes sans erreur. Les examiner d''abord. Rien n''a été changé.', v_dependants;
  end if;

  -- Données : verrou posé avant de compter, pour qu'aucune écriture validée pendant l'annulation ne se perde
  -- sans refus.
  lock table public.projects in share row exclusive mode;
  select pg_catalog.count(*) into v_lignes
    from public.projects where surface_type is not null or surfaces <> '[]'::jsonb;
  if v_lignes > 0 then
    if not v_forcee then
      raise exception 'annulation_surfaces_multiples refusée : % fiche(s) ont un type de surface ou des surfaces en plus, qui seraient perdus. Les exporter (select id, surface_type, surfaces from public.projects where surface_type is not null or surfaces <> ''[]''::jsonb), puis ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_lignes;
    end if;
    raise notice 'annulation_surfaces_multiples forcée : type de surface ou surfaces en plus effacés sur % fiche(s).', v_lignes;
  end if;
end $$;

-- 2. Retrait -------------------------------------------------------------------------------------------------

alter table public.projects
  drop constraint projects_surfaces_check,
  drop constraint projects_surface_type_check,
  drop column surfaces,
  drop column surface_type;

-- 3. Contrôle final ------------------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.projects'::pg_catalog.regclass
                and a.attname in ('surface_type', 'surfaces') and not a.attisdropped) then
    raise exception 'annulation_surfaces_multiples : les colonnes sont encore là après leur retrait. Rien n''a été changé.';
  end if;
end $$;
