-- Socle de la v2 (sprint 1, spécification docs/v2/phase-1.md, section 2.1, et section 7 point 6).
--
-- Objet :
--   1. extensions pg_trgm et unaccent (schéma extensions) ;
--   2. users.actif et users.fonctions, activation de tous les comptes existants, contrôlée ;
--   3. fonctions du socle dans private (compte actif, admin, date de Paris, reprise, normalisation, horodatage) ;
--   4. contrôle du domaine par la base, à l'inscription (handle_new_user) et à chaque changement d'adresse de
--      connexion (trigger on_auth_user_email_change sur auth.users) ; un nouveau compte est inactif ;
--   5. durcissement de l'existant : toutes les policies de projects, project_images, villes, users et des
--      buckets project-images et villes réécrites avec une clause « to » explicite et un compte actif exigé ;
--      identifiant d'une fiche figé depuis l'API (b_projects_avant) et dernier propriétaire de chaque fiche
--      supprimée gardé dans private.fiches_supprimees (c_fiche_supprimee), pour le nettoyage de son dossier ;
--   6. annuaire : tout membre actif lit tous les comptes, chacun lit sa propre ligne même inactif.
--
-- Prérequis :
--   - le rôle admin de Lucas posé depuis le dashboard : la migration s'annule s'il n'y a pas exactement
--     2 comptes admin ;
--   - aucun compte hors du domaine capsul-france.com (dans public.users comme dans auth.users) : sinon la
--     migration s'annule en les listant ;
--   - la migration de base 20261203100000_schema_initial.sql.
--   À appliquer dans une seule transaction (apply_migration le fait) : tout passe ou rien ne change.
--   La migration verrouille public.users dès la section 2, et chaque create ou drop policy de postgres verrouille
--   aussi, jusqu'à la fin de la transaction, les tables d'auth, de storage et de realtime (supautils 3.4.0,
--   corrigé en 3.4.4) : pages, connexions et photos attendent derrière elle. D'où deux bornes en tête :
--   lock_timeout de 5 s pour chaque attente d'un verrou (55P03 au-delà) et transaction_timeout de 6 s pour toute
--   la migration (connexion coupée au-delà, « terminating connection due to transaction timeout »), sous les 8 s
--   au bout desquelles une requête d'un compte connecté échoue (statement_timeout d'authenticated et
--   d'authenticator). Si une autre session tient l'une de ces tables, la migration s'annule sans rien changer :
--   il suffit de la relancer. En cas d'interblocage (40P01), PostgreSQL annule l'une des deux transactions, soit
--   la migration (à relancer), soit la requête de l'autre session : une page, un enregistrement, une connexion
--   ou un envoi de photo échoue alors une fois, et passe quand on recommence. La requête annulée n'enregistre
--   rien. Un envoi de photo tient en deux requêtes (uploadPhoto) : le service Storage dépose le fichier, puis
--   l'application ajoute la ligne project_images. Quand c'est l'ajout de la ligne qui est annulé, le fichier
--   déjà déposé reste dans le dossier de la fiche sans ligne project_images, invisible dans l'application :
--   avec uploadPhoto tel qu'il est le 3 décembre 2026, qui ne le retire pas, jusqu'à la suppression de la fiche
--   (deleteProject vide le dossier) ; une fois uploadPhoto corrigé comme le prévoit le dossier de livraison
--   (docs/v2/sprint-1/README.md, section 7, correction à livrer avant cette migration), seulement si ce retrait
--   échoue aussi. Le nouvel essai passe, sous un autre nom de fichier. Par exemple, une page qui lit des fiches
--   verrouille projects, puis attend public.users, que l'ancienne policy projects_owner lit par
--   private.is_admin() pour les fiches d'un collègue ; la migration, qui tient public.users depuis la section 2,
--   demande ensuite projects (section 6). Une requête anonyme qui attend plus de 3 s (PDF diagnostic, qui lit
--   villes) échoue : appliquer en heure creuse.
--
-- Effet sur l'application en service :
--   - comptes existants : tous activés, aucun changement visible (fiches, photos, villes, PDF) ;
--   - nouveau compte : inactif, il ne lit rien d'autre que sa propre ligne de users tant qu'un admin ne l'a
--     pas activé (écran « Compte en attente d'activation » à livrer avant toute nouvelle inscription) ;
--   - le code qui lit users.actif (écran d'attente, estAdministrateur, libellé « Admin ») se livre après ce
--     socle, jamais avant : seule la colonne compte, il n'attend pas les trois migrations suivantes. Sans elle,
--     la lecture de users échoue (42703) pour tout le monde, sauf si ce code tolère son absence. Il ne traite un
--     compte comme inactif que si actif vaut false ;
--   - inscription hors domaine, même par appel direct à l'API : refusée par la base, signUp renvoie
--     « Database error saving new user » (traduction à ajouter dans translateAuthError) ;
--   - changement d'adresse de connexion (updateUser, dashboard) : refusé hors domaine dès la demande, erreur
--     de base de données renvoyée par le service Auth ; dans le domaine, la nouvelle adresse est recopiée dans
--     users.email. Le trigger on_auth_user_email_change n'a pas de liste de colonnes, pour ne pas bloquer une
--     migration du service Auth qui changerait le type de email ou d'email_change : il s'exécute à chaque mise à
--     jour de auth.users (connexions comprises) et ne fait rien quand l'adresse ne change pas. Sa fonction lit
--     email et email_change par leur nom : si le service Auth renommait ou supprimait l'une de ces colonnes,
--     toute mise à jour de auth.users échouerait ; supprimer alors le trigger (étape 2 de l'annulation) avant de
--     l'adapter ;
--   - comptes : un compte qui a supprimé une fiche ne se supprime plus (« Delete user » du dashboard ou API
--     d'administration d'Auth : « Database error deleting user ») : private.fiches_supprimees garde son
--     identifiant, avec une clé en RESTRICT comme toutes les clés vers users. La suppression douce de l'API
--     d'administration d'Auth (adresse remplacée par un condensat) est refusée pour tout compte
--     (domaine_non_autorise). Un compte qui quitte l'équipe se désactive (users.actif = false) et se bannit
--     (auth.users.banned_until), il ne se supprime pas ;
--   - photos : seul le propriétaire de la fiche (ou un admin) dépose, remplace ou supprime un fichier de son
--     dossier ; après la suppression d'une fiche, son dernier propriétaire peut encore effacer tous les fichiers
--     restés dans le dossier, même ceux d'un admin ou d'un ancien propriétaire, et l'auteur d'un fichier le
--     sien (deleteProject supprime la ligne avant les fichiers). Aucun dossier orphelin en production le
--     3 décembre : rien à reprendre ;
--   - fiches : l'identifiant ne se modifie plus depuis l'API (identifiant_fige) et une fiche ne se crée pas
--     sous l'identifiant d'un dossier qui contient encore des photos (dossier_occupe), sauf par l'appelant qui
--     contrôle déjà la fiche de cet identifiant (son propriétaire, ou un admin) : insert ... on conflict, que la
--     clé primaire et la RLS de la modification tranchent. Un compte inactif reçoit toujours le refus de la
--     RLS (42501), jamais dossier_occupe. L'application laisse toujours la base choisir l'identifiant : aucun
--     changement visible ;
--   - villes : inchangé pour les comptes actifs ; la lecture anonyme des 5 colonnes (PDF diagnostic) reste ;
--   - annuaire : nom, adresse, téléphone, rôle et fonctions de toute l'équipe lisibles par tout membre actif.
--
-- Étape à faire après l'application (SQL Editor du dashboard, par identifiant de compte) :
--   update public.users set fonctions = '{gestion}'          where id = '<uuid du compte admin d Alvin>';
--   update public.users set fonctions = '{direction,charge}' where id = '<uuid de Lucas>';
--   update public.users set fonctions = '{charge}'           where id in ('<Quentin>', '<Eloïse>', '<Florian>', '<Jules>');
--   Enzo, après son inscription et la mise en ligne de l'écran d'attente. L'activation ne passe que si son
--   adresse de connexion est celle de users, dans le domaine et confirmée (1 ligne attendue, 0 sinon) :
--   update public.users u set actif = true, fonctions = '{deco}'
--     from auth.users a
--    where u.id = '<uuid d Enzo>' and a.id = u.id and a.email = u.email
--      and private.adresse_autorisee(a.email) and a.confirmed_at is not null;
--   Second compte d'Alvin (rôle charge) : activé comme les autres ; le désactiver s'il ne sert pas
--   (update public.users set actif = false where id = '<uuid>').
--   Après une annulation de ce socle puis une nouvelle application : un compte banni avant l'annulation le
--   reste tant qu'on ne lève pas son bannissement (supabase/retour_arriere/README.md, section 9). Le lever au
--   plus tard en l'activant (API d'administration d'Auth, ban_duration 'none'), sinon Auth refuse sa connexion.
--
-- Annulation (dans une transaction, après avoir annulé les migrations suivantes) :
--   0. avant d'annuler, bannir (auth.users.banned_until, par l'API d'administration d'Auth) tous les comptes
--      restés inactifs, inscrits ou désactivés depuis ce socle : l'annulation rend à tout compte connecté les
--      droits d'avant la v2 (ses fiches, toutes les villes, tout le bucket project-images). Ne pas les supprimer
--      (on désactive, on ne supprime pas) : seule exception, sur décision explicite d'Alvin, un compte sans fiche,
--      qui n'en a jamais supprimé (clés RESTRICT de projects et de private.fiches_supprimees) et que ne cite
--      aucun export des tables du suivi (supabase/retour_arriere/README.md, section 6). Les bannissements
--      survivent à une nouvelle application du socle : on lève ensuite celui des comptes qui doivent se
--      reconnecter (même README, section 9).
--      Jouer chaque annulation par apply_migration, sous un nom explicite (annulation_rpc_clients,
--      annulation_droits_clients, annulation_squelette, annulation_socle) et copiée dans supabase/migrations/,
--      pour que l'historique des migrations, et donc les branches, suivent la production ;
--   1. supprimer les policies créées ici (projects_owner, project_images_lire, project_images_ajouter,
--      project_images_modifier, project_images_supprimer, users_select, villes_lire_equipe,
--      villes_lire_anon, villes_ajouter, villes_modifier, villes_supprimer,
--      project_images_fichiers_lire, _ajouter, _modifier, _supprimer, villes_fichiers_lire, _ajouter,
--      _modifier, _supprimer) et recréer celles de la migration de base (section « Policies ») ;
--   2. drop trigger on_auth_user_email_change on auth.users ; drop trigger b_projects_avant on public.projects ;
--      drop trigger c_fiche_supprimee on public.projects ;
--   3. recréer private.is_admin() et public.handle_new_user() avec le texte de la migration de base ;
--   4. drop function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
--      private.en_reprise(), private.normaliser(text), private.horodater(), private.fiche_existe(text),
--      private.adresse_autorisee(text), private.adresse_auth_modifiee(), private.dernier_proprietaire(text),
--      private.noter_fiche_supprimee(), private.projects_avant() ; drop table private.fiches_supprimees ;
--   5. alter table public.users drop column actif, drop column fonctions ;
--   6. drop extension unaccent, pg_trgm, si rien d'autre ne s'en sert.
--   Les droits d'exécution retirés à public sur private.villes_avant_ecriture() et
--   private.villes_propager_nom() (fonctions de trigger) peuvent rester retirés.

-- Au-delà de 5 s d'attente d'un verrou, ou de 6 s pour toute la migration, elle s'annule sans rien changer
-- (voir « Prérequis ») : lock_timeout borne chaque attente, pas leur somme.
set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Extensions --------------------------------------------------------------------------------------------

-- Les noms qualifiés extensions.unaccent et extensions.gin_trgm_ops supposent ce schéma : on s'arrête tout de
-- suite, avec un message clair, si l'une des deux extensions existe déjà ailleurs.
do $$
begin
  if exists (select 1 from pg_catalog.pg_extension e
              where e.extname in ('pg_trgm', 'unaccent')
                and e.extnamespace <> 'extensions'::regnamespace) then
    raise exception 'socle annulé : pg_trgm ou unaccent est déjà installée hors du schéma extensions';
  end if;
end $$;

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- 2. Comptes : actif et fonctions ------------------------------------------------------------------------

-- users reste en lecture seule depuis l'API : ces colonnes se changent depuis le dashboard.
alter table public.users
  add column actif boolean not null default false,
  add column fonctions text[] not null default '{}'
    constraint users_fonctions_check
    check (fonctions <@ array['charge', 'deco', 'travaux', 'gestion', 'direction', 'partenariats']);

comment on column public.users.actif is
  'Compte activé par un admin depuis le dashboard. Un compte inscrit est inactif et n''a accès à rien.';
comment on column public.users.fonctions is
  'Fonctions dans l''équipe (charge, deco, travaux, gestion, direction, partenariats), posées depuis le dashboard.';

-- Règle unique du domaine autorisé, utilisée par le contrôle d'activation ci-dessous et par handle_new_user.
-- Exactement une arobase, aucun espace, domaine capsul-france.com quelle que soit la casse.
create or replace function private.adresse_autorisee(p_email text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.lower(p_email) ~ '^[^@\s]+@capsul-france\.com$', false)
$$;
comment on function private.adresse_autorisee(text) is
  'Vrai si l''adresse appartient au domaine capsul-france.com. Seule définition de la règle du domaine.';

-- Activation de tous les comptes existants : sans elle, is_admin() et les policies durcies ci-dessous
-- couperaient l'accès de tout le monde, admins compris. Le contrôle annule toute la migration si un compte
-- est hors du domaine (inscription par l'API avant ce correctif) ou s'il n'y a pas exactement 2 admins.
-- Sur une base vide (branche de recette, base locale), il n'y a rien à activer ni à contrôler.
update public.users set actif = true;

do $$
declare
  v_hors_domaine text;
  v_admins integer;
  v_liste_admins text;
begin
  if not exists (select 1 from public.users) then
    return;
  end if;

  select string_agg(u.email || case when a.email is distinct from u.email
                                     then format(' (auth.users : %s)', coalesce(a.email, 'vide'))
                                     else '' end,
                    ', ' order by u.email)
    into v_hors_domaine
    from public.users u
    left join auth.users a on a.id = u.id
   where u.actif
     and (not private.adresse_autorisee(u.email)
          or (a.id is not null and not private.adresse_autorisee(a.email)));
  if v_hors_domaine is not null then
    raise exception 'activation annulée : comptes hors du domaine capsul-france.com (%). Les supprimer ou corriger leur adresse avant d''appliquer.', v_hors_domaine;
  end if;

  -- Exactement 2 admins (Alvin et Lucas, décision du 3 décembre) : ni moins, ni un compte promu par erreur.
  select count(*), string_agg(email, ', ' order by email)
    into v_admins, v_liste_admins
    from public.users where actif and role = 'admin';
  if v_admins < 2 then
    raise exception 'activation annulée : % compte(s) admin au lieu de 2. Poser le rôle admin de Lucas depuis le dashboard avant d''appliquer.', v_admins;
  elsif v_admins > 2 then
    raise exception 'activation annulée : % comptes admin au lieu de 2 (%). Retirer le rôle admin en trop depuis le dashboard avant d''appliquer.', v_admins, v_liste_admins;
  end if;
end $$;

-- 3. Fonctions du socle ----------------------------------------------------------------------------------

create or replace function private.est_membre_actif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif)
$$;
comment on function private.est_membre_actif() is
  'Vrai si l''appelant a un compte actif. Exigé par toutes les policies des comptes connectés.';

-- Existante : exige désormais un compte actif.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif and role = 'admin')
$$;

create or replace function private.compte_actif(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = p and actif)
$$;
comment on function private.compte_actif(uuid) is
  'Vrai si le compte donné est actif (chargé, référent ou responsable qu''on attribue).';

create or replace function private.aujourdhui() returns date
language sql stable set search_path = '' as $$
  select (pg_catalog.now() at time zone 'Europe/Paris')::date
$$;
comment on function private.aujourdhui() is 'Date du jour à l''heure de Paris.';

-- Posé par le script de reprise (set local capsul.reprise = 'on'), sans effet depuis l'API.
create or replace function private.en_reprise() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.current_setting('capsul.reprise', true), '') = 'on'
     and session_user <> 'authenticator'
