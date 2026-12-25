-- 18. Tâches (migration v2_taches, sprint 4) : les 46 modèles et leurs droits ; création à chaque étape, sans doublon ;
-- responsables ; échéances calculées puis recalculées ; attribution qui suit les personnes ; abandon et réouverture ;
-- dossiers déjà ouverts (modeles_etape, preparer_taches_etape) ; droits sur les tâches ; tâche faite et annulée ;
-- notifications ; tâche créée depuis un commentaire ; tâches d'un client ; import (aucune tâche créée, les existantes
-- suivent leur dossier) ; fusion de clients.
-- Sources : spécification 2.4, 2.6, section 3 (tâches), section 6 (notifications), section 7 (droits), critères de
-- recette du sprint 4 (section 11) et plan validé (docs/v2/sprint-4/README.md).
-- Jeu de test : operation_eloise (client_eloise, étape compromis depuis le 2026-11-20, référente eloise, enzo en
-- déco), sans aucune tâche. Alvin est le seul compte de fonction gestion, Enzo le seul de fonction deco.
begin;
set local client_min_messages = warning;
select plan(140);

-- Résumé d'une liste de tâches : « numéro du modèle » (ordre) et ce qu'on veut lire, dans l'ordre
create temporary table ops (nom text primary key, id uuid) on commit drop;
grant select on ops to authenticated, service_role;
create or replace function pg_temp.op(p_nom text) returns uuid language sql as $$ select id from pg_temp.ops where nom = p_nom $$;
-- Échéance calculée hors week-end (v2_regles_echeances) : le lundi, ou le vendredi pour une tâche d'avant (avance)
create or replace function pg_temp.ouvre(d date, avance boolean default false) returns date language sql as $$
  select d + (case to_char(d, 'ID') when '6' then case when avance then -1 else 2 end when '7' then case when avance then -2 else 1 end else 0 end) $$;
-- … en jours à partir d'aujourd'hui
create or replace function pg_temp.dans(n int, avance boolean default false) returns text language sql as $$
  select (pg_temp.ouvre(private.aujourdhui() + n, avance) - private.aujourdhui())::text $$;
create or replace function pg_temp.numeros(p_op uuid, p_filtre text default 'true') returns text language plpgsql as $$
declare v text; begin
  execute format('select coalesce(string_agg(ordre::text, '','' order by ordre), '''') from public.taches where operation_id = $1 and (%s)', p_filtre) into v using p_op;
  return v; end $$;

-- 1. Modèles ----------------------------------------------------------------------------------------------------
select is(tests.valeur($$select string_agg(etape || ' ' || n, ', ' order by r) from (
                           select etape, count(*) as n, min(ordre) as r from public.modeles_taches group by etape) as x$$),
  'client 2, sous_offre 2, offre_validee 11, compromis 8, acte_authentique 4, travaux 7, decoration 7, terminee 5',
  'Les 46 modèles, par étape');
select is(tests.valeur($$select string_agg(role_cible || ' ' || n, ', ' order by role_cible) from (
                           select role_cible, count(*) as n from public.modeles_taches group by role_cible) as x$$),
  'charge 24, deco 11, gestion 4, travaux 7', 'Les 46 modèles, par responsable');
select is(tests.valeur($$select string_agg(ordre::text, ',' order by ordre) from public.modeles_taches where role_partenaire is not null$$),
  '18,19,42,45', 'Les quatre tâches qui proposent un partenaire');
select is(tests.valeur($$select string_agg(ordre::text, ',' order by ordre) from public.modeles_taches where natures = '{marchand}'$$),
  '34', '« Mettre le bien en vente » : achat-revente seulement');
select is(tests.compter($$select 1 from public.modeles_taches where char_length(aide) > 1000 or titre ~ '\s$'$$), '0', 'Aides et titres dans leurs limites');

select tests.se_connecter('enzo');
select is(tests.compter($$select 1 from public.modeles_taches$$), '46', 'L''équipe lit les modèles');
select matches(tests.executer($$insert into public.modeles_taches (code, etape, ordre, titre, role_cible) values ('x.y', 'compromis', 99, 'Modèle forgé', 'deco')$$),
  '^erreur 42501', 'Un non-admin n''ajoute pas de modèle');
select is(tests.executer($$update public.modeles_taches set echeance_jours = 1 where ordre = 20$$), '0', 'Un non-admin ne modifie pas un modèle');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.modeles_taches set echeance_jours = 15 where ordre = 20$$), '1', 'Un admin modifie un modèle');
select is(tests.executer($$update public.modeles_taches set echeance_jours = 14 where ordre = 20$$), '1', '… et le remet');
select is(tests.executer($$delete from public.modeles_taches where ordre = 20$$), '0', 'Personne ne supprime un modèle');
select tests.se_connecter('attente');
select is(tests.compter($$select 1 from public.modeles_taches$$), '0', 'Un compte inactif ne lit pas les modèles');

-- 2. Création d'une opération, puis avancée ----------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_quentin'), '1 rue des Tâches', tests.uid('quentin'), 'locatif')$$), '1',
  'Quentin crée une opération locative en Sous offre');
select tests.revenir();
insert into ops select 'a', id from public.operations where adresse = '1 rue des Tâches';
select is(pg_temp.numeros(pg_temp.op('a')), '3,4', 'Sous offre : ses deux tâches');
select is(tests.valeur($$select string_agg((echeance - private.aujourdhui())::text || ':' || (assigne_id = tests.uid('quentin'))::text || ':' || statut || ':' || echeance_auto::text, ',' order by ordre)
                           from public.taches where operation_id = pg_temp.op('a')$$), pg_temp.dans(2) || ':true:a_faire:true,' || pg_temp.dans(1) || ':true:a_faire:true',
  '… au référent, à J+2 et J+1 du jour de la création');
select is(tests.valeur($$select left(description, 80) from public.taches where operation_id = pg_temp.op('a') and ordre = 3$$),
  '1. Prêt : la condition de prêt reprend le plan écrit du courtier (montant, durée', '… avec l''aide des 5 points');
select is(tests.compter($$select 1 from public.notifications where operation_id = pg_temp.op('a') and type = 'taches_etape'$$), '0',
  'Aucune notification pour ses propres tâches');

select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set etape = 'offre_validee', date_offre_validee = private.aujourdhui() - 2 where id = pg_temp.op('a')$$), '1', 'Offre validée, avant-hier');
select tests.revenir();
select is(pg_temp.numeros(pg_temp.op('a'), 'etape = ''offre_validee'''), '5,6,7,8,9,10,11,12,13,14,15', 'Offre validée : ses 11 tâches');
select is(tests.valeur($$select (echeance - private.aujourdhui())::text from public.taches where operation_id = pg_temp.op('a') and ordre = 7$$), pg_temp.dans(1),
  'J+3 compte depuis la date de l''étape, pas depuis le clic');
