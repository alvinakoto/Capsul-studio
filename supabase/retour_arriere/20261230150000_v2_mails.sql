-- Annulation de la migration v2_mails (mails aux clients, sprint 5, étape 3). À appliquer par apply_migration sous le nom
-- annulation_mails. Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend sa version de
-- production (git mv, voir le README de ce dossier, section 21).
--
-- Quand s'en servir : les mails posent un problème en production (droits faux, envois en double, fil faux) et aucune
-- migration corrective ne peut passer à temps. Pour seulement arrêter les envois, retirer la variable MAILS_OUTLOOK de
-- Vercel suffit : les boutons rouvrent Outlook, et rien ne change dans la base. Cette annulation passe avant
-- annulation_documents et annulation_rappels, dont elle remet les fonctions dans leur version d'avant.
--
-- Prérequis :
--   - la migration v2_mails appliquée ;
--   - MAILS_OUTLOOK retirée de Vercel et l'application redéployée (l'écran tolère l'absence des tables et des colonnes).
--
-- Ce qui est perdu : les noms des pièces gardés avec les mails, leurs références chez Microsoft, et le lien entre un
-- document et le mail ou la fiche d'analyse dont il vient. Les mails restent dans la table emails, de nouveau fermée (RLS
-- sans policy). Les fiches envoyées restent des documents comme les autres, et le fil garde ses lignes « Mail envoyé ».
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si des personnes ont des modèles ou une signature : ces tables disparaissent. Les exporter, puis les vider, d'abord ;
--   - si des mails simulés existent : sans la colonne simule, ils passeraient pour de vrais envois. Les effacer d'abord ;
--   - s'il reste un mail sans réponse (incertain ou en cours) : ses fiches, peut-être reçues par le client, seraient effacées
--     la nuit suivante. Son auteur dit d'abord s'il est parti ;
--   - si une autre fonction de public ou de private, un trigger d'une autre table, une vue, un index, une contrainte, une
--     policy ou une statistique se sert de ce qu'il retire (migration plus récente) ;
--   - si une colonne, un domaine ou un type composite stocke une ligne entière de emails ou de documents.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma, un appel extérieur.
--
-- Application (README, sections 3 et 21) : apply_migration, nom annulation_mails, texte de ce fichier à l'identique, en rôle
-- postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/ sous la version donnée par la
-- production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; les drop et create policy de postgres verrouillent
-- aussi auth, storage et realtime (supautils 3.4.0) ; alter table verrouille un instant documents, emails et projects. Heure
-- creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_objets text;
  v_modeles bigint;
  v_signatures bigint;
  v_simules bigint;
  v_sans_reponse bigint;
