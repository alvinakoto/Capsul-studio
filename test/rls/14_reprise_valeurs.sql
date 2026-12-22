-- 14. Valeurs importées de Notion (migration v2_reprise_valeurs, « la recette fait foi », 22 décembre 2026), joué
-- sous postgres : forme de la colonne reprise.correspondances.valeurs, et toujours aucun droit pour l'API.
begin;
set local client_min_messages = warning;
select plan(10);

-- 1. Forme
select has_column('reprise', 'correspondances', 'valeurs', 'reprise.correspondances a la colonne valeurs');
select col_type_is('reprise', 'correspondances', 'valeurs', 'jsonb', 'valeurs est en jsonb');
select col_is_null('reprise', 'correspondances', 'valeurs', 'valeurs est facultative (vide : correspondance d''avant la migration)');
select col_hasnt_default('reprise', 'correspondances', 'valeurs', 'valeurs n''a pas de valeur par défaut');

-- 2. Contrainte
insert into reprise.notion_brut (base, page_id, titre, proprietes, cree_le, modifie_le, empreinte)
values ('clients_recherche', '55555555-5555-4555-8555-555555555555', 'Client de l''essai', '{}',
        '2025-03-01T10:00:00Z', '2026-12-01T10:00:00Z', repeat('a', 64));
select lives_ok($$
  insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte)
  values ('clients_recherche', '55555555-5555-4555-8555-555555555555', 0, 'clients',
          '66666666-6666-4666-8666-666666666666', repeat('d', 64))
$$, 'Une correspondance sans valeurs s''enregistre toujours (écrite comme avant la migration)');
select lives_ok($$
  update reprise.correspondances set valeurs = '{"nom": "Client de l''essai", "budget": "150000.00", "villes": []}'
   where page_id = '55555555-5555-4555-8555-555555555555'
$$, 'Des valeurs en objet JSON s''enregistrent');
select throws_ok($$
  update reprise.correspondances set valeurs = '["nom"]' where page_id = '55555555-5555-4555-8555-555555555555'
$$, '23514', null, 'Des valeurs qui ne sont pas un objet JSON sont refusées');
select throws_ok($$
  update reprise.correspondances set valeurs = '"texte"' where page_id = '55555555-5555-4555-8555-555555555555'
$$, '23514', null, 'Une valeur seule (texte) est refusée');

-- 3. Droits : rien pour l'API, ni sur la table ni sur la colonne
select is_empty($$
  select a.attname || ' : ' || p.privilege_type
    from pg_catalog.pg_attribute a
   cross join lateral pg_catalog.aclexplode(a.attacl) as p
   where a.attrelid = 'reprise.correspondances'::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped
     and (p.grantee = 0 or p.grantee::pg_catalog.regrole::text in ('anon', 'authenticated', 'service_role'))
$$, 'Aucun droit de colonne accordé à l''API sur reprise.correspondances (PUBLIC compris)');
select is_empty($$
  select r.role
    from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r(role)
   where pg_catalog.has_column_privilege(r.role, 'reprise.correspondances', 'valeurs', 'select, insert, update')
$$, 'Aucun rôle de l''API ne lit ni n''écrit les valeurs importées');

select * from finish();
rollback;
