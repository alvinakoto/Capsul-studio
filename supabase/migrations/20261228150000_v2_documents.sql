-- Documents (sprint 5, étape 1 ; spécification docs/v2/phase-1.md, sections 2.5, 5 et 7 ; calendrier 2.9 ; plan
-- validé par Alvin le 28 décembre 2026, docs/v2/sprint-5/README.md).
--
-- Objet :
--   1. documents : corbeille (supprime_le, supprime_par), 50 Mo au plus par fichier (25 dans le squelette ; deux
--      fichiers de Notion les dépassent), chemin de stockage sans caractère inattendu ;
--   2. gardes :
--      - la fiche de renseignements et les pièces de financement sont confidentielles quel que soit le chemin
--        d'écriture (écran, reprise, traitement). La fiche de renseignements vaut pour tous les projets du client :
--        elle est toujours rangée à son niveau, sans opération ;
--      - auteur, date d'ajout et corbeille sont posés par la base ; depuis l'application, le client d'un document ne
--        change pas (document_client_fige) et un document à la corbeille ne se modifie plus, sauf pour le reprendre
--        (document_a_la_corbeille) ;
--      - rendre un document visible à toute l'équipe est réservé aux admins et à la personne qui l'a ajouté
--        (declassement_reserve) ;
--      - se nommer soi-même référent ouvrirait les pièces confidentielles du client : tant qu'il a un chargé actif, seuls
--        ce chargé, un référent de ses opérations et les admins le font (referent_reserve). Un droit qu'on ne s'accorde
--        pas soi-même (spécification, section 7) ; sans documents, il n'ouvrait rien ;
--   3. dépôt en trois temps : la ligne (« televersement », visible de son auteur seulement), le fichier envoyé du
--      navigateur vers le stockage, puis public.confirmer_document, qui vérifie que le fichier est arrivé, relève sa
--      taille et son type réels et rend le document disponible. Rejouable, quand la réponse s'est perdue : le nom et le
--      type choisis depuis s'appliquent, une pièce confidentielle le reste ;
--   4. fil : document_ajoute (à la confirmation), document_supprime, document_retabli. L'événement porte
--      l'identifiant et la catégorie, jamais le nom du fichier : l'écran lit le nom dans documents, avec les droits de
--      la personne, et rien n'est à effacer quand un document devient confidentiel. Un document supprimé puis repris
--      aussitôt par la même personne laisse deux événements, que l'écran ne montre pas (lib/data/fil.ts). Aucune
--      notification ;
--   5. droits (option 2) : toute l'équipe active lit et dépose ; les pièces confidentielles sont lues par le chargé du
--      client, le référent de l'une de ses opérations et les admins ; un document se renomme, se range, se supprime
--      et se reprend par son auteur ou par qui peut modifier le client. Après 30 jours à la corbeille, il ne se voit ni
--      ne se reprend plus, même si le ménage n'est pas encore passé. Personne n'efface une ligne ;
--   6. stockage : bucket privé documents. La RLS de documents décide de la lecture, confidentialité comprise ; un
--      fichier ne se dépose que sur une ligne en attente de la même personne, au même chemin. Ni remplacement ni
--      suppression depuis le navigateur ;
--   7. ménage : la tâche capsul-menage appelle la route /api/cron/menage quand il y a quelque chose à effacer pour de
--      bon : envois jamais confirmés depuis 24 heures, documents à la corbeille depuis 30 jours. La route retire les
--      fichiers par le service Storage (une suppression en SQL laisserait le fichier), puis public.purger_documents
--      retire les lignes dont le fichier a bien disparu.
-- Hors de cette migration : mails (sprint 5, étape 3), photos jointes à un commentaire (plus tard, documents.activite_id
-- reste vide).
--
-- Effet sur l'application en service : aucun. La table est vide, ses écrans sont derrière SUIVI_ACTIF, et aucune autre
-- table de l'application en service n'est touchée. Deux fonctions du suivi sont remplacées par leur version d'avant,
-- complétée : private.operations_avant (v2_operations) et private.cron_menage (v2_planification).
--
-- Prérequis : v2_operations, v2_fil_notifications et v2_planification. À appliquer dans une seule transaction
-- (apply_migration le fait). Bornes en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour
-- toute la migration. Les create policy de postgres verrouillent aussi auth, storage et realtime (supautils 3.4.0) ;
-- alter table verrouille un instant documents et activites. En cas d'attente, la migration s'annule sans rien changer et
-- se relance. Appliquer en heure creuse.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_documents.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis ------------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.client_de_operation()') is null
     or pg_catalog.to_regprocedure('private.ecrire_evenement(uuid, uuid, text, jsonb)') is null
     or pg_catalog.to_regprocedure('private.peut_voir_confidentiel(uuid)') is null
     or pg_catalog.to_regprocedure('private.operations_avant()') is null
     or pg_catalog.to_regprocedure('private.appeler_route(text)') is null
     or pg_catalog.to_regprocedure('private.cron_menage()') is null then
    raise exception 'v2_documents annulée : prérequis absents (v2_operations, v2_fil_notifications et v2_planification). Rien n''a été changé.';
  end if;
