-- Annulation de la migration v2_documents (documents, sprint 5). À appliquer par apply_migration sous le nom
-- annulation_documents. Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend sa version
-- de production (git mv, voir le README de ce dossier, section 20).
--
-- Quand s'en servir : les documents posent un problème en production (dépôt ou enregistrement qui échoue, droits faux) et
-- aucune migration corrective ne peut passer à temps. Elle passe après annulation_mails, et avant
-- annulation_fil_notifications (le trigger a_client de documents se sert de sa fonction) ; jouée seule, elle laisse en
-- place tout le reste du suivi. Avant ou après annulation_planification : elle remet private.cron_menage dans sa version d'avant si elle existe encore. Elle remet aussi
-- private.operations_avant dans sa version de v2_operations : plus rien n'empêche de se nommer soi-même référent chez le
-- client d'un collègue, ce qui n'ouvre plus aucun document.
--
-- Prérequis :
--   - la migration v2_documents appliquée ;
--   - une version de l'application sans documents (SUIVI_ACTIF éteint et redéployé) : sinon la liste des documents reste
--     vide et tout dépôt échoue (42501).
--
-- Ce qui est perdu : aucune donnée. Les lignes et les fichiers restent, mais ne se lisent plus par l'application (RLS sans
-- policy, comme avant la migration ; bucket privé sans policy). Le bucket documents reste en place : une suppression en SQL
-- y est interdite par la plateforme, et la migration réappliquée le retrouve. Dans le fil, « document rétabli » devient
-- « document ajouté », avec retabli = true dans ses données. Un document de plus de 25 Mo reste, mais plus aucun ne se crée.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si v2_mails est encore appliquée (annulation_mails passe avant) ;
--   - si des documents sont à la corbeille : ils redeviendraient des documents comme les autres. Les reprendre, ou les
--     effacer, d'abord ;
--   - si une fonction de public ou de private, autre que celles que ce script remplace ou supprime, cite dans son corps une
--     fonction qu'il supprime, ou si un trigger d'une autre table s'en sert (migration plus récente) ;
--   - si un objet dépend des colonnes supprime_le ou supprime_par (index, contrainte, vue, policy...), en dehors de ceux de
--     la migration ;
--   - si une colonne, un domaine ou un type composite stocke une ligne entière de documents : supprimer une colonne la
--     ferait disparaître de ces valeurs sans erreur.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma, une policy ajoutée à la main sur storage.objects pour ce bucket,
--   un appel extérieur.
--
-- Application (README, sections 3 et 20) : apply_migration, nom annulation_documents, texte de ce fichier à l'identique, en
-- rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/ sous la version donnée par
-- la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; les drop policy de postgres verrouillent aussi
-- auth, storage et realtime (supautils 3.4.0) ; alter table et drop trigger verrouillent un instant documents et activites.
-- Heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_objets text;
  v_nb bigint;
begin
  if pg_catalog.to_regprocedure('public.confirmer_document(uuid, text, text, boolean)') is null
     or not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = 'documents_lire') then
    raise exception 'annulation_documents refusée : public.confirmer_document ou la policy documents_lire n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('public.noter_envoi_mail(uuid, text, text, boolean, text)') is not null then
    raise exception 'annulation_documents refusée : v2_mails est encore appliquée. Appliquer annulation_mails d''abord. Rien n''a été changé.';
  end if;

  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(confirmer_document|documents_a_purger|purger_documents|documents_avant|documents_apres)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('public.confirmer_document(uuid, text, text, boolean)'),
           pg_catalog.to_regprocedure('public.documents_a_purger(int)'), pg_catalog.to_regprocedure('public.purger_documents(uuid[])'),
           pg_catalog.to_regprocedure('private.documents_avant()'), pg_catalog.to_regprocedure('private.documents_apres()'),
           pg_catalog.to_regprocedure('private.cron_menage()')]) as f(oid)
                        where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_documents refusée : des fonctions se servent des documents (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname), ', '
                               order by pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname))
    into v_objets
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgfoid in (pg_catalog.to_regprocedure('private.documents_avant()'), pg_catalog.to_regprocedure('private.documents_apres()'))
     and (t.tgrelid, t.tgname) not in (('public.documents'::pg_catalog.regclass, 'b_documents_avant'),
                                       ('public.documents'::pg_catalog.regclass, 'c_documents_apres'));
  if v_objets is not null then
    raise exception 'annulation_documents refusée : des triggers se servent des fonctions des documents (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  -- Valeurs qui stockent une ligne entière de documents (voir annulation_compromis_prevu)
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t where t.oid = 'public.documents'::pg_catalog.regtype
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_objets
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0
     and a.attrelid <> 'public.documents'::pg_catalog.regclass;
  if v_objets is not null then
    raise exception 'annulation_documents refusée : des colonnes stockent des lignes entières de documents (%), qui perdraient des colonnes sans erreur. Les examiner d''abord. Rien n''a été changé.', v_objets;
  end if;

  -- Corbeille : verrou posé avant de compter, pour qu'aucune suppression validée pendant l'annulation ne se perde
  lock table public.documents in share row exclusive mode;
  select pg_catalog.count(*) into v_nb from public.documents where supprime_le is not null;
  if v_nb > 0 then
    raise exception 'annulation_documents refusée : % document(s) à la corbeille redeviendraient visibles plus tard. Les reprendre (update public.documents set supprime_le = null) ou les effacer d''abord (README, section 20). Rien n''a été changé.', v_nb;
  end if;
end $$;

-- 2. Droits, triggers et fonctions ---------------------------------------------------------------------------