select is(tests.valeur($$select string_agg(ordre::text || ':' || u.full_name, ', ' order by ordre) from public.taches t join public.users u on u.id = t.assigne_id
                           where operation_id = pg_temp.op('a') and ordre in (9, 10, 11)$$), '9:Quentin TEST, 10:Enzo TEST, 11:Quentin TEST',
  'Travaux : le référent à défaut d''intervenant travaux ; ameublement : la déco ajoutée d''office');
select is(tests.valeur($$select u.full_name || ' ' || (n.donnees->>'nb') || ' ' || n.email_mode || ' ' || (n.lien = '/operations/' || pg_temp.op('a') || '?onglet=a-faire')::text
                           from public.notifications n join public.users u on u.id = n.destinataire_id where n.operation_id = pg_temp.op('a') and n.type = 'taches_etape'$$),
  'Enzo TEST 1 rapide true', 'Une seule notification pour Enzo, avec le nombre et un mail rapide');

select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set etape = 'compromis', date_compromis = private.aujourdhui(), financement_mode = 'courtier_partenaire',
                             date_limite_pret = private.aujourdhui() + 45 where id = pg_temp.op('a')$$), '1', 'Compromis signé aujourd''hui, financé');
select tests.revenir();
select is(pg_temp.numeros(pg_temp.op('a'), 'etape = ''compromis'''), '16,17,18,19,20,21,22,23', 'Compromis financé : exactement 8 tâches');
select is(tests.valeur($$select string_agg(ordre::text, ',' order by ordre) from public.taches where operation_id = pg_temp.op('a') and etape = 'compromis' and assigne_id = tests.uid('enzo')$$),
  '20,21', '… dont deux pour la déco');
select is(tests.valeur($$select (donnees->>'nb') from public.notifications where operation_id = pg_temp.op('a') and type = 'taches_etape' order by id desc limit 1$$), '2',
  '… annoncées en une notification');
select is(tests.valeur($$select coalesce(echeance::text, 'vide') || ' ' || echeance_ref || ' ' || echeance_jours from public.taches where operation_id = pg_temp.op('a') and ordre = 23$$),
  'vide date_accord_pret 11', '« Collecter les 2 devis signés » attend l''accord de prêt');
-- private.generer_taches rejouée : rien de plus
select private.generer_taches(pg_temp.op('a'), 0, 3);
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a')$$), '21', 'Création rejouée : aucun doublon');

-- Étape sautée, puis retour en arrière
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set etape = 'travaux', date_debut_travaux = private.aujourdhui(), date_fin_travaux_prevue = private.aujourdhui() + 60 where id = pg_temp.op('a')$$), '1',
  'Compromis vers Travaux, sans passer par l''acte');
select tests.revenir();
select is(pg_temp.numeros(pg_temp.op('a'), 'etape in (''acte_authentique'', ''travaux'')'), '24,25,26,27,28,29,30,31,32,33',
  'Les tâches de l''acte et des travaux, sans « Mettre en vente » (locatif)');
select is(tests.valeur($$select string_agg(ordre::text, ',' order by ordre) from public.taches where operation_id = pg_temp.op('a') and assigne_id = tests.uid('alvin')$$),
  '25,28,29', 'La gestion : Alvin');
