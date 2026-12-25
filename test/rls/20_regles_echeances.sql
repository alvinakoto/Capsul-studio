-- 20. Échéances hors week-end et rappel du compromis prévu (migration v2_regles_echeances, sprint 4). Dates fixes :
-- le 26 décembre 2026 est un samedi, le 27 un dimanche. Règles validées par Alvin le 24 décembre 2026.
begin;
set local client_min_messages = warning;
select plan(20);

create temporary table ops (nom text primary key, id uuid) on commit drop;
grant select on ops to authenticated;
create or replace function pg_temp.op(p_nom text) returns uuid language sql as $$ select id from pg_temp.ops where nom = p_nom $$;
create or replace function pg_temp.echeance(p_nom text, p_ordre int) returns text language sql as $$
  select coalesce(t.echeance::text, 'vide') || ' ' || t.echeance_auto from public.taches t where t.operation_id = pg_temp.op(p_nom) and t.ordre = p_ordre $$;
create or replace function pg_temp.rappels(p_op uuid) returns text language sql as $$
  select coalesce(string_agg((n.donnees->>'jalon') || ' ' || (n.donnees->>'seuil') || ' ' || split_part(u.full_name, ' ', 1) || ' ' || n.email_mode, ', ' order by u.full_name), 'aucun')
    from public.notifications n join public.users u on u.id = n.destinataire_id where n.operation_id = p_op and n.type = 'echeance' $$;

-- 1. La règle -----------------------------------------------------------------------------------------------------
select is((select string_agg(private.jour_ouvre(date '2026-12-24' + n, 3)::text, ',' order by n) from generate_series(0, 4) n),
  '2026-12-24,2026-12-25,2026-12-28,2026-12-28,2026-12-28', 'Samedi et dimanche passent au lundi, les autres jours ne bougent pas');
select is((select string_agg(private.jour_ouvre(date '2026-12-24' + n, -1)::text, ',' order by n) from generate_series(0, 4) n),
  '2026-12-24,2026-12-25,2026-12-25,2026-12-25,2026-12-28', 'Une tâche à faire avant une date revient au vendredi');
select is(private.jour_ouvre('2026-12-27', 0)::text || coalesce(private.jour_ouvre(null, 3)::text, ' vide'), '2026-12-28 vide', 'Le jour même : le lundi ; sans date : toujours sans date');

-- 2. À la création, puis au recalcul ----------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature, etape, date_compromis, financement_mode, date_limite_pret)
  values (tests.id('client_quentin'), '1 rue du Samedi', tests.uid('quentin'), 'locatif', 'compromis', '2026-12-01', 'courtier_partenaire', '2027-01-16')$$), '1', 'Une opération au compromis');
select tests.revenir();
insert into ops select 'a', id from public.operations where adresse = '1 rue du Samedi';
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a') and to_char(echeance, 'ID') in ('6', '7')$$), '0', 'Aucune tâche créée un week-end');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set date_accord_pret = '2026-12-15' where id = pg_temp.op('a')$$), '1', 'Accord de prêt le 15 décembre');
select is(pg_temp.echeance('a', 23), '2026-12-28 true', '… 11 jours après, un samedi : le lundi 28, et elle suit toujours le dossier');
select is(tests.valeur($$select date_limite_pret::text from public.operations where id = pg_temp.op('a')$$), '2027-01-16', 'Une date du dossier un samedi ne bouge pas');
select is(tests.executer($$update public.taches set echeance = '2027-01-02' where operation_id = pg_temp.op('a') and ordre = 23$$), '1', 'Quentin choisit un samedi');
select is(pg_temp.echeance('a', 23), '2027-01-02 false', '… son choix est gardé');
select is(tests.executer($$insert into public.taches (client_id, operation_id, titre, assigne_id, echeance)
  values (tests.id('client_quentin'), pg_temp.op('a'), 'Tâche libre', tests.uid('quentin'), '2027-01-03')$$), '1', 'Une tâche libre, un dimanche');
select is(tests.valeur($$select echeance::text from public.taches where titre = 'Tâche libre'$$), '2027-01-03', '… reste ce dimanche');
select is(tests.executer($$update public.operations set etape = 'travaux', date_debut_travaux = '2026-12-10', date_fin_travaux_prevue = '2027-01-11' where id = pg_temp.op('a')$$), '1', 'Travaux, fin prévue un lundi');
select is(pg_temp.echeance('a', 32), '2027-01-08 true', 'Finitions 2 jours avant, un samedi : le vendredi');
select tests.revenir();

-- 3. Dossier déjà ouvert : la liste montre la date enregistrée ------------------------------------------------------------
select tests.se_connecter('eloise');
create temporary table liste on commit drop as select modele_id, echeance from public.modeles_etape(tests.id('operation_eloise'));
select is(tests.valeur($$select public.preparer_taches_etape(tests.id('operation_eloise'), '{}')::text$$), '8', 'Eloïse prépare son dossier');
select tests.revenir();
select is((select count(*)::int from public.taches t join liste l using (modele_id)
            where t.operation_id = tests.id('operation_eloise') and (to_char(t.echeance, 'ID') in ('6', '7') or (t.echeance_auto and t.echeance is distinct from l.echeance))), 0,
  'Rien le week-end, et les dates annoncées sont celles enregistrées');

-- 4. Compromis prévu ------------------------------------------------------------------------------------------------------
select set_config('capsul.reprise', 'on', true);
with n as (insert into public.operations (client_id, adresse, charge_id, nature, etape, statut, date_compromis_prevue)
  select tests.id('client_eloise'), x.a, tests.uid('eloise'), 'locatif', x.e, x.s, private.aujourdhui() + x.j
    from (values ('Sept', 'offre_validee', 'en_cours', 7), ('Huit', 'offre_validee', 'en_cours', 8), ('Standby', 'offre_validee', 'standby', 3), ('Signé', 'compromis', 'en_cours', 3)) as x(a, e, s, j)
  returning id, adresse) insert into ops select adresse, id from n;
select set_config('capsul.reprise', '', true);
delete from public.notifications;
select private.rappeler(private.aujourdhui());
select is(pg_temp.rappels(pg_temp.op('Sept')), 'compromis 7 Eloïse resume', 'Compromis dans 7 jours : le référent seul, dans le mail du matin');
select is(pg_temp.rappels(pg_temp.op('Huit')) || pg_temp.rappels(pg_temp.op('Standby')) || pg_temp.rappels(pg_temp.op('Signé')), 'aucunaucunaucun', 'Rien à 8 jours, en standby, ni une fois au compromis');
select private.rappeler(private.aujourdhui());
select is(pg_temp.rappels(pg_temp.op('Sept')), 'compromis 7 Eloïse resume', 'Un second passage n''ajoute rien');
update public.operations set etape = 'compromis', date_compromis = private.aujourdhui() where id = pg_temp.op('Sept');
select private.rappeler(private.aujourdhui());
select is(pg_temp.rappels(pg_temp.op('Sept')), 'aucun', 'Compromis signé : le rappel non lu est retiré');

select * from finish();
rollback;
