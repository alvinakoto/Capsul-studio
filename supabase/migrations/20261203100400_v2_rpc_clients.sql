-- Fonctions appelées par l'écran « Nouveau client » (sprint 1, spécification docs/v2/phase-1.md, section 2.7).
--
-- Objet :
--   1. public.creer_client(p_client, p_contacts, p_villes) : crée en une transaction le client, ses personnes
--      et ses villes recherchées, puis pose le chargé en dernier. SECURITY INVOKER : chaque écriture passe
--      par la RLS de l'appelant. Un non-admin peut ainsi créer un client pour un collègue. Compte actif
--      vérifié en première ligne, comme clients_similaires : un compte inactif n'apprend rien ;
--   2. public.clients_similaires(p_nom, p_emails, p_telephones) : au plus 5 clients proches, pour signaler
--      un doublon pendant la saisie. SECURITY DEFINER, compte actif vérifié en première ligne. La branche du
--      nom passe par l'index trigramme clients_nom_trgm (opérateur %, seuil 0,3 par défaut, sous le 0,5 exigé).
--
-- Contrat de creer_client :
--   - p_client : objet JSON aux clés type_client, nom, statut, date_signature_contrat, budget,
--     exploitations_recherchees, ville_indifferente, villes_hors_catalogue, notes, origine,
--     apporteur_partenaire_id, parrain_client_id, origine_precision et charge_id. Une clé absente prend la
--     valeur par défaut de la colonne. Toute autre clé (stade, notion_id, import_notion, a_completer, id,
--     colonnes d'audit, faute de frappe) est refusée : erreur champ_non_autorise ;
--   - p_contacts : tableau JSON de personnes aux clés prenom, nom, email, telephone, est_principal,
--     hubspot_id ; l'adresse est enregistrée en minuscules et sans espaces autour, un texte vide devient null ;
--   - p_villes : identifiants de villes du catalogue ;
--   - erreurs : acces_refuse (42501, appelant inactif, avant toute autre vérification), compte_inactif (chargé
--     choisi inactif), champ_non_autorise, client_invalide, personnes_invalides, nom_obligatoire,
--     ecriture_refusee ; et celles des contraintes (personne principale en double, adresse ou téléphone
--     invalide, villes inconnues).
--
-- Prérequis : les migrations socle, squelette et droits des clients.
-- À appliquer dans une seule transaction (apply_migration le fait), avec les bornes des migrations précédentes
-- en tête : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la migration (transaction_timeout).
--
-- Effet sur l'application en service : aucun (fonctions encore inutilisées par le code).
--
-- Annulation (par apply_migration sous le nom annulation_rpc_clients) :
--   drop function public.creer_client(jsonb, jsonb, uuid[]), public.clients_similaires(text, text[], text[]).

-- Au-delà de 5 s d'attente d'un verrou, ou de 6 s pour toute la migration, elle s'annule sans rien changer.
set local lock_timeout = '5s';
set local transaction_timeout = '6s';

create or replace function public.creer_client(p_client jsonb, p_contacts jsonb, p_villes uuid[])
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  -- Liste explicite des colonnes lues dans p_client, jamais notion_id, import_notion, stade ni a_completer.
  v_colonnes constant text[] := array['type_client', 'nom', 'statut', 'date_signature_contrat', 'budget',
    'exploitations_recherchees', 'ville_indifferente', 'villes_hors_catalogue', 'notes', 'origine',
    'apporteur_partenaire_id', 'parrain_client_id', 'origine_precision'];
  v_cles_personne constant text[] := array['prenom', 'nom', 'email', 'telephone', 'est_principal', 'hubspot_id'];
  v_inconnues text;
  v_liste text;
  v_charge uuid;
  v_id uuid;
  v_lignes integer;
begin
  -- Un compte inactif n'apprend rien, pas même si le chargé choisi est actif.
  if not private.est_membre_actif() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  if p_client is null or pg_catalog.jsonb_typeof(p_client) <> 'object' then
    raise exception 'client_invalide' using detail = 'p_client doit être un objet JSON.';
  end if;
  select string_agg(k, ', ' order by k) into v_inconnues
    from pg_catalog.jsonb_object_keys(p_client) as k
   where k <> all (v_colonnes || array['charge_id']);
  if v_inconnues is not null then
    raise exception 'champ_non_autorise' using detail = v_inconnues;
  end if;
  if not (p_client ? 'nom') then
    raise exception 'nom_obligatoire';
  end if;

  if p_contacts is not null and pg_catalog.jsonb_typeof(p_contacts) <> 'array' then
    raise exception 'personnes_invalides' using detail = 'p_contacts doit être un tableau JSON.';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(p_contacts, '[]'::jsonb)) as e(x)
              where pg_catalog.jsonb_typeof(e.x) <> 'object') then
    raise exception 'personnes_invalides' using detail = 'chaque personne doit être un objet JSON.';
  end if;
  select string_agg(distinct k, ', ') into v_inconnues
    from pg_catalog.jsonb_array_elements(coalesce(p_contacts, '[]'::jsonb)) as e(x)
   cross join lateral pg_catalog.jsonb_object_keys(e.x) as k
   where k <> all (v_cles_personne);
  if v_inconnues is not null then
    raise exception 'champ_non_autorise' using detail = v_inconnues;
  end if;

  -- 1. Le chargé choisi doit être un compte actif.
  v_charge := nullif(p_client->>'charge_id', '')::uuid;
  if v_charge is not null and not private.compte_actif(v_charge) then
    raise exception 'compte_inactif';
  end if;

  -- 2. Le client, sans chargé : seules les clés présentes sont insérées, les autres colonnes prennent leur
  --    valeur par défaut (aucun défaut recopié ici).
  select string_agg(format('%I', c), ', ' order by o) into v_liste
    from unnest(v_colonnes) with ordinality as t(c, o)
   where p_client ? c;
  execute format('insert into public.clients (%1$s) select %1$s from pg_catalog.jsonb_populate_record(null::public.clients, $1) returning id',
                 v_liste)
     into v_id
    using p_client;

  -- 3. Ses personnes et ses villes : la RLS les autorise tant que le client n'a pas de chargé.
  insert into public.contacts (client_id, prenom, nom, email, telephone, est_principal, hubspot_id)
  select v_id,
         nullif(btrim(x.prenom), ''),
         nullif(btrim(x.nom), ''),
         nullif(lower(btrim(x.email)), ''),
         nullif(btrim(x.telephone), ''),
         coalesce(x.est_principal, false),
         nullif(btrim(x.hubspot_id), '')
    from pg_catalog.jsonb_to_recordset(coalesce(p_contacts, '[]'::jsonb))
         as x(prenom text, nom text, email text, telephone text, est_principal boolean, hubspot_id text);

  insert into public.client_villes (client_id, ville_id)
  select distinct v_id, v.ville_id
    from unnest(coalesce(p_villes, '{}'::uuid[])) as v(ville_id)
   where v.ville_id is not null;

  -- 4. Le chargé en dernier (b_clients_avant revérifie qu'il est actif). Aucune écriture refusée en silence.
  if v_charge is not null then
    update public.clients set charge_id = v_charge where id = v_id;
    get diagnostics v_lignes = row_count;
    if v_lignes <> 1 then
      raise exception 'ecriture_refusee';
    end if;
  end if;

  return v_id;
end
$$;
comment on function public.creer_client(jsonb, jsonb, uuid[]) is
  'Crée un client, ses personnes et ses villes recherchées, puis pose le chargé. Droits de l''appelant.';

create or replace function public.clients_similaires(p_nom text, p_emails text[], p_telephones text[])
returns table (id uuid, nom text, charge_nom text, motif text, score real)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_nom text := private.normaliser(btrim(p_nom));
begin
  if not private.est_membre_actif() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;

  return query
  with emails as (
    select distinct lower(btrim(e.v)) as adresse
      from unnest(coalesce(p_emails, '{}'::text[])) as e(v)
     where nullif(btrim(e.v), '') is not null
  ), telephones as (
    select distinct btrim(t.v) as numero
      from unnest(coalesce(p_telephones, '{}'::text[])) as t(v)
     where nullif(btrim(t.v), '') is not null
  ), candidats as (
    -- Score 1 : un mail ou un téléphone identique à celui d'une personne du client.
    select k.client_id, 'email'::text as motif, 1::real as score, 1 as rang
      from public.contacts k
     where k.email in (select em.adresse from emails em)
    union all
    select k.client_id, 'telephone'::text, 1::real, 2
      from public.contacts k
     where k.telephone in (select te.numero from telephones te)
    union all
    -- Sinon, similarité trigramme du nom sans accents ni casse, au-dessus de 0,5 (l'ordre des mots ne
    -- compte pas : « Hugo et Katelyne » et « Katelyne et Hugo » ont les mêmes trigrammes). L'opérateur %
    -- (similarité au-dessus de pg_trgm.similarity_threshold, 0,3 par défaut) fait passer la recherche par
    -- l'index clients_nom_trgm ; le filtre exact à 0,5 qui suit garde le même résultat.
    select c.id, 'nom'::text, extensions.similarity(private.normaliser(c.nom), v_nom), 3
      from public.clients c
     where char_length(v_nom) >= 2
       and private.normaliser(c.nom) operator(extensions.%) v_nom
       and extensions.similarity(private.normaliser(c.nom), v_nom) > 0.5
  ), meilleurs as (
    select distinct on (ca.client_id) ca.client_id, ca.motif, ca.score
      from candidats ca
     order by ca.client_id, ca.score desc, ca.rang
  )
  select cl.id, cl.nom, u.full_name, m.motif, m.score
    from meilleurs m
    join public.clients cl on cl.id = m.client_id
    left join public.users u on u.id = cl.charge_id
   order by m.score desc, cl.nom
   limit 5;
end
$$;
comment on function public.clients_similaires(text, text[], text[]) is
  'Au plus 5 clients proches (mail, téléphone ou nom), avec le nom de leur chargé. Membres actifs seulement.';

-- Droits : appelables par les comptes connectés seulement (une nouvelle fonction de public est exécutable
-- par public, et en production par anon, authenticated et service_role par défaut). service_role est nommé
-- explicitement : sur une image plus récente (branche de recette, 17.12), il ne reçoit plus ce droit par
-- défaut ; ainsi le résultat est le même partout.
revoke execute on function public.creer_client(jsonb, jsonb, uuid[]), public.clients_similaires(text, text[], text[])
  from public, anon;
grant execute on function public.creer_client(jsonb, jsonb, uuid[]), public.clients_similaires(text, text[], text[])
  to authenticated, service_role;

-- Contrôle final.
do $$
begin
  if pg_catalog.has_function_privilege('anon', 'public.creer_client(jsonb, jsonb, uuid[])', 'execute')
     or pg_catalog.has_function_privilege('public', 'public.creer_client(jsonb, jsonb, uuid[])', 'execute')
     or pg_catalog.has_function_privilege('anon', 'public.clients_similaires(text, text[], text[])', 'execute')
     or pg_catalog.has_function_privilege('public', 'public.clients_similaires(text, text[], text[])', 'execute') then
    raise exception 'RPC annulées : creer_client ou clients_similaires reste exécutable par public ou anon';
  end if;
end $$;