$$;
comment on function private.en_reprise() is
  'Vrai pendant la reprise Notion (réglage capsul.reprise), jamais pour une requête de l''API.';

-- Recherche sans accents et index (partenaires_nom_uniq, clients_nom_trgm).
create or replace function private.normaliser(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;
comment on function private.normaliser(text) is 'Texte en minuscules et sans accents, pour la recherche et les index.';

-- Colonnes d'audit (created_by, created_at, updated_by, updated_at), trigger b_audit.
create or replace function private.horodater() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not private.en_reprise() then
      new.created_by := auth.uid();
      new.created_at := pg_catalog.now();
    end if;
  else
    new.created_by := old.created_by;   -- non modifiables depuis l'API
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
comment on function private.horodater() is 'Trigger b_audit : pose les colonnes d''audit, jamais l''heure du téléphone.';

-- Vrai si une fiche existe sous ce nom de dossier (premier segment d'un chemin du bucket project-images),
-- quels que soient ses droits de lecture : sert à reconnaître le dossier d'une fiche supprimée.
create or replace function private.fiche_existe(p_dossier text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id::text = p_dossier)
$$;
comment on function private.fiche_existe(text) is
  'Vrai si le dossier project-images donné correspond à une fiche existante (comparaison en texte).';

-- Dernier propriétaire de chaque fiche supprimée (trigger c_fiche_supprimee). Après la suppression de la ligne,
-- il peut encore vider le dossier de photos de la fiche, y compris les fichiers déposés par un admin ou par un
-- ancien propriétaire (fiche réattribuée depuis le dashboard) : deleteProject efface la ligne, puis les fichiers.
-- Clé vers users en RESTRICT, comme les autres (un compte se désactive, il ne se supprime pas) : un compte qui a
-- supprimé une fiche ne se supprime donc plus, il se bannit (voir « Effet sur l'application en service »).
create table private.fiches_supprimees (
  id uuid primary key,                                                     -- identifiant de la fiche supprimée
  charge_id uuid not null references public.users(id) on delete restrict,  -- son propriétaire à la suppression
  supprimee_le timestamptz not null default now()
);
create index fiches_supprimees_charge_id_idx on private.fiches_supprimees (charge_id);
comment on table private.fiches_supprimees is
  'Dernier propriétaire de chaque fiche supprimée, pour le nettoyage de son dossier de photos.';
alter table private.fiches_supprimees enable row level security;
revoke all on table private.fiches_supprimees from public, anon, authenticated;

-- Lue par la policy de suppression du bucket project-images, quels que soient les droits de l'appelant.
create or replace function private.dernier_proprietaire(p_dossier text) returns uuid
language sql stable security definer set search_path = '' as $$
  select f.charge_id from private.fiches_supprimees f where f.id::text = p_dossier
$$;
comment on function private.dernier_proprietaire(text) is
  'Propriétaire, au moment de sa suppression, de la fiche dont le dossier project-images est donné (texte).';

create or replace function private.noter_fiche_supprimee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.fiches_supprimees (id, charge_id)
  values (old.id, old.charge_id)
  on conflict (id) do update set charge_id = excluded.charge_id, supprimee_le = pg_catalog.now();
  return null;
end
$$;
comment on function private.noter_fiche_supprimee() is
  'Trigger c_fiche_supprimee : garde le dernier propriétaire d''une fiche supprimée.';

-- Garde de l'identifiant des fiches (trigger b_projects_avant). Le premier segment du chemin d'une photo est
-- l'identifiant de sa fiche : une fiche créée sous l'identifiant d'un dossier qui contient encore des photos,
-- ou dont on change l'identifiant pour celui d'un tel dossier, en prendrait le contrôle (remplacer ou effacer
-- les fichiers d'un collègue). L'application laisse toujours la base choisir l'identifiant. SECURITY DEFINER :
-- le contrôle voit tout le bucket, quels que soient les droits de l'appelant. Sans effet sans jeton (dashboard,
-- reprise).
-- À l'insertion, le dossier n'est pas contrôlé :
--   - pour un compte inactif : ce trigger passe avant la RLS, qui refusera l'insertion (42501) ; dossier_occupe
--     lui dirait sinon quels dossiers contiennent des photos, alors qu'il ne liste pas le bucket ;
--   - quand l'appelant contrôle déjà la fiche de cet identifiant (son propriétaire, ou un admin) : ce n'est pas
--     une création mais un upsert (insert ... on conflict), un trigger before insert passant avant la détection
--     du conflit ; la clé primaire et la RLS de la modification tranchent. Pour tout autre appelant, le dossier
--     reste contrôlé même si une fiche porte cet identifiant : sinon, une suppression de cette fiche entre ce
--     contrôle et l'insertion lui laisserait créer une fiche sous l'identifiant de son dossier encore plein.
create or replace function private.projects_avant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then
      raise exception 'identifiant_fige'
        using hint = 'L''identifiant d''une fiche ne se modifie pas.';
    end if;
  elsif private.est_membre_actif()
        and not exists (select 1 from public.projects p
                         where p.id = new.id
                           and (p.charge_id = auth.uid() or private.is_admin()))
        and exists (select 1 from storage.objects o
                     where o.bucket_id = 'project-images'
                       and o.name like new.id::text || '/%') then
    raise exception 'dossier_occupe'
      using hint = 'Des photos sont encore rangées sous cet identifiant de fiche.';
  end if;
  return new;
end
$$;
comment on function private.projects_avant() is
  'Trigger b_projects_avant : identifiant d''une fiche figé, jamais celui d''un dossier de photos occupé.';

-- 4. Inscription : domaine vérifié par la base ------------------------------------------------------------

-- Même corps qu'avant, précédé du contrôle du domaine. Le compte créé est inactif (défaut de users.actif).
-- Vaut pour toute création dans auth.users : inscription, appel direct à l'API, « Create new user » du
-- dashboard. Une adresse vide (téléphone, inscription anonyme) est refusée.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $function$
begin
  if not private.adresse_autorisee(new.email) then
    raise exception 'domaine_non_autorise'
      using hint = 'Seules les adresses @capsul-france.com peuvent créer un compte Capsul Studio.';
  end if;
  insert into public.users (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'charge'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$function$;

-- Changement d'adresse de connexion (updateUser, dashboard) : même règle qu'à l'inscription, vérifiée dès la
-- demande (email_change, adresse en attente de confirmation) et à la confirmation (email). Une nouvelle adresse
-- du domaine est recopiée dans users.email (annuaire, procédure d'activation). Le service Auth réécrit souvent
-- toute la ligne : seule une adresse qui change vraiment est contrôlée, un compte plus ancien hors domaine
-- garde donc ses connexions tant qu'il n'est pas banni.
-- Trigger sans liste de colonnes (« update of email, email_change ») : une telle liste crée une dépendance sur
-- ces colonnes, gérées par le service Auth, et ferait échouer toute migration d'Auth qui en changerait le type
-- (0A000) ou en supprimerait une (2BP01). La fonction compare déjà l'ancienne et la nouvelle valeur.
create or replace function private.adresse_auth_modifiee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    if not private.adresse_autorisee(new.email) then
      raise exception 'domaine_non_autorise'
        using hint = 'Seules les adresses @capsul-france.com peuvent se connecter à Capsul Studio.';
    end if;
    update public.users set email = new.email where id = new.id;
  end if;
  if coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change
     and not private.adresse_autorisee(new.email_change) then
    raise exception 'domaine_non_autorise'
      using hint = 'Seules les adresses @capsul-france.com peuvent se connecter à Capsul Studio.';
  end if;
  return new;
end
$$;
comment on function private.adresse_auth_modifiee() is
  'Trigger on_auth_user_email_change : adresse de connexion dans le domaine, recopiée dans users.email.';
create trigger on_auth_user_email_change before update on auth.users
  for each row execute function private.adresse_auth_modifiee();

-- 5. Droits d'exécution ----------------------------------------------------------------------------------

-- Une fonction nouvelle est exécutable par public : on retire ce droit à chacune. La ligne de la
-- spécification « alter default privileges in schema private revoke execute on functions from public » ne
-- change rien dans PostgreSQL (un défaut par schéma ne peut pas retirer un droit accordé globalement) : elle
-- est remplacée par ces révocations explicites et par le contrôle de fin de fichier.
revoke execute on function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
  private.en_reprise(), private.normaliser(text), private.horodater(), private.fiche_existe(text),
  private.adresse_autorisee(text), private.adresse_auth_modifiee(), private.dernier_proprietaire(text),
  private.noter_fiche_supprimee(), private.projects_avant()
  from public, anon;
-- Fonctions de trigger (aucun droit d'exécution n'est demandé quand un trigger se déclenche) et règle du domaine.
revoke execute on function private.horodater(), private.adresse_autorisee(text), private.adresse_auth_modifiee(),
  private.noter_fiche_supprimee(), private.projects_avant()
  from authenticated;

-- authenticated : fonctions lues par les policies, les index ou les triggers qui s'exécutent avec les droits
-- de l'appelant. en_reprise() s'ajoute à la liste de la spécification : horodater(), clients_avant() et
-- figer_reprise() l'appellent avec les droits de l'appelant ; fiche_existe() et dernier_proprietaire() sont
-- lues par la policy de suppression du bucket project-images.
grant execute on function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
  private.en_reprise(), private.normaliser(text), private.fiche_existe(text), private.dernier_proprietaire(text)
  to authenticated;

-- Fonctions déjà présentes dans private (villes_avant_ecriture, villes_propager_nom) : droits par défaut
-- jusqu'ici, donc exécutables par public.
revoke execute on all functions in schema private from public, anon;

-- 6. Durcissement des policies existantes ------------------------------------------------------------------

drop policy if exists projects_owner on public.projects;
drop policy if exists project_images_via_project on public.project_images;
drop policy if exists users_select on public.users;
drop policy if exists villes_delete on public.villes;
drop policy if exists villes_insert on public.villes;
drop policy if exists villes_select on public.villes;
drop policy if exists villes_select_anon on public.villes;
drop policy if exists villes_update on public.villes;
drop policy if exists "Give anon users access to JPG images in folder 1mnl3fw_0" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_0" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_1" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_2" on storage.objects;
drop policy if exists villes_images_delete on storage.objects;
drop policy if exists villes_images_insert on storage.objects;
drop policy if exists villes_images_select on storage.objects;
drop policy if exists villes_images_update on storage.objects;

-- Une policy ajoutée à la main depuis le relevé du 3 décembre s'additionnerait aux nouvelles (les policies
-- permissives se cumulent) : la migration s'annule en la nommant, pour qu'on l'examine avant d'appliquer.
do $$
declare
  v_restantes text;
begin
  select string_agg(format('%s.%s : %s', schemaname, tablename, policyname), ', ' order by tablename, policyname)
    into v_restantes
    from pg_catalog.pg_policies
   where (schemaname = 'public' and tablename in ('projects', 'project_images', 'villes', 'users'))
      or (schemaname = 'storage' and tablename = 'objects');
  if v_restantes is not null then
    raise exception 'durcissement annulé : policies inattendues (%). Les relever et les intégrer avant d''appliquer.', v_restantes;
  end if;
end $$;

-- Fiches : identifiant figé depuis l'API, dernier propriétaire gardé à la suppression (fonctions plus haut).
create trigger b_projects_avant before insert or update of id on public.projects
  for each row execute function private.projects_avant();
create trigger c_fiche_supprimee after delete on public.projects
  for each row execute function private.noter_fiche_supprimee();

-- Fiches : le propriétaire ou un admin, avec un compte actif.
create policy projects_owner on public.projects for all to authenticated
  using ((select private.est_membre_actif())
         and (charge_id = (select auth.uid()) or (select private.is_admin())))
  with check ((select private.est_membre_actif())
              and (charge_id = (select auth.uid()) or (select private.is_admin())));

-- Photos (table) : lecture à travers la RLS des fiches (elle suivra donc, au sprint 2, la lecture des fiches
-- rattachées) ; écriture avec la propriété de la fiche vérifiée explicitement, jamais par la seule RLS des
-- fiches. Une policy par commande plutôt qu'une policy « for all » : une seule policy de lecture par rôle
-- (sinon l'advisor de performance signale multiple_permissive_policies).
create policy project_images_lire on public.project_images for select to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p where p.id = project_images.project_id));
create policy project_images_ajouter on public.project_images for insert to authenticated
  with check ((select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id = project_images.project_id
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_modifier on public.project_images for update to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id = project_images.project_id
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))))
  with check ((select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id = project_images.project_id
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_supprimer on public.project_images for delete to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id = project_images.project_id
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));

-- Annuaire (section 7, point 6) : tout membre actif lit tous les comptes ; chacun lit sa propre ligne, même
-- inactif (écran d'attente). Toujours aucun droit d'écriture depuis l'API.
create policy users_select on public.users for select to authenticated
  using (id = (select auth.uid()) or (select private.est_membre_actif()));

-- Villes : lecture et écriture par l'équipe active, suppression par un admin. La lecture anonyme reste une
-- policy distincte ; les droits de colonnes (5 colonnes pour anon, PDF diagnostic) ne changent pas.
create policy villes_lire_equipe on public.villes for select to authenticated
  using ((select private.est_membre_actif()));
create policy villes_lire_anon on public.villes for select to anon
  using (true);
create policy villes_ajouter on public.villes for insert to authenticated
  with check ((select private.est_membre_actif()));
create policy villes_modifier on public.villes for update to authenticated
  using ((select private.est_membre_actif()))
  with check ((select private.est_membre_actif()));
create policy villes_supprimer on public.villes for delete to authenticated
  using ((select private.is_admin()));

-- Bucket project-images (public : la lecture des images par leur adresse ne passe pas par ces policies).
-- Le premier segment du chemin est l'identifiant de la fiche, comparé en texte (jamais converti en uuid).
-- objects.name est toujours qualifié : dans la sous-requête, « name » seul désignerait projects.name.
create policy project_images_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and (select private.est_membre_actif()));   -- list, copy, remove
create policy project_images_fichiers_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'project-images'
              and (select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id::text = (storage.foldername(objects.name))[1]
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_fichiers_modifier on storage.objects for update to authenticated
  using (bucket_id = 'project-images'
         and (select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id::text = (storage.foldername(objects.name))[1]
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))))
  with check (bucket_id = 'project-images'
              and (select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id::text = (storage.foldername(objects.name))[1]
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
-- Suppression : dossier d'une fiche possédée (ou admin) ; ou dossier d'une fiche qui n'existe plus, pour son
-- dernier propriétaire (tous les fichiers restés, même ceux d'un admin ou d'un ancien propriétaire), pour
-- l'auteur d'un fichier et pour un admin. deleteProject supprime la fiche puis ses fichiers. Personne ne dépose
-- dans un tel dossier (policy d'ajout) ni ne le reprend sous une nouvelle fiche (b_projects_avant).
create policy project_images_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'project-images'
         and (select private.est_membre_actif())
         and (exists (select 1 from public.projects p
                       where p.id::text = (storage.foldername(objects.name))[1]
                         and (p.charge_id = (select auth.uid()) or (select private.is_admin())))
              or (not private.fiche_existe((storage.foldername(objects.name))[1])
                  and (objects.owner_id = (select auth.uid())::text
                       or private.dernier_proprietaire((storage.foldername(objects.name))[1]) = (select auth.uid())
                       or (select private.is_admin())))));

-- Bucket villes : catalogue partagé, toute l'équipe active ajoute, remplace et supprime les images
-- (l'ancienne image d'une ville a souvent été envoyée par un autre chargé).
create policy villes_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_modifier on storage.objects for update to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()))
  with check (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()));

-- 7. Contrôle final ------------------------------------------------------------------------------------------

-- Annule la migration si une fonction de private reste exécutable par public ou anon, ou si les fonctions
-- lues par les policies ne sont pas exécutables par authenticated (chaque requête échouerait alors).
do $$
declare
  v_ouvertes text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_ouvertes
    from pg_catalog.pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and (pg_catalog.has_function_privilege('public', p.oid, 'execute')
          or pg_catalog.has_function_privilege('anon', p.oid, 'execute'));
  if v_ouvertes is not null then
    raise exception 'socle annulé : fonctions de private exécutables par public ou anon (%)', v_ouvertes;
  end if;
  if not (pg_catalog.has_function_privilege('authenticated', 'private.est_membre_actif()', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.is_admin()', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.fiche_existe(text)', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.dernier_proprietaire(text)', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.en_reprise()', 'execute')) then
    raise exception 'socle annulé : une fonction lue par les policies n''est pas exécutable par authenticated';
  end if;
end $$;