select is(tests.valeur($$select string_agg((echeance - private.aujourdhui())::text, ',' order by ordre) from public.taches where operation_id = pg_temp.op('a') and ordre in (24, 32, 33)$$),
  pg_temp.dans(2) || ',' || pg_temp.dans(58, true) || ',' || pg_temp.dans(60), 'Acte sauté sans date : depuis le jour du passage ; finitions 2 jours avant la fin prévue');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set etape = 'compromis' where id = pg_temp.op('a')$$), '1', 'Retour en Compromis');
select is(tests.executer($$update public.operations set etape = 'travaux' where id = pg_temp.op('a')$$), '1', '… puis de nouveau Travaux');
select tests.revenir();
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a')$$), '31', 'Reculer puis revenir ne crée rien et n''efface rien');

-- 3. Échéances recalculées ----------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set date_accord_pret = '2027-01-10' where id = pg_temp.op('a')$$), '1', 'Accord de prêt saisi');
select is(tests.valeur($$select echeance::text from public.taches where operation_id = pg_temp.op('a') and ordre = 23$$), '2027-01-21', 'Devis signés : accord + 11 jours');
select is(tests.executer($$update public.operations set date_accord_pret = '2027-01-15' where id = pg_temp.op('a')$$), '1', 'Accord déplacé');
select is(tests.valeur($$select echeance::text || ' ' || echeance_auto from public.taches where operation_id = pg_temp.op('a') and ordre = 23$$), '2027-01-26 true', '… l''échéance suit');
select is(tests.executer($$update public.taches set echeance = '2027-02-01' where operation_id = pg_temp.op('a') and ordre = 23$$), '1', 'Quentin change l''échéance à la main');
select is(tests.executer($$update public.operations set date_accord_pret = '2027-01-20' where id = pg_temp.op('a')$$), '1', 'Accord déplacé encore');
select is(tests.valeur($$select echeance::text || ' ' || echeance_auto from public.taches where operation_id = pg_temp.op('a') and ordre = 23$$), '2027-02-01 false', '… l''échéance changée à la main ne bouge plus');
select is(tests.executer($$update public.operations set date_acte = private.aujourdhui() - 5 where id = pg_temp.op('a')$$), '1', 'La date de l''acte est saisie après coup');
select is(tests.valeur($$select (echeance - private.aujourdhui())::text from public.taches where operation_id = pg_temp.op('a') and ordre = 24$$), pg_temp.dans(-3), '… ses tâches comptent alors depuis cette date');
select tests.revenir();

-- 4. Achat comptant, achat-revente, client interne ----------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature, etape, date_compromis, financement_mode)
                           values (tests.id('client_quentin'), '2 rue Comptant', tests.uid('quentin'), 'locatif', 'compromis', '2026-12-01', 'comptant')$$), '1', 'Opération créée en Compromis, comptant');
select tests.revenir();
insert into ops select 'comptant', id from public.operations where adresse = '2 rue Comptant';
select is(pg_temp.numeros(pg_temp.op('comptant')), '16,17,20,21,22,23', 'Achat comptant : 6 tâches, sans financement ni assurance');
select is(tests.valeur($$select echeance::text from public.taches where operation_id = pg_temp.op('comptant') and ordre = 23$$), '2026-12-14', 'Devis signés : compromis + 11 jours, un samedi, donc le lundi');

set local capsul.reprise = 'on';
insert into public.clients (id, nom, type_client, charge_id) values ('0f000000-0000-4000-8000-0000000000e1', 'Interne TEST', 'interne', tests.uid('lucas'));
set local capsul.reprise = '';
select tests.se_connecter('lucas');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values ('0f000000-0000-4000-8000-0000000000e1', '3 rue Marchand', tests.uid('lucas'), 'marchand')$$), '1',
  'Achat-revente du client interne');
select is(tests.executer($$update public.operations set etape = 'terminee', date_revente = private.aujourdhui() where adresse = '3 rue Marchand'$$), '1', '… mené jusqu''à la revente');
select tests.revenir();
insert into ops select 'marchand', id from public.operations where adresse = '3 rue Marchand';
select is(pg_temp.numeros(pg_temp.op('marchand')), '3,4,5,6,7,8,9,12,13,14,15,16,17,18,19,20,22,23,24,25,26,27,28,29,30,32,33,34,46',
  'Achat-revente : aucune tâche d''ameublement ni de décoration, « Mettre en vente » ; client interne : ni questionnaire ni avis');
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('marchand') and role_cible = 'deco' and assigne_id is not null$$), '0',
  'Pas de déco sur un achat-revente : ses tâches sont à attribuer');

-- 5. Les tâches suivent les personnes --------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.taches set statut = 'faite' where operation_id = pg_temp.op('a') and ordre = 16$$), '1', 'Quentin coche une tâche');
select is(tests.executer($$update public.operations set charge_id = tests.uid('eloise') where id = pg_temp.op('a')$$), '1', 'Quentin passe la main à Eloïse');
select tests.revenir();
select is(tests.valeur($$select count(*) filter (where assigne_id = tests.uid('quentin') and statut = 'a_faire') || ' ' || count(*) filter (where assigne_id = tests.uid('quentin')) || ' '
                                || bool_and(assigne_id = tests.uid('eloise')) filter (where role_cible in ('charge', 'travaux') and statut = 'a_faire')
                           from public.taches where operation_id = pg_temp.op('a')$$), '0 1 true',
  'Les tâches ouvertes de référent et de travaux passent à Eloïse ; la tâche faite reste à Quentin');