drop policy documents_fichiers_deposer on storage.objects;
drop policy documents_fichiers_lire on storage.objects;
drop policy documents_modifier on public.documents;
drop policy documents_deposer on public.documents;
drop policy documents_lire on public.documents;
drop trigger c_documents_apres on public.documents;
drop trigger b_documents_avant on public.documents;
drop trigger a_client on public.documents;

-- capsul-menage : version de v2_planification (si annulation_planification n'est pas déjà passée)
do $$
begin
  if pg_catalog.to_regprocedure('private.cron_menage()') is null then
    return;
  end if;
  execute $f$
create or replace function private.cron_menage() returns void
language plpgsql security definer set search_path = '' as $q$
begin
  delete from public.notifications where lue_le < pg_catalog.now() - interval '90 days';
  delete from private.journal_erreurs where created_at < pg_catalog.now() - interval '90 days';
  delete from private.journal_cron where created_at < pg_catalog.now() - interval '90 days';
  delete from private.appels_planifies where created_at < pg_catalog.now() - interval '7 days';
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    delete from cron.job_run_details where end_time < pg_catalog.now() - interval '30 days';
  end if;
end
$q$;
comment on function private.cron_menage() is
  'Tâche capsul-menage : notifications lues et journaux de plus de 90 jours, appels de plus de 7 jours, historique pg_cron de plus de 30 jours.';
$f$;
end $$;

-- Référent d'une opération : version de v2_operations, sans la garde des pièces confidentielles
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
  return new;
end
$$;
comment on function private.operations_avant() is
  'Trigger b_operations_avant : étape et statut, date de clôture, motif réservé à la reprise, client changé par un admin, référent actif et protégé.';

drop function public.purger_documents(uuid[]);
drop function public.documents_a_purger(int);
drop function public.confirmer_document(uuid, text, text, boolean);
drop function private.documents_apres();
drop function private.documents_avant();

-- 3. Table ---------------------------------------------------------------------------------------------------

alter table public.documents drop constraint documents_corbeille_check;
alter table public.documents drop constraint documents_storage_path_check;
drop index public.documents_supprime_par_idx;

do $$
declare
  v_objets text;
  v_nb bigint;
begin
  -- Objets qui dépendent encore des deux colonnes (la clé étrangère vers users part avec sa colonne)
  select pg_catalog.string_agg(distinct pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid), ', ')
    into v_objets
    from pg_catalog.pg_depend d
    join pg_catalog.pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = 'public.documents'::pg_catalog.regclass
     and a.attname in ('supprime_le', 'supprime_par') and d.deptype in ('n', 'a')
     and not (d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass
              and d.objid = (select c.oid from pg_catalog.pg_constraint c
                              where c.conrelid = 'public.documents'::pg_catalog.regclass and c.conname = 'documents_supprime_par_fkey'));
  if v_objets is not null then
    raise exception 'annulation_documents refusée : des objets se servent des colonnes de la corbeille (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  alter table public.documents drop column supprime_par, drop column supprime_le;

  -- 25 Mo de nouveau ; les documents plus lourds déjà là sont tolérés (contrainte non validée)
  alter table public.documents drop constraint documents_taille_octets_check;
  select pg_catalog.count(*) into v_nb from public.documents where taille_octets > 26214400;
  if v_nb > 0 then
    alter table public.documents add constraint documents_taille_octets_check check (taille_octets between 1 and 26214400) not valid;
    raise notice 'annulation_documents : % document(s) de plus de 25 Mo gardés (contrainte non validée).', v_nb;
  else
    alter table public.documents add constraint documents_taille_octets_check check (taille_octets between 1 and 26214400);
  end if;
end $$;

update public.activites set evenement = 'document_ajoute', donnees = donnees || '{"retabli": true}'
 where evenement = 'document_retabli';
alter table public.activites drop constraint activites_evenement_check;
alter table public.activites add constraint activites_evenement_check check (evenement in ('client_cree', 'statut_client',
  'client_charge', 'operation_creee', 'etape', 'statut', 'charge', 'modification', 'membre_ajoute', 'membre_retire',
  'partenaire_ajoute', 'tache_creee', 'document_ajoute', 'document_supprime', 'email_envoye', 'fiche_liee', 'import_notion'));

-- Droits de table du squelette (revoke all retire aussi les droits de colonne)
revoke all on table public.documents from authenticated;
grant all on table public.documents to authenticated;
revoke update on public.documents from authenticated;
grant update (nom, categorie, operation_id, activite_id, confidentiel) on public.documents to authenticated;

-- 4. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('policy %s', policyname) as objet from pg_catalog.pg_policies
       where (schemaname = 'public' and tablename = 'documents') or (schemaname = 'storage' and policyname like 'documents\_fichiers%')
      union all
      select pg_catalog.format('trigger %s', tgname) from pg_catalog.pg_trigger
       where tgrelid = 'public.documents'::pg_catalog.regclass and not tgisinternal
      union all
      select pg_catalog.format('fonction %s', f)
        from pg_catalog.unnest(array['public.confirmer_document(uuid, text, text, boolean)', 'public.documents_a_purger(int)',
                                     'public.purger_documents(uuid[])', 'private.documents_avant()', 'private.documents_apres()']) as f
       where pg_catalog.to_regprocedure(f) is not null
      union all
      select 'documents sans RLS' where not (select relrowsecurity from pg_catalog.pg_class where oid = 'public.documents'::pg_catalog.regclass)
      union all
      select pg_catalog.format('colonne %s', attname) from pg_catalog.pg_attribute
       where attrelid = 'public.documents'::pg_catalog.regclass and attname in ('supprime_le', 'supprime_par') and not attisdropped
    ) as x;
  if v_restes is not null then
    raise exception 'annulation_documents annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