end $$;

-- 1. Table ------------------------------------------------------------------------------------------------------

alter table public.documents
  add column supprime_le timestamptz,           -- à la corbeille depuis (30 jours, puis effacé pour de bon)
  add column supprime_par uuid references public.users(id) on delete restrict;
create index documents_supprime_par_idx on public.documents (supprime_par);

alter table public.documents drop constraint documents_taille_octets_check;
alter table public.documents add constraint documents_taille_octets_check check (taille_octets between 1 and 52428800);
-- Un seul niveau sous l'identifiant, et rien que des lettres sans accent, chiffres, points, tirets et soulignés
alter table public.documents add constraint documents_storage_path_check
  check (storage_path ~ '^[^/]+/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$');
alter table public.documents add constraint documents_corbeille_check check (supprime_par is null or supprime_le is not null);

comment on column public.documents.supprime_le is 'À la corbeille depuis cette date ; effacé pour de bon après 30 jours (capsul-menage).';

alter table public.activites drop constraint activites_evenement_check;
alter table public.activites add constraint activites_evenement_check check (evenement in ('client_cree', 'statut_client',
  'client_charge', 'operation_creee', 'etape', 'statut', 'charge', 'modification', 'membre_ajoute', 'membre_retire',
  'partenaire_ajoute', 'tache_creee', 'document_ajoute', 'document_supprime', 'document_retabli', 'email_envoye',
  'fiche_liee', 'import_notion'));

-- 2. Gardes (before) ----------------------------------------------------------------------------------------------