begin
  if pg_catalog.to_regprocedure('public.noter_envoi_mail(uuid, text, text, boolean, text)') is null
     or pg_catalog.to_regclass('public.modeles_mails') is null then
    raise exception 'annulation_mails refusée : public.noter_envoi_mail ou public.modeles_mails n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(noter_envoi_mail|trancher_envoi_mail|emails_avant|emails_apres|modeles_mails|signatures_mails|pieces_noms|reference_microsoft|email_id|fiche_version|mails_clients)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('public.noter_envoi_mail(uuid, text, text, boolean, text)'),
           pg_catalog.to_regprocedure('public.trancher_envoi_mail(uuid, boolean)'), pg_catalog.to_regprocedure('private.emails_avant()'),
           pg_catalog.to_regprocedure('private.emails_apres()'), pg_catalog.to_regprocedure('private.documents_apres()'),
           pg_catalog.to_regprocedure('public.documents_a_purger(int)'), pg_catalog.to_regprocedure('public.pannes_du_matin()')]) as f(oid)
                        where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_mails refusée : des fonctions se servent des mails (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname), ', '
                               order by pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname))
    into v_objets
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgfoid in (pg_catalog.to_regprocedure('private.emails_avant()'), pg_catalog.to_regprocedure('private.emails_apres()'))
     and (t.tgrelid, t.tgname) not in (('public.emails'::pg_catalog.regclass, 'b_emails_avant'), ('public.emails'::pg_catalog.regclass, 'c_emails_apres'));
  if v_objets is not null then
    raise exception 'annulation_mails refusée : des triggers se servent des fonctions des mails (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  -- Valeurs qui stockent une ligne entière de emails, de documents ou des tables retirées (voir annulation_compromis_prevu)
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t
     where t.oid in ('public.emails'::pg_catalog.regtype, 'public.documents'::pg_catalog.regtype,
                     'public.modeles_mails'::pg_catalog.regtype, 'public.signatures_mails'::pg_catalog.regtype)
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_objets
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0;
  if v_objets is not null then
    raise exception 'annulation_mails refusée : des colonnes stockent des lignes entières de emails ou de documents (%), qui perdraient des colonnes sans erreur. Les examiner d''abord. Rien n''a été changé.', v_objets;
  end if;

  -- Verrous posés avant de compter : rien de validé pendant l'annulation ne se perd sans refus
  lock table public.emails, public.modeles_mails, public.signatures_mails in share row exclusive mode;
  select pg_catalog.count(*) into v_modeles from public.modeles_mails;
  select pg_catalog.count(*) into v_signatures from public.signatures_mails;
  if v_modeles + v_signatures > 0 then
    raise exception 'annulation_mails refusée : % modèle(s) et % signature(s) de l''équipe seraient perdus. Les exporter puis les vider d''abord (README, section 21). Rien n''a été changé.', v_modeles, v_signatures;
  end if;
  select pg_catalog.count(*) into v_simules from public.emails where simule;
  if v_simules > 0 then
    raise exception 'annulation_mails refusée : % mail(s) simulé(s) passeraient pour de vrais envois. Les effacer d''abord (README, section 21). Rien n''a été changé.', v_simules;
  end if;
  select pg_catalog.count(*) into v_sans_reponse from public.emails where statut in ('incertain', 'en_cours');
  if v_sans_reponse > 0 then
    raise exception 'annulation_mails refusée : % mail(s) sans réponse de Microsoft. Leur auteur dit d''abord s''ils sont partis (README, section 21). Rien n''a été changé.', v_sans_reponse;
  end if;
end $$;

-- 2. Droits, triggers et fonctions ---------------------------------------------------------------------------

drop policy emails_envoyer on public.emails;
drop policy emails_lire on public.emails;
drop trigger c_emails_apres on public.emails;
drop trigger b_emails_avant on public.emails;
drop trigger a_client on public.emails;

-- Dépôt d'un document et lecture d'un fichier : versions de v2_documents
drop policy documents_deposer on public.documents;
create policy documents_deposer on public.documents for insert to authenticated with check (
  private.peut_voir_client(client_id) and ajoute_par = (select auth.uid()) and statut = 'televersement');
drop policy documents_fichiers_lire on storage.objects;
create policy documents_fichiers_lire on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = objects.name and d.statut = 'disponible'));     -- la RLS de documents s'applique

-- Fil des documents et effacement de nuit : versions de v2_documents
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

-- Pannes du lundi : version de v2_rappels
drop function public.pannes_du_matin();
create function public.pannes_du_matin() returns table (mails_en_echec int, incidents int)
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
           where j.created_at > pg_catalog.now() - interval '7 days');
end
$$;
comment on function public.pannes_du_matin() is
  'Admins et clé de service : mails rapides abandonnés et incidents des tâches planifiées sur 7 jours.';
revoke all on function public.pannes_du_matin() from public, anon, authenticated, service_role;
grant execute on function public.pannes_du_matin() to service_role;
grant execute on function public.pannes_du_matin() to authenticated;

drop function public.trancher_envoi_mail(uuid, boolean);
drop function public.noter_envoi_mail(uuid, text, text, boolean, text);
drop function private.emails_apres();
drop function private.emails_avant();

-- 3. Tables --------------------------------------------------------------------------------------------------

drop table public.signatures_mails;
drop table public.modeles_mails;

