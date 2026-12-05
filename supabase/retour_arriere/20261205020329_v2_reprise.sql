-- Annulation de la migration v2_reprise (sprint 1 de la v2 : schéma de la reprise Notion). À appliquer par
-- apply_migration sous le nom annulation_reprise. Ce fichier porte la version de la migration qu'il annule ; il
-- la suit quand elle prend sa version de production (git mv, voir le README de ce dossier).
--
-- Quand s'en servir : le schéma reprise pose un problème et aucune migration corrective ne peut passer à temps ;
-- ou bien il faut annuler davantage, et cette annulation est alors la première de toutes (annulation_reprise,
-- puis annulation_rpc_clients, annulation_droits_clients, annulation_squelette, annulation_socle). Jouée seule,
-- elle laisse en place tout le reste du sprint 1.
--
-- Prérequis :
--   - la migration v2_reprise appliquée ;
--   - aucun script de reprise en cours (scripts/reprise-notion/) : il échouerait, schéma introuvable ;
--   - aucun objet d'une migration plus récente dans le schéma reprise, ni hors du schéma qui s'en serve : le
--     script le vérifie et refuse sinon.
--
-- Ce qui est perdu : le schéma et ses trois tables. Les pages lues (notion_brut) et les anomalies se refont par
-- une nouvelle lecture de Notion ; les correspondances, non : ce sont les seules clés de reprise, et un import
-- relancé sans elles créerait des doublons. D'où le garde-fou sur les lignes, ci-dessous. Les clients,
-- opérations et documents déjà importés restent dans leurs tables.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si un objet hors du schéma reprise se sert d'un de ses objets (vue, fonction, clé étrangère, policy...) ;
--   - si le schéma contient un objet que la migration n'a pas créé (table, vue, fonction, type) ;
--   - si une table du schéma contient des lignes. Seul ce dernier se force, par le réglage
--     capsul.annulation_forcee = 'on' ajouté juste après les deux lignes de bornes (README, section 4) : il
--     atteste que les lignes ont été exportées ou qu'elles peuvent être perdues (branche de recette).
--
-- Application : apply_migration, nom annulation_reprise, texte de ce fichier à l'identique ; puis copier ce
-- fichier dans supabase/migrations/ sous la version que la production lui a donnée. Pour rétablir le schéma,
-- appliquer de nouveau la migration sous un nouveau nom.
--
-- Bornes en tête, comme les migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la transaction.
-- Elle ne verrouille que les tables du schéma reprise et ne touche à aucune policy.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_schema oid;
  v_dependants text;
  v_inattendus text;
  v_lignes text;
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
begin
  v_schema := pg_catalog.to_regnamespace('reprise');
  if v_schema is null then
    raise exception 'annulation_reprise refusée : le schéma reprise n''existe pas (migration v2_reprise jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Objets hors du schéma qui se servent d'un objet du schéma (ou du schéma lui-même) : drop schema ... cascade
  -- les emporterait sans rien dire.
  select pg_catalog.string_agg(distinct pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid), ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype = 'n'
     and (   (d.refclassid = 'pg_catalog.pg_namespace'::pg_catalog.regclass and d.refobjid = v_schema)
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid in (select c.oid from pg_catalog.pg_class c where c.relnamespace = v_schema))
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass
              and d.refobjid in (select t.oid from pg_catalog.pg_type t where t.typnamespace = v_schema)))
     and coalesce(
           case d.classid
             when 'pg_catalog.pg_class'::pg_catalog.regclass then
               (select c.relnamespace from pg_catalog.pg_class c where c.oid = d.objid)
             when 'pg_catalog.pg_constraint'::pg_catalog.regclass then
               (select c.connamespace from pg_catalog.pg_constraint c where c.oid = d.objid)
             when 'pg_catalog.pg_type'::pg_catalog.regclass then
               (select t.typnamespace from pg_catalog.pg_type t where t.oid = d.objid)
             when 'pg_catalog.pg_proc'::pg_catalog.regclass then
               (select p.pronamespace from pg_catalog.pg_proc p where p.oid = d.objid)
             when 'pg_catalog.pg_rewrite'::pg_catalog.regclass then
               (select c.relnamespace from pg_catalog.pg_rewrite r join pg_catalog.pg_class c on c.oid = r.ev_class
                 where r.oid = d.objid)
             when 'pg_catalog.pg_trigger'::pg_catalog.regclass then
               (select c.relnamespace from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid
                 where t.oid = d.objid)
             when 'pg_catalog.pg_policy'::pg_catalog.regclass then
               (select c.relnamespace from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid = p.polrelid
                 where p.oid = d.objid)
             when 'pg_catalog.pg_attrdef'::pg_catalog.regclass then
               (select c.relnamespace from pg_catalog.pg_attrdef a join pg_catalog.pg_class c on c.oid = a.adrelid
                 where a.oid = d.objid)
           end, 0) <> v_schema;
  if v_dependants is not null then
    raise exception 'annulation_reprise refusée : des objets hors du schéma reprise s''en servent encore (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Objets du schéma que la migration n'a pas créés (migration plus récente, objet posé à la main)
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_inattendus
    from (
      select pg_catalog.format('%s %s', case c.relkind when 'r' then 'table' when 'p' then 'table' when 'v' then 'vue'
                                                        when 'm' then 'vue matérialisée' when 'f' then 'table externe'
                                                        when 'c' then 'type' when 'S' then 'séquence'
                                                        else 'objet' end, c.oid::pg_catalog.regclass) as objet
        from pg_catalog.pg_class c
       where c.relnamespace = v_schema
         and c.relkind in ('r', 'p', 'v', 'm', 'f', 'c', 'S')
         and c.relname not in ('notion_brut', 'correspondances', 'anomalies')
         -- séquence d'une colonne identity des tables connues (anomalies.id)
         and not (c.relkind = 'S' and exists (
               select 1 from pg_catalog.pg_depend s
                where s.classid = 'pg_catalog.pg_class'::pg_catalog.regclass and s.objid = c.oid
                  and s.deptype in ('a', 'i')
                  and s.refobjid in (select k.oid from pg_catalog.pg_class k
                                      where k.relnamespace = v_schema
                                        and k.relname in ('notion_brut', 'correspondances', 'anomalies'))))
      union all
      select pg_catalog.format('fonction %s', p.oid::pg_catalog.regprocedure)
        from pg_catalog.pg_proc p
       where p.pronamespace = v_schema
      union all
      select pg_catalog.format('type %s', t.oid::pg_catalog.regtype)
        from pg_catalog.pg_type t
       where t.typnamespace = v_schema
         and t.typtype in ('c', 'd', 'e', 'r', 'm')
         and t.typrelid = 0
    ) as x;
  if v_inattendus is not null then
    raise exception 'annulation_reprise refusée : objets inattendus dans le schéma reprise (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;

  -- Lignes : les correspondances sont les seules clés de reprise
  select pg_catalog.string_agg(pg_catalog.format('%s : %s', x.nom, x.n), ', ' order by x.nom)
    into v_lignes
    from (
      select 'reprise.anomalies' as nom, (select pg_catalog.count(*) from reprise.anomalies) as n
      union all
      select 'reprise.correspondances', (select pg_catalog.count(*) from reprise.correspondances)
      union all
      select 'reprise.notion_brut', (select pg_catalog.count(*) from reprise.notion_brut)
    ) as x
   where x.n > 0;
  if v_lignes is not null then
    if not v_forcee then
      raise exception 'annulation_reprise refusée : le schéma reprise contient des lignes (%). Les exporter d''abord, puis appliquer la version forcée (capsul.annulation_forcee, README, section 4). Rien n''a été changé.', v_lignes;
    end if;
    raise notice 'annulation_reprise forcée : lignes supprimées avec le schéma (%).', v_lignes;
  end if;
end $$;

-- 2. Schéma ---------------------------------------------------------------------------------------------------

drop schema reprise cascade;

-- 3. Contrôle final -------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regnamespace('reprise') is not null then
    raise exception 'annulation_reprise annulée : le schéma reprise existe encore. Rien n''a été changé.';
  end if;
end $$;
