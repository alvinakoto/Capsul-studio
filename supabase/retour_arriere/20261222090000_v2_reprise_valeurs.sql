-- Annulation de la migration v2_reprise_valeurs (colonne reprise.correspondances.valeurs, valeurs importées de
-- Notion). À appliquer par apply_migration sous le nom annulation_reprise_valeurs. Ce fichier porte la version de la
-- migration qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce
-- dossier, section 13).
--
-- Quand s'en servir : la colonne pose un problème et aucune migration corrective ne peut passer à temps.
-- Indépendante des autres annulations : n'importe quand, avant annulation_reprise (qui, elle, emporte tout le
-- schéma, colonne comprise ; jouée ensuite, celle-ci refuse : la colonne n'existe plus).
--
-- Prérequis : la migration v2_reprise_valeurs appliquée ; aucun import en cours, et les scripts de reprise ramenés à
-- une version qui n'écrit pas la colonne (avant la fusion à trois), sinon l'import suivant échoue (colonne
-- introuvable).
--
-- Ce qui est perdu : les valeurs importées. L'empreinte reste : l'import d'avant la fusion à trois s'en sert seule,
-- mais ne sait plus quelles colonnes d'une ligne modifiée dans Studio suivaient encore Notion (il laisse alors toute
-- la ligne telle quelle). Refus tant qu'une correspondance a des valeurs, forçable par capsul.annulation_forcee = 'on'
-- ajouté juste après les deux lignes de bornes (README, section 4), après les avoir exportées (select base, page_id,
-- rang, table_cible, valeurs from reprise.correspondances where valeurs is not null).
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si un objet dépend de la colonne, en dehors de sa contrainte correspondances_valeurs_objet (index, index
--     partiel ou sur expression, statistique étendue, autre contrainte, vue...) ;
--   - si une colonne, un domaine ou un type composite stocke une ligne entière de reprise.correspondances (type de
--     ligne de la table, direct, en tableau ou par un domaine) : supprimer la colonne la ferait disparaître de ces
--     valeurs sans erreur ;
--   - si une correspondance a des valeurs (forçable, voir plus haut).
--   Ce qu'il ne voit pas : une fonction qui citerait la colonne dans son corps (aucune dépendance enregistrée), un
--   appel extérieur (les scripts de reprise).
--
-- Application (README, sections 3 et 13) : apply_migration, nom annulation_reprise_valeurs, texte de ce fichier à
-- l'identique, en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/
-- sous la version donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; alter table
-- verrouille un instant reprise.correspondances, et seulement elle.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_table oid := pg_catalog.to_regclass('reprise.correspondances');
  v_attnum smallint;
  v_dependants text;
  v_lignes bigint;
begin
  if v_table is not null then
    select a.attnum into v_attnum
      from pg_catalog.pg_attribute a
     where a.attrelid = v_table and a.attname = 'valeurs' and not a.attisdropped;
  end if;
  if v_attnum is null then
    raise exception 'annulation_reprise_valeurs refusée : la colonne reprise.correspondances.valeurs n''existe pas (migration jamais appliquée, déjà annulée, ou schéma reprise retiré). Rien n''a été changé.';
  end if;

  -- Objets qui dépendent de la colonne, hors sa contrainte de forme (supprimée avec elle). Une vue dépend par sa
  -- règle _RETURN : on nomme la vue.
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype in ('n', 'a')
     and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
     and d.refobjid = v_table and d.refobjsubid = v_attnum
     and not (d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass
              and d.objid = (select c.oid from pg_catalog.pg_constraint c
                              where c.conrelid = v_table and c.conname = 'correspondances_valeurs_objet'));
  if v_dependants is not null then
    raise exception 'annulation_reprise_valeurs refusée : des objets se servent de la colonne valeurs (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Valeurs qui stockent une ligne entière de reprise.correspondances : colonne d'une table (hors la table
  -- elle-même), domaine ou type composite, du type de ligne de la table, de son type tableau ou d'un domaine sur eux.
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t where t.oid = 'reprise.correspondances'::pg_catalog.regtype
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_dependants
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0
     and a.attrelid <> v_table;
  if v_dependants is not null then
    raise exception 'annulation_reprise_valeurs refusée : des colonnes stockent des lignes entières de reprise.correspondances (%), qui perdraient la colonne sans erreur. Les examiner d''abord. Rien n''a été changé.', v_dependants;
  end if;

  -- Données : verrou posé avant de compter, pour qu'aucune écriture validée pendant l'annulation ne se perde sans
  -- refus.
  lock table reprise.correspondances in share row exclusive mode;
  select pg_catalog.count(*) into v_lignes from reprise.correspondances where valeurs is not null;
  if v_lignes > 0 then
    if not v_forcee then
      raise exception 'annulation_reprise_valeurs refusée : % correspondance(s) ont des valeurs importées, qui seraient perdues. Les exporter (select base, page_id, rang, table_cible, valeurs from reprise.correspondances where valeurs is not null), puis ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_lignes;
    end if;
    raise notice 'annulation_reprise_valeurs forcée : valeurs importées de % correspondance(s) supprimées.', v_lignes;
  end if;
end $$;

-- 2. Colonne (sa contrainte part avec elle) --------------------------------------------------------------------

alter table reprise.correspondances drop column valeurs;

-- 3. Contrôle final ------------------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'reprise.correspondances'::pg_catalog.regclass and a.attname = 'valeurs'
                and not a.attisdropped) then
    raise exception 'annulation_reprise_valeurs annulée : la colonne valeurs existe encore. Rien n''a été changé.';
  end if;
end $$;