select is(tests.valeur($$select (n.donnees->>'nb')::int = (select count(*) from public.taches where operation_id = pg_temp.op('a') and assigne_id = tests.uid('eloise')) and n.type = 'taches_etape'
                           from public.notifications n where n.destinataire_id = tests.uid('eloise') and n.operation_id = pg_temp.op('a') and n.type like 'tache%'$$), 'true',
  'Eloïse reçoit une seule notification, avec leur nombre');
select tests.se_connecter('eloise');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (pg_temp.op('a'), tests.uid('lucas'), 'travaux')$$), '1', 'Lucas devient responsable travaux');
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a') and role_cible = 'travaux' and statut = 'a_faire' and assigne_id is distinct from tests.uid('lucas')$$), '0',
  '… et reçoit les tâches de travaux du référent');
select is(tests.executer($$delete from public.operation_membres where operation_id = pg_temp.op('a') and user_id = tests.uid('lucas')$$), '1', 'Lucas est retiré');
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a') and role_cible = 'travaux' and statut = 'a_faire' and assigne_id is distinct from tests.uid('eloise')$$), '0',
  '… elles reviennent au référent');
select is(tests.executer($$delete from public.operation_membres where operation_id = pg_temp.op('a') and user_id = tests.uid('enzo')$$), '1', 'Enzo est retiré');
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a') and role_cible = 'deco' and statut = 'a_faire' and assigne_id is not null$$), '0',
  '… ses tâches sont à attribuer');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (pg_temp.op('a'), tests.uid('enzo'), 'deco')$$), '1', 'Enzo revient');
select is(tests.compter($$select 1 from public.taches where operation_id = pg_temp.op('a') and role_cible = 'deco' and statut = 'a_faire' and assigne_id is distinct from tests.uid('enzo')$$), '0',
  '… et les retrouve');

-- 6. Abandon et réouverture --------------------------------------------------------------------------------------------
select is(tests.executer($$update public.taches set statut = 'sans_objet' where operation_id = pg_temp.op('a') and ordre = 31$$), '1', 'Eloïse passe une tâche sans objet');
select tests.revenir();
create temporary table avant on commit drop as select id, statut from public.taches where operation_id = pg_temp.op('a');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set statut = 'abandonnee', motif_abandon = 'financement_refuse' where id = pg_temp.op('a')$$), '1', 'Opération abandonnée');
select is(tests.valeur($$select count(*) filter (where statut = 'a_faire') || ' ' || bool_and(traitee_le is not null)::text from public.taches where operation_id = pg_temp.op('a')$$), '0 true',
  '… plus aucune tâche ouverte');
select is(tests.executer($$update public.operations set statut = 'en_cours' where id = pg_temp.op('a')$$), '1', 'Opération rouverte');
select tests.revenir();
select is(tests.compter($$select 1 from public.taches t join pg_temp.avant a on a.id = t.id where t.statut <> a.statut$$), '0',
  '… chaque tâche retrouve son état : ouvertes rouvertes, faite et sans objet gardées');

-- 7. Dossiers déjà ouverts : cochez ce qui est déjà fait -----------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.valeur($$select taches_a_preparer::text || ' ' || taches_ouvertes from public.operations_tableau where id = tests.id('operation_eloise')$$), 'true 0',
  'Une opération reprise n''a aucune tâche : elle est à préparer');
select is(tests.valeur($$select count(*) || ' ' || min(titre) || ' ' || count(*) filter (where echeance < private.aujourdhui()) from public.modeles_etape(tests.id('operation_eloise'))$$),
  '8 Collecter les 2 devis signés ' || (select count(*) from public.modeles_taches m where m.etape = 'compromis' and m.echeance_ref = 'date_etape' and pg_temp.ouvre(date '2026-11-20' + m.echeance_jours) < private.aujourdhui()),
  'La liste de l''étape en cours se lit avant d''être créée');
set local capsul.reprise = 'on';
insert into public.operations (client_id, adresse, charge_id, nature, etape) values (tests.id('client_quentin'), '5 rue Revente', tests.uid('quentin'), 'marchand', 'decoration');
set local capsul.reprise = '';
select is(tests.valeur($$select string_agg(taches_a_preparer::text, ',') from public.operations_tableau where adresse in ('5 rue Revente') or id = pg_temp.op('marchand')$$), 'false,false',
  'Rien à préparer pour une étape sans tâche type (décoration d''un achat-revente), ni pour une opération terminée');