create or replace function private.documents_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Toujours, reprise comprise : confidentialité imposée par la catégorie, fiche de renseignements au niveau du client
  -- (a_client, qui passe avant, a déjà lu le client de l'opération)
  if new.categorie in ('fiche_renseignements', 'financement') then
    new.confidentiel := true;
  end if;
  if new.categorie = 'fiche_renseignements' then
    new.operation_id := null;
  end if;
  if private.en_reprise() then
    return new;
  end if;
  -- Compte connecté mais inactif : la RLS refusera l'écriture (comme pour les opérations)
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  new.nom := pg_catalog.btrim(pg_catalog.regexp_replace(new.nom, '[[:cntrl:]]+', ' ', 'g'));

  if tg_op = 'INSERT' then
    new.created_at := pg_catalog.now();
    new.supprime_le := null;
    new.supprime_par := null;
    if auth.uid() is not null then
      new.ajoute_par := auth.uid();
      new.statut := 'televersement';
    end if;
    return new;
  end if;

  new.created_at := old.created_at;
  new.ajoute_par := old.ajoute_par;
  if current_user = 'authenticated' then     -- depuis l'application
    if new.client_id is distinct from old.client_id then
      raise exception 'document_client_fige';
    end if;
    if old.supprime_le is not null and new.supprime_le is not null then
      raise exception 'document_a_la_corbeille';
    end if;
    if old.confidentiel and not new.confidentiel and old.ajoute_par is distinct from auth.uid() and not private.is_admin() then
      raise exception 'declassement_reserve';
    end if;
  end if;
  -- Corbeille : quand et par qui, posés par la base
  if new.supprime_le is null then
    new.supprime_par := null;
  elsif old.supprime_le is null then
    new.supprime_le := pg_catalog.now();
    new.supprime_par := auth.uid();
  else
    new.supprime_par := old.supprime_par;
  end if;
  return new;
end
$$;
comment on function private.documents_avant() is
  'Trigger b_documents_avant : confidentialité imposée, auteur, date et corbeille posés par la base, client figé.';

create trigger a_client before insert or update of operation_id on public.documents
  for each row execute function private.client_de_operation();
create trigger b_documents_avant before insert or update on public.documents
  for each row execute function private.documents_avant();

-- Référent d'une opération : version de v2_operations, plus la garde qui protège les pièces confidentielles
create or replace function private.operations_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Étape Terminée et statut terminée vont ensemble ; sortir de Terminée remet en cours (aussi en reprise)
  if new.etape = 'terminee' then
    new.statut := 'terminee';
  elsif new.statut = 'terminee' and tg_op = 'UPDATE' and old.etape = 'terminee' then
    new.statut := 'en_cours';
  end if;
  if new.statut <> 'abandonnee' then
    new.motif_abandon := null;
  end if;
  if private.en_reprise() then
    return new;
  end if;
  -- Appelant connecté mais inactif : la RLS refusera l'écriture (42501). Rien n'est vérifié pour lui, sinon
  -- compte_inactif lui dirait quels comptes sont encore actifs.
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  -- Clôture : date posée par la base au passage en terminée ou abandonnée, vidée à la réouverture
  if new.statut in ('terminee', 'abandonnee') then
    new.date_cloture := case when tg_op = 'UPDATE' and old.statut in ('terminee', 'abandonnee')
                             then old.date_cloture else private.aujourdhui() end;
  else
    new.date_cloture := null;
  end if;
  if new.motif_abandon = 'archive_notion'
     and (tg_op = 'INSERT' or new.motif_abandon is distinct from old.motif_abandon) then
    raise exception 'motif_reserve_reprise';
  end if;
  if tg_op = 'UPDATE' and new.client_id is distinct from old.client_id and not private.is_admin() then
    raise exception 'changement_client_reserve';
  end if;
  -- Référent : mêmes règles que le chargé d'un client (private.clients_avant)
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id)
     and not private.compte_actif(new.charge_id) then
    raise exception 'compte_inactif';
  end if;
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id
     and private.compte_actif(old.charge_id) and old.charge_id <> (select auth.uid()) and not private.is_admin() then
    raise exception 'reattribution_reservee';
  end if;
  -- Se nommer soi-même référent ouvre les pièces confidentielles du client : réservé à qui les voit déjà, tant que le
  -- client a un chargé actif
  if new.charge_id = auth.uid() and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id)
     and not private.peut_voir_confidentiel(new.client_id)
     and exists (select 1 from public.clients c where c.id = new.client_id and private.compte_actif(c.charge_id)) then
    raise exception 'referent_reserve';
  end if;
  return new;
end
$$;
comment on function private.operations_avant() is
  'Trigger b_operations_avant : étape et statut, date de clôture, motif réservé à la reprise, client changé par un admin, référent actif, protégé, et qui ne se nomme pas lui-même chez le client d''un autre.';

-- 3. Fil (after) --------------------------------------------------------------------------------------------------

create or replace function private.documents_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_donnees jsonb := pg_catalog.jsonb_build_object('document_id', new.id, 'categorie', new.categorie);
begin
  if private.en_reprise() or new.statut <> 'disponible' then
    return null;
  end if;
  -- Ajouté : quand le fichier est arrivé, une seule fois
  if tg_op = 'INSERT' or old.statut <> 'disponible' then
    perform private.ecrire_evenement(new.client_id, new.operation_id, 'document_ajoute', v_donnees);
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
  'Trigger c_documents_apres : événements document_ajoute, document_supprime et document_retabli, sans le nom du fichier.';

create trigger c_documents_apres after insert or update on public.documents
  for each row execute function private.documents_apres();

-- 4. Confirmation d'un dépôt ----------------------------------------------------------------------------------------

-- Appelée par la personne qui a envoyé le fichier. Rend vrai si elle peut encore lire le document : une pièce
-- confidentielle déposée par quelqu'un d'autre que le chargé, un référent ou un admin lui échappe aussitôt.
create or replace function public.confirmer_document(p_id uuid, p_nom text, p_categorie text, p_confidentiel boolean)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.documents;
  v_meta jsonb;
