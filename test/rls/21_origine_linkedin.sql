-- 21. LinkedIn parmi les origines d'un client (migration v2_origine_linkedin, demande d'Alvin du 25 décembre 2026).
begin;
set local client_min_messages = warning;
select plan(4);

select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat) values ('linkedin', 'Client LinkedIn Essai', current_date)$$), '1',
  'Un client se crée avec l''origine LinkedIn');
select is(tests.executer($$update public.clients set origine = 'reseaux_sociaux' where nom = 'Client LinkedIn Essai'$$), '1', '… les autres réseaux restent possibles');
select is(tests.executer($$update public.clients set origine = 'linkedin' where nom = 'Client LinkedIn Essai'$$), '1', '… et on y revient');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat) values ('tiktok', 'Client Autre Essai', current_date)$$), '^erreur 23514',
  'Une origine inconnue de la base est toujours refusée');

select * from finish();
rollback;