select tests.se_connecter('quentin');
select is(tests.compter($$select * from public.modeles_etape(tests.id('operation_eloise'))$$), '8', 'Quentin, qui voit le dossier, lit la liste');
select matches(tests.valeur($$select public.preparer_taches_etape(tests.id('operation_eloise'), '{}')::text$$), '^erreur 42501', '… mais ne prépare pas le dossier d''Eloïse');
select tests.se_connecter('attente');
select matches(tests.compter($$select * from public.modeles_etape(tests.id('operation_eloise'))$$), '^erreur 42501', 'Un compte inactif ne lit pas la liste');
select tests.anonyme();
select matches(tests.valeur($$select public.preparer_taches_etape(tests.id('operation_eloise'), '{}')::text$$), '^erreur 42501', 'anon ne prépare rien');
select tests.se_connecter('eloise');
select is(tests.valeur($$select public.preparer_taches_etape(tests.id('operation_eloise'),
                           array['7ac4e000-0000-4000-8000-000000000016', '7ac4e000-0000-4000-8000-000000000017', '7ac4e000-0000-4000-8000-000000000018',
                                 '7ac4e000-0000-4000-8000-000000000001']::uuid[])::text$$), '5', 'Eloïse prépare : trois déjà faites, cinq à suivre (un modèle d''une autre étape est ignoré)');
select is(tests.valeur($$select string_agg(ordre::text, ',' order by ordre) filter (where statut = 'faite') || ' ' || bool_and(traitee_par = tests.uid('eloise')) filter (where statut = 'faite')
                           from public.taches where operation_id = tests.id('operation_eloise')$$), '16,17,18 true', 'Les trois sont faites, par Eloïse');
select is(tests.valeur($$select string_agg(ordre::text || ':' || coalesce((echeance - private.aujourdhui())::text, 'vide') || ':' || echeance_auto, ',' order by ordre) from public.taches
                           where operation_id = tests.id('operation_eloise') and statut = 'a_faire' and ordre in (19, 23)$$), '19:' || pg_temp.dans(7) || ':false,23:vide:true',
  'Une échéance déjà passée devient dans 7 jours ; celle qui attend une date l''attend toujours');
select is(tests.valeur($$select public.preparer_taches_etape(tests.id('operation_eloise'), '{}')::text$$), 'erreur P0001 taches_deja_preparees', 'Une seule fois par étape');
select is(tests.valeur($$select taches_a_preparer::text from public.operations_tableau where id = tests.id('operation_eloise')$$), 'false', 'Le dossier n''est plus à préparer');
select tests.revenir();
select is(tests.valeur($$select string_agg(u.full_name || ' ' || (n.donnees->>'nb'), ',' order by u.full_name) from public.notifications n join public.users u on u.id = n.destinataire_id
                           where n.operation_id = tests.id('operation_eloise') and n.type = 'taches_etape'$$), 'Enzo TEST 2', 'Enzo est prévenu de ses deux tâches');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set etape = 'acte_authentique', date_acte = private.aujourdhui() where id = tests.id('operation_eloise')$$), '1', 'Le dossier avance');
select is(pg_temp.numeros(tests.id('operation_eloise'), 'etape = ''acte_authentique'''), '24,25,26,27', '… et la suite se crée toute seule');
select is(tests.valeur($$select public.preparer_taches_etape(pg_temp.op('marchand'), '{}')::text$$), 'erreur 42501 acces_refuse', 'Eloïse ne prépare pas une opération de Lucas');
select tests.se_connecter('lucas');
select is(tests.valeur($$select public.preparer_taches_etape(pg_temp.op('marchand'), '{}')::text$$), 'erreur P0001 operation_fermee', 'Une opération terminée ne se prépare pas');
select is(tests.valeur($$select public.preparer_taches_etape('1b000000-0000-4000-8000-00000000dead', '{}')::text$$), 'erreur P0001 operation_introuvable', 'Une opération inconnue non plus');

-- Dossiers repris de Notion : l'import n'ajoute pas de déco, elle arrive avec ses premières tâches
select tests.revenir();
set local capsul.reprise = 'on';
insert into public.operations (id, client_id, adresse, charge_id, nature, etape, date_compromis, notion_id) values
  ('1b000000-0000-4000-8000-0000000000a1', tests.id('client_quentin'), '6 rue Notion', tests.uid('quentin'), 'locatif', 'compromis', '2026-12-01', 'essai-notion-1'),
  ('1b000000-0000-4000-8000-0000000000a2', tests.id('client_quentin'), '7 rue Notion', tests.uid('quentin'), 'locatif', 'offre_validee', null, 'essai-notion-2'),
  ('1b000000-0000-4000-8000-0000000000a3', tests.id('client_quentin'), '8 rue Notion', tests.uid('quentin'), 'locatif', 'compromis', '2026-12-01', 'essai-notion-3');
set local capsul.reprise = '';
select is(tests.compter($$select 1 from public.operation_membres where role = 'deco' and operation_id::text like '%0000000000a_'$$), '0', 'Trois dossiers repris, sans déco');
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.modeles_etape('1b000000-0000-4000-8000-0000000000a1') where role_cible = 'deco' and assigne_id = tests.uid('enzo')$$), '2',
  'La liste annonce déjà à qui iront les tâches de la déco');
