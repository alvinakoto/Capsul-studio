-- Valeurs importées de Notion, colonne par colonne (reprise Notion, spécification v2, section 10 ; décision d'Alvin
-- du 22 décembre 2026, après l'entretien avec Lucas : « la recette fait foi »).
--
-- Objet :
--   reprise.correspondances.valeurs (jsonb, facultative) : pour chaque ligne importée (client, personne,
--   opération), les valeurs que Notion donnait à ses colonnes au dernier import, normalisées comme pour l'empreinte
--   (montants à deux décimales, listes triées ; villes recherchées et intervenants comptent pour une colonne
--   chacun). L'empreinte est le sha256 de ces valeurs. C'est la base commune de la fusion à trois de l'import :
--   une colonne que Studio n'a pas touchée depuis (valeur de Studio = valeur importée) suit Notion, une colonne
--   corrigée dans Studio garde la correction. Vide : correspondance écrite avant cette migration ; l'import la
--   complète au passage suivant (scripts/reprise-notion/importer.ts, « valeurs de départ »).
--
-- Effet sur l'application en service : aucun. Le schéma reprise n'est pas exposé par l'API ; aucune table, policy ni
-- fonction de public ou de private n'est touchée. La colonne est facultative et sans valeur par défaut : aucune
-- ligne n'est réécrite.
--
-- Prérequis : v2_reprise. À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête, comme les
-- autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la migration. alter table verrouille un
-- instant reprise.correspondances (accès exclusif, sans réécriture de la table) ; aucune policy n'est créée. En cas
-- d'attente, la migration s'annule sans rien changer et se relance.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_reprise_valeurs.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Colonne ------------------------------------------------------------------------------------------------

alter table reprise.correspondances add column valeurs jsonb
  constraint correspondances_valeurs_objet check (valeurs is null or pg_catalog.jsonb_typeof(valeurs) = 'object');
comment on column reprise.correspondances.valeurs is
  'Valeurs des colonnes importées telles que Notion les donnait au dernier import (base de la fusion à trois ; '
  'l''empreinte en est le sha256). Vide : correspondance écrite avant la migration v2_reprise_valeurs.';

-- 2. Contrôle final : toujours rien pour l'API -------------------------------------------------------------------

do $$
declare
  v_droits text;
begin
  if not exists (select 1 from pg_catalog.pg_attribute a
                  where a.attrelid = 'reprise.correspondances'::pg_catalog.regclass and a.attname = 'valeurs'
                    and a.atttypid = 'jsonb'::pg_catalog.regtype and not a.attnotnull and not a.attisdropped) then
    raise exception 'v2_reprise_valeurs annulée : la colonne reprise.correspondances.valeurs n''a pas la forme attendue (jsonb facultatif). Rien n''a été changé.';
  end if;
  -- Droits de colonne (attacl) ou de table accordés à l'API depuis v2_reprise : la table doit rester fermée
  select pg_catalog.string_agg(x.droit, ', ' order by x.droit)
    into v_droits
    from (
      select pg_catalog.format('%s sur la colonne %s pour %s', p.privilege_type, a.attname,
                               case when p.grantee = 0 then 'PUBLIC' else p.grantee::pg_catalog.regrole::text end) as droit
        from pg_catalog.pg_attribute a
       cross join lateral pg_catalog.aclexplode(a.attacl) as p
       where a.attrelid = 'reprise.correspondances'::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped
         and (p.grantee = 0 or p.grantee::pg_catalog.regrole::text in ('anon', 'authenticated', 'service_role'))
      union all
      select pg_catalog.format('%s pour %s sur la table', r.role, pr.privilege)
        from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r(role)
       cross join pg_catalog.unnest(array['select', 'insert', 'update', 'delete']) as pr(privilege)
       where pg_catalog.has_table_privilege(r.role, 'reprise.correspondances', pr.privilege)
    ) as x;
  if v_droits is not null then
    raise exception 'v2_reprise_valeurs annulée : droits inattendus pour l''API sur reprise.correspondances (%). Rien n''a été changé.', v_droits;
  end if;
end $$;
