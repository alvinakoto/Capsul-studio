-- Aides des tests RLS : schéma tests, chargé par test/rls/lancer.sh en supabase_admin, après pgTAP et avant
-- donnees_test.sql. Il n'existe que dans la base de test locale, jamais en production.
--
-- Changer de compte. Chaque fichier de test tourne en psql sous le rôle postgres (sauf les fichiers *_api.sql,
-- joués dans une session authenticator comme celle de PostgREST), dans une transaction annulée à la fin. Pour
-- agir comme un compte, on change de rôle et de jeton dans cette transaction, comme le fait PostgREST
-- (set_config(..., true) : réglage local à la transaction, effacé par le rollback final).
--   select tests.se_connecter('quentin');  -- rôle authenticated, jeton de Quentin : sa RLS s'applique
--   select tests.se_connecter_uid('<uuid>'); -- même chose pour un compte désigné par son identifiant
--   select tests.anonyme();                -- rôle anon, sans compte
--   select tests.service();                -- rôle service_role, sans compte (traitements serveur, hors RLS)
--   select tests.revenir();                -- rôle postgres (il ignore la RLS), jeton vidé
--
-- Identifiants fixes. tests.uid('eloise') rend l'identifiant d'un compte de test, tests.id('client_eloise')
-- celui d'une ligne du jeu de données. Un nom inconnu lève une erreur : une faute de frappe ne passe pas.
--
-- Mesurer sans interrompre le fichier. tests.compter, tests.executer et tests.valeur exécutent une requête
-- avec les droits de l'appelant (la RLS du compte connecté s'applique) et rendent un texte. Si la requête
-- échoue, elles rendent « erreur <SQLSTATE> <message> ». Une table ou une fonction absente donne ainsi un test
-- en échec lisible (have: erreur 42P01 ...) au lieu d'arrêter tout le fichier, et un refus attendu se vérifie
-- par son code : matches(tests.executer(...), '^erreur 42501').
--   tests.compter($$select ...$$)  : nombre de lignes renvoyées par la requête
--   tests.executer($$update ...$$) : nombre de lignes touchées par l'ordre (0 = refus silencieux de la RLS)
--   tests.valeur($$select ...$$)   : première colonne de la première ligne, en texte (null sans ligne)
-- Le search_path de ces fonctions est vide : les requêtes passées nomment leurs objets en entier
-- (public.clients, storage.objects, auth.uid(), tests.id(...)).

create schema if not exists tests;