select is(tests.valeur($$select public.preparer_taches_etape('1b000000-0000-4000-8000-0000000000a1', '{}')::text$$), '8', 'Dossier préparé, rien de fait');
select is(tests.compter($$select 1 from public.taches where operation_id = '1b000000-0000-4000-8000-0000000000a1' and role_cible = 'deco' and assigne_id = tests.uid('enzo')$$), '2', '… Enzo a rejoint, avec ses deux tâches');
select is(tests.compter($$select 1 from public.activites where operation_id = '1b000000-0000-4000-8000-0000000000a1' and evenement = 'membre_ajoute' and auteur_id = tests.uid('quentin')$$), '1', '… et le fil le dit');
select is(tests.executer($$update public.operations set etape = 'compromis', date_compromis = private.aujourdhui() where id = '1b000000-0000-4000-8000-0000000000a2'$$), '1', 'Un dossier repris avance sans avoir été préparé');
select is(tests.compter($$select 1 from public.taches where operation_id = '1b000000-0000-4000-8000-0000000000a2' and role_cible = 'deco' and assigne_id = tests.uid('enzo')$$), '2', '… la déco le rejoint aussi');
select is(tests.executer($$delete from public.operation_membres where operation_id = '1b000000-0000-4000-8000-0000000000a2' and user_id = tests.uid('enzo')$$), '1', 'Quentin retire la déco');
select is(tests.executer($$update public.operations set etape = 'travaux', date_debut_travaux = private.aujourdhui() where id = '1b000000-0000-4000-8000-0000000000a2'$$), '1', '… puis avance encore');
select is(tests.compter($$select 1 from public.taches where operation_id = '1b000000-0000-4000-8000-0000000000a2' and role_cible = 'deco' and statut = 'a_faire' and assigne_id is null$$), '4', '… elle n''est pas remise d''office : ses tâches sont à attribuer');
select is(tests.valeur($$select public.preparer_taches_etape('1b000000-0000-4000-8000-0000000000a3', array['7ac4e000-0000-4000-8000-000000000020', '7ac4e000-0000-4000-8000-000000000021']::uuid[])::text$$), '6', 'Tâches de la déco déjà faites');
select is(tests.compter($$select 1 from public.operation_membres where role = 'deco' and operation_id = '1b000000-0000-4000-8000-0000000000a3'$$), '0', '… la déco n''a pas à rejoindre');

-- 8. Droits sur les tâches ------------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.taches (client_id, operation_id, titre, assigne_id, echeance)
                           values (tests.id('client_quentin'), tests.id('operation_eloise'), 'Rappeler le syndic', tests.uid('eloise'), private.aujourdhui())$$), '1',
  'Quentin crée une tâche sur le dossier d''Eloïse');
select tests.revenir();
select is(tests.valeur($$select (client_id = tests.id('client_eloise'))::text || ' ' || (created_by = tests.uid('quentin'))::text || ' ' || echeance_auto::text from public.taches where titre = 'Rappeler le syndic'$$),
  'true true false', '… rattachée au client de l''opération, à son nom, avec une échéance à la main');
select is(tests.valeur($$select type || ' ' || email_mode || ' ' || (lien = '/operations/' || tests.id('operation_eloise') || '?tache=' || tache_id)::text || ' ' || (donnees->>'auteur' = tests.uid('quentin')::text)::text || ' ' || (donnees->>'titre')
                           from public.notifications where destinataire_id = tests.uid('eloise') and type = 'tache_attribuee'$$), 'tache_attribuee rapide true true Rappeler le syndic',
  'Eloïse est prévenue, avec le titre et un lien vers la tâche');
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.taches (client_id, titre, modele_id) values (tests.id('client_quentin'), 'Forgée', '7ac4e000-0000-4000-8000-000000000020')$$), '^erreur 42501', 'Le modèle d''une tâche ne se saisit pas');
select matches(tests.executer($$insert into public.taches (client_id, titre, statut) values (tests.id('client_quentin'), 'Forgée', 'faite')$$), '^erreur 42501', 'Une tâche ne naît pas faite');
select matches(tests.executer($$insert into public.taches (client_id, titre, assigne_id) values (tests.id('client_quentin'), 'Pour un ancien', tests.uid('ancien'))$$), '^erreur P0001 compte_inactif', 'Un compte inactif ne reçoit pas de tâche');
select matches(tests.executer($$update public.taches set client_id = tests.id('client_quentin') where titre = 'Rappeler le syndic'$$), '^erreur 42501', 'Une tâche ne change pas de client');
select is(tests.executer($$update public.taches set statut = 'faite' where operation_id = tests.id('operation_eloise') and ordre = 24$$), '0', 'Quentin ne coche pas une tâche d''Eloïse dont il n''est ni responsable ni auteur');
select is(tests.executer($$update public.taches set titre = 'Rappeler le syndic demain' where titre = 'Rappeler le syndic'$$), '1', 'Il modifie la sienne');
select is(tests.executer($$delete from public.taches where operation_id = tests.id('operation_eloise') and ordre = 24$$), '0', 'Une tâche issue d''un modèle ne se supprime pas');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from public.taches where operation_id = tests.id('operation_eloise') and ordre = 24$$), '0', '… même par le référent');
select is(tests.executer($$delete from public.taches where titre = 'Rappeler le syndic demain'$$), '0', 'Eloïse ne supprime pas la tâche libre de Quentin');
select is(tests.executer($$update public.taches set statut = 'faite' where titre = 'Rappeler le syndic demain'$$), '1', '… mais la coche, elle en est responsable');
select is(tests.valeur($$select (traitee_par = tests.uid('eloise'))::text || ' ' || (traitee_le = now())::text from public.taches where titre = 'Rappeler le syndic demain'$$), 'true true', 'Qui et quand : posés par la base');
select tests.revenir();
select is(tests.compter($$select 1 from public.notifications where type = 'tache_attribuee' and destinataire_id = tests.uid('eloise')$$), '0', 'Faite : sa notification non lue disparaît');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.taches set statut = 'a_faire' where titre = 'Rappeler le syndic demain'$$), '1', 'Annuler la rouvre');
select is(tests.executer($$update public.taches set assigne_id = tests.uid('enzo') where titre = 'Rappeler le syndic demain'$$), '1', 'Eloïse la confie à Enzo');
select tests.se_connecter('enzo');
select is(tests.compter($$select 1 from public.notifications where type = 'tache_attribuee'$$), '1', '… qui est prévenu');
select tests.se_connecter('attente');
select is(tests.compter($$select 1 from public.taches$$), '0', 'Un compte inactif ne lit aucune tâche');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.taches$$), '^erreur 42501', 'anon non plus');
select tests.se_connecter('alvin');
select is(tests.executer($$delete from public.taches where titre = 'Rappeler le syndic demain'$$), '1', 'Un admin supprime une tâche libre');

