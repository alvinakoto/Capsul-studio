-- Mails aux clients (sprint 5, étape 3 ; spécification docs/v2/phase-1.md, sections 2.5, 5 et 7 ; plan validé par Alvin le
-- 30 décembre 2026, docs/v2/sprint-5/README.md, section 10).
--
-- Objet :
--   1. emails, créée fermée par v2_squelette, s'ouvre :
--      - envoi par qui peut modifier le client, au nom et depuis l'adresse de son compte (posés par la base) ; à des personnes
--        du client seulement (destinataire_inconnu), les copies restant libres (adresse_invalide si elles sont mal écrites) ;
--        10 adresses au plus ; pièces jointes du même client que la personne peut lire (piece_jointe_invalide), leurs noms
--        gardés avec le mail ; 30 mails par heure et par personne (trop_d_envois) ;
--      - lecture par le chargé du client, les référents de ses opérations, les admins et l'auteur (décision d'Alvin : « les
--        mails envoyés sont visibles par le chargé, les référents et les admins ») ;
--      - ni modification ni suppression : le résultat s'écrit par public.noter_envoi_mail (route /api/mails, clé de
--        service), rejouable, qui ne revient jamais d'un mail parti. Envoi « incertain » quand Microsoft n'a pas répondu :
--        son auteur dit ce qu'il en est (public.trancher_envoi_mail), rien n'est renvoyé tout seul ;
--   2. fil : événement email_envoye quand le mail est parti, au nom de son auteur. Il ne porte que l'identifiant du mail :
--      l'écran lit l'objet et les destinataires dans emails, avec les droits de la personne ; les autres lisent « Mail
--      envoyé », comme pour une pièce confidentielle. Aucune notification ;
--   3. documents : email_id (préparé pour un mail : fiche d'analyse allégée, tenue en attente, rendue disponible quand le
--      mail est parti, sans événement « document ajouté »), fiche_id (la fiche d'analyse dont ce PDF est tiré : « envoyée
--      le … ») et fiche_version (ce qu'elle était alors : un mail parti se compare à celui de l'écran). L'auteur d'un envoi
--      en attente peut lire son fichier (aperçu avant l'envoi). Tant qu'un mail est incertain, ses pièces ne sont pas
--      effacées au bout de 24 heures (30 jours au plus) ;
--   4. modeles_mails : textes de chaque personne (sa version d'un modèle de base, ou un modèle à elle). Les textes de base
--      sont dans le code (lib/data/mails.ts). Chacun lit, écrit et efface les siens, personne d'autre ne les voit ;
--   5. signatures_mails : signature de chaque personne, en image, jointe à ses mails. Même règle ;
--   6. pannes_du_matin (mail du lundi des admins) compte aussi les mails aux clients qui ne sont pas partis.
-- Hors de cette migration : les réponses des clients (phase 2, sens « entrant »).
--
-- Effet sur l'application en service : aucun. emails est vide et ses écrans sont derrière SUIVI_ACTIF ; projects reçoit une
-- clé étrangère entrante (documents.fiche_id), qui se vide quand une fiche est supprimée. Trois fonctions du suivi sont
-- remplacées par leur version d'avant, complétée : private.documents_apres et public.documents_a_purger (v2_documents),
-- public.pannes_du_matin (v2_rappels, une colonne de plus).
--
-- Prérequis : v2_documents et v2_rappels. À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête,
-- comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la migration. Les create policy de
-- postgres verrouillent aussi auth, storage et realtime (supautils 3.4.0) ; alter table et create table verrouillent un
-- instant documents, emails, projects et users. En cas d'attente, la migration s'annule sans rien changer et se relance. Appliquer en heure creuse.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_mails.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis ------------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.client_de_operation()') is null
     or pg_catalog.to_regprocedure('private.peut_voir_confidentiel(uuid)') is null
     or pg_catalog.to_regprocedure('private.dater()') is null
     or pg_catalog.to_regprocedure('private.documents_apres()') is null
     or pg_catalog.to_regprocedure('public.documents_a_purger(int)') is null
     or pg_catalog.to_regprocedure('public.pannes_du_matin()') is null then
    raise exception 'v2_mails annulée : prérequis absents (v2_documents et v2_rappels). Rien n''a été changé.';
  end if;
end $$;

-- 1. Mails ----------------------------------------------------------------------------------------------------

alter table public.emails
  add column pieces_noms text[] not null default '{}',     -- noms des pièces à l'envoi, dans le même ordre
  add column simule boolean not null default false,        -- rien n'est parti au client (recette, boîte d'essai)
  add column reference_microsoft text;                     -- identifiant de la demande chez Microsoft, pour la retrouver

alter table public.emails drop constraint emails_statut_check;
alter table public.emails add constraint emails_statut_check check (statut in ('en_cours', 'envoye', 'echec', 'incertain'));
alter table public.emails add constraint emails_adresses_check check (cardinality(destinataires) + cardinality(copies) <= 10);
alter table public.emails add constraint emails_pieces_check check (cardinality(pieces_jointes) <= 20);

comment on table public.emails is
  'Mails envoyés aux clients depuis la boîte Outlook de leur auteur. Lus par le chargé, les référents, les admins et l''auteur.';
comment on column public.emails.statut is
  'en_cours, envoye, echec (sûr de ne pas être parti), incertain (Microsoft n''a pas répondu : son auteur vérifie).';
comment on column public.emails.simule is 'Rien n''est parti au client : envoi simulé, ou envoyé à la boîte d''essai.';

-- Expéditeur, destinataires et pièces, contrôlés avec les droits de la personne (la RLS de contacts et de documents
-- s'applique) : une pièce qu'elle ne peut pas lire ne se joint pas.
create or replace function private.emails_avant() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_noms text[];
begin
  if private.en_reprise() then
    return new;
  end if;
  -- Compte connecté mais inactif : la RLS refusera l'écriture (comme pour les documents)
  if auth.uid() is null or not private.est_membre_actif() then
    return new;
  end if;
  new.utilisateur_id := auth.uid();
  select u.email into new.expediteur from public.users u where u.id = auth.uid();
  new.objet := pg_catalog.btrim(pg_catalog.regexp_replace(new.objet, '[[:cntrl:]]+', ' ', 'g'));

  if exists (select 1 from pg_catalog.unnest(new.destinataires) as d(adresse)
              where not exists (select 1 from public.contacts c where c.client_id = new.client_id and c.email = d.adresse)) then
    raise exception 'destinataire_inconnu';
  end if;
  if exists (select 1 from pg_catalog.unnest(new.copies) as c(adresse)
              where c.adresse is null or pg_catalog.char_length(c.adresse) > 254
                 or c.adresse !~ '^[^@\s,;<>"()]+@[^@\s,;<>"()]+\.[^@\s,;<>"().]+$') then
    raise exception 'adresse_invalide';
  end if;

  select pg_catalog.array_agg(d.nom order by p.rang)
    into v_noms
    from pg_catalog.unnest(new.pieces_jointes) with ordinality as p(id, rang)
    join public.documents d on d.id = p.id and d.client_id = new.client_id and d.supprime_le is null
   -- Fiche préparée pour un mail dont on ne sait pas s'il est parti : elle lui reste
   where not exists (select 1 from public.emails m where m.id = d.email_id and m.statut in ('en_cours', 'incertain'));
  if coalesce(pg_catalog.cardinality(v_noms), 0) <> pg_catalog.cardinality(new.pieces_jointes)
     or (select pg_catalog.count(distinct p) from pg_catalog.unnest(new.pieces_jointes) as p) <> pg_catalog.cardinality(new.pieces_jointes) then
    raise exception 'piece_jointe_invalide';
  end if;
  new.pieces_noms := coalesce(v_noms, '{}');

  -- Un mail à la fois par personne, le temps de compter : deux envois simultanés ne se voient pas
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('emails:' || auth.uid()::text, 0));
  if (select pg_catalog.count(*) from public.emails e
       where e.utilisateur_id = auth.uid() and e.created_at > pg_catalog.now() - interval '1 hour') >= 30 then
    raise exception 'trop_d_envois';
  end if;
  return new;
end
$$;
comment on function private.emails_avant() is
  'Trigger b_emails_avant : auteur et expéditeur posés par la base, destinataires et pièces du client, 30 mails par heure.';

-- 2. Pièces préparées pour un mail, et fil -------------------------------------------------------------------------

alter table public.documents
  add column email_id uuid references public.emails(id) on delete restrict,
  add column fiche_id uuid references public.projects(id) on delete set null,
  add column fiche_version text check (char_length(fiche_version) <= 2000);
create index documents_email_id_idx on public.documents (email_id);
create index documents_fiche_id_idx on public.documents (fiche_id);
comment on column public.documents.email_id is 'Préparé pour ce mail et envoyé avec lui ; vide pour un document ajouté au dossier.';
comment on column public.documents.fiche_id is 'Fiche d''analyse dont ce PDF est tiré, tant qu''elle existe.';
comment on column public.documents.fiche_version is
  'Ce que cette fiche était au moment du PDF (dernière modification et photos, versionFiche dans lib/data/mails.ts).';

create or replace function private.emails_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Fiches préparées pour ce mail (ou pour un essai refusé juste avant) : encore en attente, à leur auteur seulement
    update public.documents d set email_id = new.id
     where d.id = any (new.pieces_jointes) and d.statut = 'televersement' and d.ajoute_par = new.utilisateur_id;
  elsif new.statut = 'envoye' and old.statut <> 'envoye' then
    update public.documents d
       set statut = 'disponible', taille_octets = coalesce((o.metadata->>'size')::bigint, d.taille_octets),
           type_mime = coalesce(o.metadata->>'mimetype', d.type_mime)
      from storage.objects o
     where d.email_id = new.id and d.statut = 'televersement' and o.bucket_id = 'documents' and o.name = d.storage_path;
    -- Au nom de l'auteur du mail : l'envoi est noté par la clé de service, sans compte connecté
    insert into public.activites (client_id, operation_id, type, evenement, auteur_id, donnees)
    values (new.client_id, new.operation_id, 'evenement', 'email_envoye', new.utilisateur_id,
            pg_catalog.jsonb_build_object('email_id', new.id) || case when new.simule then '{"simule": true}'::jsonb else '{}'::jsonb end);
  end if;
  return null;
end
$$;
comment on function private.emails_apres() is
  'Trigger c_emails_apres : pièces préparées rattachées au mail, puis disponibles quand il est parti ; événement email_envoye.';

create trigger a_client before insert on public.emails
  for each row execute function private.client_de_operation();
create trigger b_emails_avant before insert on public.emails
  for each row execute function private.emails_avant();
create trigger c_emails_apres after insert or update of statut on public.emails
  for each row execute function private.emails_apres();

-- Version de v2_documents, à une condition près : un document né d'un mail n'a pas d'événement « document ajouté »
create or replace function private.documents_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_donnees jsonb := pg_catalog.jsonb_build_object('document_id', new.id, 'categorie', new.categorie);
begin
  if private.en_reprise() or new.statut <> 'disponible' then
    return null;
  end if;
  -- Ajouté : quand le fichier est arrivé, une seule fois (envoyé par mail : le fil le dit déjà)
  if tg_op = 'INSERT' or old.statut <> 'disponible' then
    if new.email_id is null then
      perform private.ecrire_evenement(new.client_id, new.operation_id, 'document_ajoute', v_donnees);
    end if;
  elsif old.supprime_le is null and new.supprime_le is not null then
    perform private.ecrire_evenement(new.client_id, new.operation_id, 'document_supprime', v_donnees);
  elsif old.supprime_le is not null and new.supprime_le is null then
    -- « Annuler » aussitôt compris : l'événement prévient les écrans ouverts ailleurs, le fil n'affiche ni l'un ni l'autre
    perform private.ecrire_evenement(new.client_id, new.operation_id, 'document_retabli', v_donnees);
  end if;
  return null;
end
$$;
comment on function private.documents_apres() is
  'Trigger c_documents_apres : événements document_ajoute (sauf né d''un mail), document_supprime et document_retabli, sans le nom du fichier.';

-- Version de v2_documents, sauf les pièces d'un mail dont on ne sait pas s'il est parti : 30 jours pour le dire
create or replace function public.documents_a_purger(p_limite int) returns table (id uuid, storage_path text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.storage_path
    from public.documents d
   where (d.statut = 'televersement' and d.created_at < pg_catalog.now() - interval '24 hours'
          and not exists (select 1 from public.emails e
                           where e.id = d.email_id and e.statut in ('en_cours', 'incertain')
                             and e.created_at > pg_catalog.now() - interval '30 days'))
      or d.supprime_le < pg_catalog.now() - interval '30 days'
   order by coalesce(d.supprime_le, d.created_at)
   limit least(greatest(coalesce(p_limite, 100), 1), 1000)
$$;
comment on function public.documents_a_purger(int) is
  'Documents à effacer pour de bon : envois jamais confirmés depuis 24 heures (pièces d''un mail incertain : 30 jours), corbeille de plus de 30 jours.';

-- 3. Résultat d'un envoi -------------------------------------------------------------------------------------------

-- Écrit par la route /api/mails, avec la clé de service. Rejouable : un mail parti le reste. Rend le statut gardé.
create or replace function public.noter_envoi_mail(p_id uuid, p_statut text, p_erreur text, p_simule boolean, p_reference text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_statut text;
begin
  if p_statut is null or p_statut not in ('envoye', 'echec', 'incertain') then
    raise exception 'statut_invalide';
  end if;
  select e.statut into v_statut from public.emails e where e.id = p_id for update;
  if v_statut is null then
    raise exception 'mail_introuvable';
  end if;
  if v_statut = 'envoye' then
    return v_statut;
  end if;
  update public.emails e
     set statut = p_statut, erreur = case when p_statut <> 'envoye' then pg_catalog.left(p_erreur, 500) end,
         simule = coalesce(p_simule, false), reference_microsoft = coalesce(pg_catalog.left(p_reference, 200), e.reference_microsoft),
         envoye_le = case when p_statut = 'envoye' then pg_catalog.now() end
   where e.id = p_id;
  return p_statut;
end
$$;
comment on function public.noter_envoi_mail(uuid, text, text, boolean, text) is
  'Clé de service : résultat d''un envoi (envoye, echec, incertain). Rejouable, ne revient jamais d''un mail parti.';

-- Mail incertain, ou resté « en cours » (réponse jamais revenue) : son auteur a regardé ses éléments envoyés et le dit. « Non »
-- attend deux minutes : Microsoft accepte un mail avant de l'y ranger, et le renvoyer aussitôt en ferait partir deux. Dit à tort,
-- il se reprend ; un mail parti, lui, le reste.
create or replace function public.trancher_envoi_mail(p_id uuid, p_parti boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_mail public.emails;
begin
  if not private.est_membre_actif() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  select * into v_mail from public.emails e where e.id = p_id and e.utilisateur_id = auth.uid() for update;
  if v_mail.id is null then
    raise exception 'mail_introuvable';
  end if;
  if (v_mail.statut = 'incertain' and p_parti)
     or (v_mail.statut in ('incertain', 'en_cours') and v_mail.created_at < pg_catalog.now() - interval '2 minutes')
     or (v_mail.statut = 'echec' and v_mail.erreur = 'non_parti' and p_parti) then
    update public.emails e
       set statut = case when p_parti then 'envoye' else 'echec' end, envoye_le = case when p_parti then e.created_at end,
           erreur = case when p_parti then null else 'non_parti' end
     where e.id = p_id
    returning * into v_mail;
  end if;
  return v_mail.statut;
end
$$;
comment on function public.trancher_envoi_mail(uuid, boolean) is
  'Auteur d''un mail incertain : il est parti, ou non (et finalement si). Sans effet sur un mail dont le résultat est connu. Rend le statut.';

-- 4. Modèles et signature de chaque personne --------------------------------------------------------------------------

create table public.modeles_mails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users(id) on delete restrict,
  base text check (base in ('proposition', 'documents', 'satisfaction')),   -- sa version d'un modèle de base ; vide : à soi
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  objet text not null default '' check (char_length(objet) <= 200),
  corps text not null check (char_length(btrim(corps)) >= 1 and char_length(corps) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint modeles_mails_base_uniq unique (user_id, base)                  -- plusieurs modèles à soi, une version de chaque base
);
comment on table public.modeles_mails is
  'Modèles de mails de chaque personne : sa version d''un modèle de base (texte de base dans le code), ou un modèle à elle.';
create trigger b_dates before insert or update on public.modeles_mails
  for each row execute function private.dater();

create table public.signatures_mails (
  user_id uuid primary key default auth.uid() references public.users(id) on delete restrict,
  type_mime text not null check (type_mime in ('image/png', 'image/jpeg')),
  contenu text not null check (char_length(contenu) between 40 and 280000 and contenu ~ '^[A-Za-z0-9+/]+={0,2}$'),
  largeur integer not null check (largeur between 1 and 1400),
  hauteur integer not null check (hauteur between 1 and 1400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.signatures_mails is
  'Signature de chaque personne, image en base64 (200 Ko au plus) placée au bas de ses mails.';
create trigger b_dates before insert or update on public.signatures_mails
  for each row execute function private.dater();

alter table public.modeles_mails enable row level security;
alter table public.signatures_mails enable row level security;

-- 5. Pannes du lundi (admins) : version de v2_rappels, plus les mails aux clients qui ne sont pas partis --------------------

drop function public.pannes_du_matin();
create function public.pannes_du_matin() returns table (mails_en_echec int, incidents int, mails_clients int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not private.is_admin() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  return query
  select (select pg_catalog.count(*)::int from public.notifications n
           where n.email_mode = 'rapide' and n.email_envoye_le is null and n.email_tentatives >= 5
             and n.created_at > pg_catalog.now() - interval '7 days'),
         (select pg_catalog.count(*)::int from private.journal_cron j
           where j.created_at > pg_catalog.now() - interval '7 days'),
         -- Échec, incertain, ou sans réponse depuis 10 minutes ; sauf si le même mail est parti ensuite
         (select pg_catalog.count(*)::int from public.emails e
           where e.sens = 'sortant' and e.created_at > pg_catalog.now() - interval '7 days'
             and (e.statut in ('echec', 'incertain')
                  or (e.statut = 'en_cours' and e.created_at < pg_catalog.now() - interval '10 minutes'))
             and not exists (select 1 from public.emails s
                              where s.client_id = e.client_id and s.utilisateur_id = e.utilisateur_id and s.objet = e.objet
                                and s.statut = 'envoye' and s.created_at > e.created_at));
end
$$;
comment on function public.pannes_du_matin() is
  'Admins et clé de service, sur 7 jours : mails rapides abandonnés, incidents des tâches planifiées, mails aux clients non partis.';

-- 6. Droits --------------------------------------------------------------------------------------------------------------

create policy emails_lire on public.emails for select to authenticated using (
  (select private.est_membre_actif())
  and (utilisateur_id = (select auth.uid()) or private.peut_voir_confidentiel(client_id)));
create policy emails_envoyer on public.emails for insert to authenticated with check (
  private.peut_modifier_client(client_id) and utilisateur_id = (select auth.uid()) and sens = 'sortant' and statut = 'en_cours');
-- Ni modification ni suppression. Colonnes : l'auteur, l'expéditeur, le statut et les heures ne s'écrivent pas depuis l'application.
revoke all on public.emails from public, anon, authenticated, service_role;
grant select on public.emails to authenticated, service_role;
grant insert (client_id, operation_id, destinataires, copies, objet, corps, pieces_jointes, cle_idempotence)
  on public.emails to authenticated;

create policy modeles_mails_lire on public.modeles_mails for select to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy modeles_mails_ajouter on public.modeles_mails for insert to authenticated
  with check ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy modeles_mails_modifier on public.modeles_mails for update to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()))
  with check ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy modeles_mails_supprimer on public.modeles_mails for delete to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()));
revoke all on public.modeles_mails from public, anon, authenticated, service_role;
grant select, delete on public.modeles_mails to authenticated;
-- user_id : l'écran dit pour qui il écrit. Un autre compte s'est connecté depuis, dans le même navigateur : refusé par la policy
grant insert (id, user_id, base, nom, objet, corps) on public.modeles_mails to authenticated;
grant update (nom, objet, corps) on public.modeles_mails to authenticated;

create policy signatures_mails_lire on public.signatures_mails for select to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy signatures_mails_ajouter on public.signatures_mails for insert to authenticated
  with check ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy signatures_mails_modifier on public.signatures_mails for update to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()))
  with check ((select private.est_membre_actif()) and user_id = (select auth.uid()));
create policy signatures_mails_supprimer on public.signatures_mails for delete to authenticated
  using ((select private.est_membre_actif()) and user_id = (select auth.uid()));
revoke all on public.signatures_mails from public, anon, authenticated, service_role;
grant select, delete on public.signatures_mails to authenticated;
grant insert (user_id, type_mime, contenu, largeur, hauteur) on public.signatures_mails to authenticated;
grant update (user_id, type_mime, contenu, largeur, hauteur) on public.signatures_mails to authenticated;

-- Dépôt d'un document : version de v2_documents, plus la fiche d'analyse dont il est tiré, qui doit être celle du même client
drop policy documents_deposer on public.documents;
create policy documents_deposer on public.documents for insert to authenticated with check (
  private.peut_voir_client(client_id) and ajoute_par = (select auth.uid()) and statut = 'televersement'
  and (fiche_id is null or exists (select 1 from public.projects p where p.id = fiche_id and p.client_id = documents.client_id)));
grant insert (fiche_id, fiche_version) on public.documents to authenticated;

-- Lecture d'un fichier : version de v2_documents, plus le sien encore en attente (aperçu d'une fiche avant l'envoi du mail)
drop policy documents_fichiers_lire on storage.objects;
create policy documents_fichiers_lire on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = objects.name
      and (d.statut = 'disponible' or d.ajoute_par = (select auth.uid()))));     -- la RLS de documents s'applique