do $$
declare
  v_objets text;
begin
  -- Objets qui dépendent encore des colonnes retirées (clés étrangères, contraintes et index de la migration mis à part)
  select pg_catalog.string_agg(distinct pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid), ', ')
    into v_objets
    from pg_catalog.pg_depend d
    join pg_catalog.pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.deptype in ('n', 'a')
     and ((d.refobjid = 'public.documents'::pg_catalog.regclass and a.attname in ('email_id', 'fiche_id', 'fiche_version'))
          or (d.refobjid = 'public.emails'::pg_catalog.regclass and a.attname in ('pieces_noms', 'simule', 'reference_microsoft')))
     and not (d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass
              and d.objid in (select c.oid from pg_catalog.pg_constraint c
                               where c.conrelid = 'public.documents'::pg_catalog.regclass
                                 and c.conname in ('documents_email_id_fkey', 'documents_fiche_id_fkey', 'documents_fiche_version_check')))
     and not (d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.objid in (pg_catalog.to_regclass('public.documents_email_id_idx'), pg_catalog.to_regclass('public.documents_fiche_id_idx')))
     and d.classid <> 'pg_catalog.pg_attrdef'::pg_catalog.regclass;
  if v_objets is not null then
    raise exception 'annulation_mails refusée : des objets se servent des colonnes des mails (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;
end $$;

alter table public.documents drop column fiche_version, drop column fiche_id, drop column email_id;

alter table public.emails drop constraint emails_pieces_check;
alter table public.emails drop constraint emails_adresses_check;
alter table public.emails drop constraint emails_statut_check;
alter table public.emails add constraint emails_statut_check check (statut in ('en_cours', 'envoye', 'echec'));
alter table public.emails drop column reference_microsoft, drop column simule, drop column pieces_noms;
comment on table public.emails is 'Mails envoyés aux clients depuis la boîte Outlook du chargé.';
comment on column public.emails.statut is null;

-- Droits de table du squelette (revoke all retire aussi les droits de colonne)
revoke all on public.emails from authenticated, service_role;
grant all on public.emails to authenticated, service_role;
revoke update, delete on public.emails from authenticated;

-- 4. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('policy %s', policyname) as objet from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'emails'
      union all
      select pg_catalog.format('policy absente %s', p)
        from pg_catalog.unnest(array['public.documents_deposer', 'storage.documents_fichiers_lire']) as p
       where not exists (select 1 from pg_catalog.pg_policies l
                          where l.schemaname = pg_catalog.split_part(p, '.', 1) and l.policyname = pg_catalog.split_part(p, '.', 2))
      union all
      select pg_catalog.format('trigger %s', tgname) from pg_catalog.pg_trigger where tgrelid = 'public.emails'::pg_catalog.regclass and not tgisinternal
      union all
      select pg_catalog.format('fonction %s', f)
        from pg_catalog.unnest(array['public.noter_envoi_mail(uuid, text, text, boolean, text)', 'public.trancher_envoi_mail(uuid, boolean)',
                                     'private.emails_avant()', 'private.emails_apres()']) as f
       where pg_catalog.to_regprocedure(f) is not null
      union all
      select pg_catalog.format('table %s', t) from pg_catalog.unnest(array['public.modeles_mails', 'public.signatures_mails']) as t
       where pg_catalog.to_regclass(t) is not null
      union all
      select 'emails sans RLS' where not (select relrowsecurity from pg_catalog.pg_class where oid = 'public.emails'::pg_catalog.regclass)
      union all
      select pg_catalog.format('colonne %s.%s', attrelid::pg_catalog.regclass, attname) from pg_catalog.pg_attribute
       where not attisdropped and ((attrelid = 'public.documents'::pg_catalog.regclass and attname in ('email_id', 'fiche_id', 'fiche_version'))
             or (attrelid = 'public.emails'::pg_catalog.regclass and attname in ('pieces_noms', 'simule', 'reference_microsoft')))
    ) as x;
  if v_restes is not null then
    raise exception 'annulation_mails annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