-- 9. « En faire une tâche » ------------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select tests.executer($$insert into public.activites (client_id, operation_id, type, contenu) values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', 'Clés à récupérer avant vendredi')$$);
select is(tests.executer($$insert into public.taches (client_id, operation_id, titre, assigne_id, activite_source_id)
                           select client_id, operation_id, 'Récupérer les clés', tests.uid('enzo'), id from public.activites where contenu = 'Clés à récupérer avant vendredi'$$), '1', 'Une tâche naît d''un commentaire');
select matches(tests.executer($$insert into public.taches (client_id, titre, activite_source_id)
                                select tests.id('client_quentin'), 'Autre client', id from public.activites where contenu = 'Clés à récupérer avant vendredi'$$), '^erreur 42501', 'Pas sur un autre client que celui du commentaire');
select is(tests.valeur($$select (donnees->>'titre') || ' ' || (donnees->>'assigne' = tests.uid('enzo')::text)::text || ' ' || (auteur_id = tests.uid('eloise'))::text from public.activites where evenement = 'tache_creee'$$),
  'Récupérer les clés true true', 'Le fil dit qui a créé la tâche, et pour qui');

-- 10. Tâches d'un client -------------------------------------------------------------------------------------------------------
select is(tests.valeur($$select (public.creer_client(jsonb_build_object('nom', 'Nouveau Client', 'charge_id', tests.uid('quentin'), 'date_signature_contrat', '2026-12-20', 'origine', 'site'),
                                                     '[{"prenom":"Nina"}]'::jsonb, '{}') is not null)::text$$), 'true', 'Eloïse crée un client pour Quentin');
select tests.revenir();
insert into ops select 'client', id from public.clients where nom = 'Nouveau Client';
select is(tests.valeur($$select string_agg(ordre::text || ':' || echeance || ':' || (assigne_id = tests.uid('quentin'))::text, ',' order by ordre) from public.taches where client_id = pg_temp.op('client')$$),
  '1:2026-12-28:true,2:2027-01-04:true', 'Ses deux tâches, à Quentin, comptées depuis la signature, ramenées au lundi');
select is(tests.valeur($$select string_agg((donnees->>'nb') || ' ' || (lien = '/clients/' || pg_temp.op('client'))::text, ',') from public.notifications where client_id = pg_temp.op('client') and type = 'taches_etape'$$), '2 true',
  'Quentin est prévenu une fois');
update public.clients set date_signature_contrat = '2026-12-22', statut = 'off' where id = pg_temp.op('client');
select is(tests.valeur($$select string_agg(statut, ',') from public.taches where client_id = pg_temp.op('client')$$), 'sans_objet,sans_objet', 'Client OFF : ses tâches types n''ont plus d''objet');
update public.clients set statut = 'libre' where id = pg_temp.op('client');
select is(tests.valeur($$select string_agg(statut || ' ' || echeance, ',' order by ordre) from public.taches where client_id = pg_temp.op('client')$$), 'a_faire 2026-12-28,a_faire 2027-01-04', '… de retour, elles se rouvrent');
update public.clients set date_signature_contrat = '2026-12-24', charge_id = tests.uid('eloise') where id = pg_temp.op('client');
select is(tests.valeur($$select string_agg(echeance || ' ' || (assigne_id = tests.uid('eloise'))::text, ',' order by ordre) from public.taches where client_id = pg_temp.op('client')$$),
  '2026-12-31 true,2027-01-07 true', 'Signature et chargé changés : échéances et responsable suivent');

-- 11. Reprise, fusion, temps réel ---------------------------------------------------------------------------------------------------
set local capsul.reprise = 'on';
insert into public.operations (client_id, adresse, charge_id, etape) values (tests.id('client_quentin'), '4 rue Reprise', tests.uid('quentin'), 'compromis');
update public.operations set etape = 'travaux' where adresse = '4 rue Reprise';
set local capsul.reprise = '';
select is(tests.valeur($$select count(*)::text from public.taches t join public.operations o on o.id = t.operation_id where o.adresse = '4 rue Reprise'$$), '0', 'Reprise : aucune tâche, ni à la création ni en avançant');
-- Un dossier qui a déjà ses tâches, mis à jour par un import : elles le suivent, sans rien écrire ni prévenir personne
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature, etape, date_compromis)
                           values (tests.id('client_quentin'), '5 rue Import', tests.uid('quentin'), 'locatif', 'compromis', '2026-12-01')$$), '1', 'Un dossier ouvert dans Studio, avec ses tâches');
