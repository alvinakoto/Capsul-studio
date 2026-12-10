-- 12. Date de compromis prévue (migration v2_compromis_prevu, vue Gantt des opérations) : la colonne, ses droits
-- (ceux de l'opération), sa ligne dans le fil (avant et après) et la vue operations_tableau.
-- Source : docs/v2/vue-gantt/README.md (section 5, question 1).
-- Jeu de test : operation_eloise (client_eloise, référente eloise, enzo en déco) ; quentin n'y intervient pas.
begin;
set local client_min_messages = warning;
select plan(12);

-- 1. La colonne ------------------------------------------------------------------------------------------------
select has_column('public', 'operations', 'date_compromis_prevue', 'operations.date_compromis_prevue existe');
select col_type_is('public', 'operations', 'date_compromis_prevue', 'date', 'C''est une date');
select col_is_null('public', 'operations', 'date_compromis_prevue', 'Elle est facultative');
select col_hasnt_default('public', 'operations', 'date_compromis_prevue', 'Sans valeur par défaut : aucune ligne réécrite');

-- 2. Droits : ceux de l'opération -----------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set date_compromis_prevue = '2027-01-10' where id = tests.id('operation_eloise')$$), '0',
  'Quentin, non intervenant, ne pose pas la date de compromis prévue');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set date_compromis_prevue = '2027-01-10' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse, référente, pose la date de compromis prévue');
select tests.revenir();

-- 3. Fil : une ligne « modification » avec l'avant et l'après ---------------------------------------------------
select is(tests.valeur($$select (select string_agg(k, ',' order by k) from jsonb_object_keys(donnees) as k) || ' ' || auteur_id::text
                         from public.activites where operation_id = tests.id('operation_eloise') and evenement = 'modification'
                         order by id desc limit 1$$),
  'date_compromis_prevue ' || tests.uid('eloise'),
  'Fil : une ligne « modification » pour la seule date, avec son auteur');
select is(tests.valeur($$select donnees->'date_compromis_prevue' from public.activites where operation_id = tests.id('operation_eloise')
                         and evenement = 'modification' order by id desc limit 1$$), '[null, "2027-01-10"]',
  'Fil : l''avant (vide) puis l''après');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set date_compromis_prevue = '2027-01-24', date_acte_prevue = '2027-04-20'
                           where id = tests.id('operation_eloise')$$), '1',
  'Eloïse décale le compromis prévu et l''acte prévu d''un seul geste (comme le Gantt)');
select tests.revenir();
select is(tests.valeur($$select (select string_agg(k, ',' order by k) from jsonb_object_keys(donnees) as k)
                         from public.activites where operation_id = tests.id('operation_eloise') and evenement = 'modification'
                         order by id desc limit 1$$),
  'date_acte_prevue,date_compromis_prevue', 'Fil : une seule ligne pour les deux dates');

-- 4. Vue des cartes ---------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.valeur($$select date_compromis_prevue::text from public.operations_tableau where id = tests.id('operation_eloise')$$),
  '2027-01-24', 'operations_tableau montre la date à tout compte actif (lecture commune)');
select tests.revenir();
select ok(not pg_catalog.has_table_privilege('anon', 'public.operations_tableau', 'select'),
  'anon ne lit toujours pas operations_tableau');

select * from finish();
rollback;