revoke execute on function private.emails_avant(), private.emails_apres(), private.documents_apres() from public, anon, authenticated;
revoke execute on function public.documents_a_purger(int), public.noter_envoi_mail(uuid, text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.documents_a_purger(int), public.noter_envoi_mail(uuid, text, text, boolean, text) to service_role;
revoke execute on function public.trancher_envoi_mail(uuid, boolean), public.pannes_du_matin() from public, anon, service_role;
grant execute on function public.trancher_envoi_mail(uuid, boolean) to authenticated;
grant execute on function public.pannes_du_matin() to authenticated, service_role;

-- 7. Contrôle final ---------------------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('policy %s', p) as objet
        from pg_catalog.unnest(array['public.emails_lire', 'public.emails_envoyer', 'public.documents_deposer',
                                     'storage.documents_fichiers_lire', 'public.modeles_mails_lire', 'public.modeles_mails_ajouter',
                                     'public.modeles_mails_modifier', 'public.modeles_mails_supprimer', 'public.signatures_mails_lire',
                                     'public.signatures_mails_ajouter', 'public.signatures_mails_modifier',
                                     'public.signatures_mails_supprimer']) as p
       where not exists (select 1 from pg_catalog.pg_policies l
                          where l.schemaname = pg_catalog.split_part(p, '.', 1) and l.policyname = pg_catalog.split_part(p, '.', 2))
      union all
      select pg_catalog.format('trigger %s', t)
        from pg_catalog.unnest(array['a_client', 'b_emails_avant', 'c_emails_apres']) as t
       where not exists (select 1 from pg_catalog.pg_trigger g
                          where g.tgrelid = 'public.emails'::pg_catalog.regclass and g.tgname = t and not g.tgisinternal)
      union all
      select pg_catalog.format('RLS de %s', c.oid::pg_catalog.regclass)
        from pg_catalog.pg_class c
       where c.oid in ('public.emails'::pg_catalog.regclass, 'public.modeles_mails'::pg_catalog.regclass,
                       'public.signatures_mails'::pg_catalog.regclass)
         and not c.relrowsecurity
      union all
      select 'modification, suppression ou écriture d''une colonne réservée de emails, par authenticated'
       where pg_catalog.has_table_privilege('authenticated', 'public.emails', 'update, delete, truncate')
          or pg_catalog.has_any_column_privilege('authenticated', 'public.emails', 'update')
          or exists (select 1 from pg_catalog.unnest(array['id', 'sens', 'utilisateur_id', 'expediteur', 'pieces_noms', 'statut', 'erreur',
                                                           'simule', 'reference_microsoft', 'created_at', 'envoye_le']) as c
                      where pg_catalog.has_column_privilege('authenticated', 'public.emails', c, 'insert'))
      union all
      select 'écriture de documents.email_id par authenticated'
       where pg_catalog.has_column_privilege('authenticated', 'public.documents', 'email_id', 'insert, update')
      union all
      select pg_catalog.format('droit de anon sur %s', t)
        from pg_catalog.unnest(array['public.emails', 'public.modeles_mails', 'public.signatures_mails']) as t
       where pg_catalog.has_table_privilege('anon', t, 'select, insert, update, delete, truncate')
      union all
      select pg_catalog.format('exécution de %s par %s', f, r)
        from pg_catalog.unnest(array['public.noter_envoi_mail(uuid, text, text, boolean, text)', 'public.documents_a_purger(int)']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
      union all
      select pg_catalog.format('exécution de %s par anon', f)
        from pg_catalog.unnest(array['public.trancher_envoi_mail(uuid, boolean)', 'public.pannes_du_matin()']) as f
       where pg_catalog.has_function_privilege('anon', f, 'execute')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_mails annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