begin
  if not private.est_membre_actif() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  select * into v_doc from public.documents d where d.id = p_id and d.ajoute_par = auth.uid() for update;
  if v_doc.id is null then
    raise exception 'document_introuvable';
  end if;
  if v_doc.statut = 'televersement' then
    select o.metadata into v_meta from storage.objects o where o.bucket_id = 'documents' and o.name = v_doc.storage_path;
    if not found then
      raise exception 'fichier_absent';
    end if;
    update public.documents d
       set statut = 'disponible', nom = coalesce(p_nom, d.nom), categorie = coalesce(p_categorie, d.categorie),
           confidentiel = coalesce(p_confidentiel, d.confidentiel),
           taille_octets = coalesce((v_meta->>'size')::bigint, d.taille_octets), type_mime = coalesce(v_meta->>'mimetype', d.type_mime)
     where d.id = p_id
    returning * into v_doc;
  elsif v_doc.supprime_le is null and v_doc.created_at > pg_catalog.now() - interval '24 hours' then
    -- Rejouée, la première réponse s'étant perdue : ce que la personne a corrigé entre-temps compte, et rien ne rend
    -- visible une pièce confidentielle
    update public.documents d
       set nom = coalesce(p_nom, d.nom), categorie = coalesce(p_categorie, d.categorie),
           confidentiel = d.confidentiel or coalesce(p_confidentiel, false)
     where d.id = p_id
    returning * into v_doc;
  end if;
  return not v_doc.confidentiel or private.peut_voir_confidentiel(v_doc.client_id);
end
$$;
comment on function public.confirmer_document(uuid, text, text, boolean) is
  'Rend disponible un document dont le fichier est arrivé (taille et type relevés). Vrai si l''appelant peut encore le lire.';

-- 5. Effacement définitif (route /api/cron/menage, clé de service seulement) ------------------------------------------

-- À effacer : envoi jamais confirmé depuis 24 heures, ou document à la corbeille depuis 30 jours. Les plus anciens
-- d'abord. La même règle est relue par purger_documents.
create or replace function public.documents_a_purger(p_limite int) returns table (id uuid, storage_path text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.storage_path
    from public.documents d
   where (d.statut = 'televersement' and d.created_at < pg_catalog.now() - interval '24 hours')
      or d.supprime_le < pg_catalog.now() - interval '30 days'
   order by coalesce(d.supprime_le, d.created_at)
   limit least(greatest(coalesce(p_limite, 100), 1), 1000)
$$;
comment on function public.documents_a_purger(int) is
  'Documents à effacer pour de bon : envois jamais confirmés depuis 24 heures, corbeille de plus de 30 jours.';

-- Retire les lignes dont le fichier a disparu du stockage ; les autres attendent la nuit suivante.
create or replace function public.purger_documents(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_nb integer;
begin
  delete from public.documents d
   where d.id = any (p_ids)
     and d.id in (select a.id from public.documents_a_purger(1000) as a)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = d.storage_path);
  get diagnostics v_nb = row_count;
  return v_nb;
end
$$;
comment on function public.purger_documents(uuid[]) is
  'Retire les lignes de documents à effacer dont le fichier n''est plus dans le stockage. Rend leur nombre.';

-- capsul-menage : version de v2_planification, plus l'appel de la route quand il y a des documents à effacer
create or replace function private.cron_menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where lue_le < pg_catalog.now() - interval '90 days';
  delete from private.journal_erreurs where created_at < pg_catalog.now() - interval '90 days';
  delete from private.journal_cron where created_at < pg_catalog.now() - interval '90 days';
  delete from private.appels_planifies where created_at < pg_catalog.now() - interval '7 days';
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    delete from cron.job_run_details where end_time < pg_catalog.now() - interval '30 days';
  end if;
  if exists (select 1 from public.documents_a_purger(1)) then
    perform private.appeler_route('/api/cron/menage');
  end if;
end
$$;
comment on function private.cron_menage() is
  'Tâche capsul-menage : notifications lues et journaux de plus de 90 jours, appels de plus de 7 jours, historique pg_cron de plus de 30 jours, documents à effacer pour de bon.';

-- 6. Droits (option 2, section 7) --------------------------------------------------------------------------------------

create policy documents_lire on public.documents for select to authenticated using (
  (select private.est_membre_actif()) and (
    (statut = 'televersement' and ajoute_par = (select auth.uid()))        -- son propre envoi en cours
    or (statut = 'disponible' and private.peut_voir_client(client_id)
        and (not confidentiel or private.peut_voir_confidentiel(client_id))
        and (supprime_le is null                                           -- à la corbeille : 30 jours, pour qui peut le reprendre
             or (supprime_le > now() - interval '30 days'
                 and (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id)))))));