-- Comptes de test (voir donnees_test.sql) : 5 actifs, 3 inactifs
create or replace function tests.uid(p_nom text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v uuid;
begin
  v := case p_nom
    when 'alvin'   then '0a000000-0000-4000-8000-000000000001'  -- admin, actif, {gestion}
    when 'lucas'   then '0a000000-0000-4000-8000-000000000002'  -- admin, actif, {direction,charge}
    when 'quentin' then '0a000000-0000-4000-8000-000000000003'  -- chargé, actif, {charge}
    when 'eloise'  then '0a000000-0000-4000-8000-000000000004'  -- chargée, active, {charge}
    when 'enzo'    then '0a000000-0000-4000-8000-000000000005'  -- déco, actif, {deco}
    when 'ancien'  then '0a000000-0000-4000-8000-000000000006'  -- ancien collaborateur, inactif, a des données
    when 'attente' then '0a000000-0000-4000-8000-000000000007'  -- inscrit, pas encore activé
    when 'externe' then '0a000000-0000-4000-8000-000000000008'  -- adresse gmail créée avant le contrôle du domaine
  end;
  if v is null then
    raise exception 'tests.uid : compte de test inconnu « % »', p_nom;
  end if;
  return v;
end $$;

-- Lignes du jeu de données (voir donnees_test.sql)
create or replace function tests.id(p_nom text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v uuid;
begin
  v := case p_nom
    -- villes : epernay n'est utilisée par rien
    when 'reims'            then '0b000000-0000-4000-8000-000000000001'
    when 'troyes'           then '0b000000-0000-4000-8000-000000000002'
    when 'epernay'          then '0b000000-0000-4000-8000-000000000003'
    -- fiches (projects), sans client rattaché
    when 'fiche_quentin'    then '0c000000-0000-4000-8000-000000000001'
    when 'fiche_eloise'     then '0c000000-0000-4000-8000-000000000002'
    when 'fiche_alvin'      then '0c000000-0000-4000-8000-000000000003'
    when 'fiche_ancien'     then '0c000000-0000-4000-8000-000000000004'
    -- photos des fiches (project_images)
    when 'photo_quentin'    then '0d000000-0000-4000-8000-000000000001'
    when 'photo_eloise'     then '0d000000-0000-4000-8000-000000000002'
    when 'photo_ancien'     then '0d000000-0000-4000-8000-000000000003'
    -- partenaires
    when 'vanetys'          then '0e000000-0000-4000-8000-000000000001'
    when 'qlower'           then '0e000000-0000-4000-8000-000000000002'
    -- clients
    when 'client_eloise'    then '0f000000-0000-4000-8000-000000000001'  -- chargée Eloïse, opération avec Enzo en déco
    when 'client_sans'      then '0f000000-0000-4000-8000-000000000002'  -- sans chargé, repris de Notion
    when 'client_ancien'    then '0f000000-0000-4000-8000-000000000003'  -- chargé inactif
    when 'client_quentin'   then '0f000000-0000-4000-8000-000000000004'  -- chargé Quentin, apporté par VANETYS
    -- personnes (contacts)
    when 'contact_eloise'   then '1a000000-0000-4000-8000-000000000001'  -- principale
    when 'contact_eloise_2' then '1a000000-0000-4000-8000-000000000002'
    when 'contact_sans'     then '1a000000-0000-4000-8000-000000000003'
    when 'contact_ancien'   then '1a000000-0000-4000-8000-000000000004'
    when 'contact_quentin'  then '1a000000-0000-4000-8000-000000000005'
    -- opérations
    when 'operation_eloise' then '1b000000-0000-4000-8000-000000000001'
  end;
  if v is null then
    raise exception 'tests.id : ligne de test inconnue « % »', p_nom;
  end if;
  return v;
end $$;

-- Agir comme un compte connecté, désigné par son identifiant : rôle authenticated et jeton du compte
-- (utilisé aussi par essai_sur_existant.sh, dont les comptes ne sont pas ceux de tests.uid)
create or replace function tests.se_connecter_uid(p_uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.set_config('role', 'authenticated', true);
  perform pg_catalog.set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

-- Agir comme un compte de test, désigné par son nom
create or replace function tests.se_connecter(p_nom text) returns void
language plpgsql set search_path = '' as $$
begin
  perform tests.se_connecter_uid(tests.uid(p_nom));
end $$;

-- Agir sans compte : rôle anon
create or replace function tests.anonyme() returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.set_config('role', 'anon', true);
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- Agir comme un traitement serveur : rôle service_role (la RLS ne s'applique pas à lui), jeton sans compte
create or replace function tests.service() returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.set_config('role', 'service_role', true);
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;

-- Revenir au rôle postgres du fichier de test (il ignore la RLS) et vider le jeton
create or replace function tests.revenir() returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end $$;

-- Nombre de lignes renvoyées par une requête, ou l'erreur
create or replace function tests.compter(p_requete text) returns text
language plpgsql set search_path = '' as $$
declare v_n bigint;
begin
  execute 'select count(*) from (' || p_requete || ') as q' into v_n;
  return v_n::text;
exception when others then
  return 'erreur ' || sqlstate || ' ' || sqlerrm;
end $$;

-- Nombre de lignes touchées par un ordre (insert, update, delete), ou l'erreur
create or replace function tests.executer(p_ordre text) returns text
language plpgsql set search_path = '' as $$
declare v_n bigint;
begin
  execute p_ordre;
  get diagnostics v_n = row_count;
  return v_n::text;
exception when others then
  return 'erreur ' || sqlstate || ' ' || sqlerrm;
end $$;

-- Première colonne de la première ligne d'une requête, en texte, ou l'erreur
create or replace function tests.valeur(p_requete text) returns text
language plpgsql set search_path = '' as $$
declare v text;
begin
  execute p_requete into v;
  return v;
exception when others then
  return 'erreur ' || sqlstate || ' ' || sqlerrm;
end $$;

-- Droits : les fichiers de test appellent ces fonctions sous postgres, authenticated, anon et service_role
revoke all on all functions in schema tests from public;
grant usage on schema tests to postgres, anon, authenticated, service_role;
grant execute on all functions in schema tests to postgres, anon, authenticated, service_role;