select tests.revenir();
insert into ops select 'import', id from public.operations where adresse = '5 rue Import';
create temporary table avant_import on commit drop as
  select (select count(*) from public.notifications) as notifications, (select count(*) from public.activites) as evenements;
set local capsul.reprise = 'on';
update public.operations set date_compromis = '2026-12-05' where id = pg_temp.op('import');
delete from public.operation_membres where operation_id = pg_temp.op('import') and role = 'deco';
select is(tests.valeur($$select string_agg(t.ordre || ':' || t.echeance || ':' || coalesce(u.full_name, 'à attribuer'), ', ' order by t.ordre)
                           from public.taches t left join public.users u on u.id = t.assigne_id where t.operation_id = pg_temp.op('import') and t.ordre in (18, 20)$$),
  '18:2026-12-08:Quentin TEST, 20:2026-12-21:à attribuer', 'Import : date du compromis et déco changées dans Notion, échéances et responsable suivent');
update public.operations set statut = 'abandonnee', motif_abandon = 'archive_notion' where id = pg_temp.op('import');
select is(tests.valeur($$select string_agg(distinct statut || ' ' || (traitee_par is null and traitee_le is not null)::text, ',') from public.taches where operation_id = pg_temp.op('import')$$),
  'sans_objet true', '… dossier abandonné : ses tâches n''ont plus d''objet');
update public.operations set statut = 'en_cours', motif_abandon = null where id = pg_temp.op('import');
insert into public.operation_membres (operation_id, user_id, role) values (pg_temp.op('import'), tests.uid('enzo'), 'deco');
select is(tests.valeur($$select string_agg(distinct t.statut || ':' || t.role_cible || ':' || coalesce(u.full_name, 'à attribuer'), ', ' order by t.statut || ':' || t.role_cible || ':' || coalesce(u.full_name, 'à attribuer'))
                           from public.taches t left join public.users u on u.id = t.assigne_id where t.operation_id = pg_temp.op('import')$$),
  'a_faire:charge:Quentin TEST, a_faire:deco:Enzo TEST, a_faire:travaux:Quentin TEST', '… rouvert avec sa déco : tout reprend');
update public.clients set statut = 'off', charge_id = tests.uid('quentin') where id = pg_temp.op('client');
select is(tests.valeur($$select string_agg(statut || ':' || (assigne_id = tests.uid('quentin'))::text, ',') from public.taches where client_id = pg_temp.op('client')$$),
  'sans_objet:true,sans_objet:true', '… client passé OFF et confié à un autre : ses tâches suivent');
update public.clients set statut = 'libre' where id = pg_temp.op('client');
select is(tests.valeur($$select string_agg(statut, ',') from public.taches where client_id = pg_temp.op('client')$$), 'a_faire,a_faire', '… de retour, elles se rouvrent');
select is(tests.valeur($$select ((select count(*) from public.notifications) - notifications) || ' ' || ((select count(*) from public.activites) - evenements) from pg_temp.avant_import$$),
  '0 0', 'Un import ne prévient personne et n''écrit rien dans le fil');
set local capsul.reprise = '';
select tests.se_connecter('alvin');
select is(tests.valeur($$select public.creer_client('{"nom": "Doublon Client", "date_signature_contrat": "2026-12-21", "origine": "site"}'::jsonb, '[{"prenom":"Nina"}]'::jsonb, '{}') is not null$$), 'true', 'Alvin crée un doublon');
select is(tests.executer($$select public.fusionner_clients((select id from public.clients where nom = 'Doublon Client'), pg_temp.op('client'))$$), '1', '… puis le fusionne');
select is(tests.valeur($$select count(*) || ' ' || count(modele_id) from public.taches where client_id = pg_temp.op('client')$$), '4 2', 'Les tâches des deux se retrouvent, sans doublon de modèle');
select tests.revenir();
select is(tests.compter($$select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'taches'$$), '1', 'taches est suivie en temps réel');

select * from finish();
rollback;