create policy documents_deposer on public.documents for insert to authenticated with check (
  private.peut_voir_client(client_id) and ajoute_par = (select auth.uid()) and statut = 'televersement');
create policy documents_modifier on public.documents for update to authenticated
  using ((select private.est_membre_actif()) and statut = 'disponible'
         and (supprime_le is null or supprime_le > now() - interval '30 days')
         and (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id)))
  with check ((select private.est_membre_actif())
              and (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id)));
-- Aucune policy de suppression : un document va à la corbeille.
-- Colonnes : statut, auteur, chemin, empreinte et référence Notion ne s'écrivent pas depuis l'application.
revoke all on public.documents from authenticated;
grant select on public.documents to authenticated;
grant insert (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets, confidentiel)
  on public.documents to authenticated;
grant update (nom, categorie, operation_id, confidentiel, supprime_le) on public.documents to authenticated;

-- 7. Stockage privé -----------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 52428800, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy documents_fichiers_lire on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = objects.name and d.statut = 'disponible'));     -- la RLS de documents s'applique
create policy documents_fichiers_deposer on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = objects.name and d.statut = 'televersement' and d.ajoute_par = (select auth.uid())));

-- 8. Droits d'exécution ---------------------------------------------------------------------------------------------------

revoke execute on function private.documents_avant(), private.documents_apres(), private.cron_menage()
  from public, anon, authenticated;
revoke execute on function public.confirmer_document(uuid, text, text, boolean) from public, anon;
grant execute on function public.confirmer_document(uuid, text, text, boolean) to authenticated;
revoke execute on function public.documents_a_purger(int), public.purger_documents(uuid[]) from public, anon, authenticated;
grant execute on function public.documents_a_purger(int), public.purger_documents(uuid[]) to service_role;

-- 9. Contrôle final ---------------------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('policy %s', p) as objet
        from pg_catalog.unnest(array['public.documents_lire', 'public.documents_deposer', 'public.documents_modifier',
                                     'storage.documents_fichiers_lire', 'storage.documents_fichiers_deposer']) as p
       where not exists (select 1 from pg_catalog.pg_policies l
                          where l.schemaname = pg_catalog.split_part(p, '.', 1) and l.policyname = pg_catalog.split_part(p, '.', 2))
      union all
      select pg_catalog.format('trigger %s', t)
        from pg_catalog.unnest(array['a_client', 'b_documents_avant', 'c_documents_apres']) as t
       where not exists (select 1 from pg_catalog.pg_trigger g
                          where g.tgrelid = 'public.documents'::pg_catalog.regclass and g.tgname = t and not g.tgisinternal)
      union all
      select 'bucket privé documents'
       where not exists (select 1 from storage.buckets b where b.id = 'documents' and not b.public and b.file_size_limit = 52428800)
      union all
      select 'suppression, ou écriture d''une colonne réservée de documents, par authenticated'
       where pg_catalog.has_table_privilege('authenticated', 'public.documents', 'delete, truncate')
          or pg_catalog.has_column_privilege('authenticated', 'public.documents', 'statut', 'insert, update')
          or pg_catalog.has_column_privilege('authenticated', 'public.documents', 'storage_path', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.documents', 'client_id', 'update')
          or not pg_catalog.has_column_privilege('authenticated', 'public.documents', 'supprime_le', 'update')
      union all
      select pg_catalog.format('exécution de %s par %s', f, r)
        from pg_catalog.unnest(array['public.documents_a_purger(int)', 'public.purger_documents(uuid[])']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
      union all
      select 'exécution de confirmer_document par anon'
       where pg_catalog.has_function_privilege('anon', 'public.confirmer_document(uuid, text, text, boolean)', 'execute')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_documents annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
