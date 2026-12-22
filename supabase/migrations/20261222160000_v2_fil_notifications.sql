-- Fil, mentions et notifications (sprint 3, spécification docs/v2/phase-1.md, sections 2.5, 2.6, 4, 6 et 7 ;
-- calendrier 2.9 ; plan validé par Alvin le 22 décembre 2026).
--
-- Objet :
--   1. private.notifier() : seul point d'insertion des notifications. Seuls les comptes actifs autres que
--      l'appelant en reçoivent ; la clé de déduplication de chaque producteur rend tout appel rejouable sans
--      doublon ; une erreur est notée dans private.journal_erreurs et ne fait jamais échouer l'écriture qui l'a
--      produite ;
--   2. commentaires du fil :
--      - chacun commente ce qu'il voit (policy activites_commenter). L'auteur et l'heure sont posés par la base,
--        jamais par le téléphone ; un commentaire vide est refusé (commentaire_vide) ;
--      - mentions : les jetons <@uuid> du texte sont relevés dans mentions, en ne gardant que les comptes actifs
--        autres que l'auteur ;
--      - seul l'auteur modifie son commentaire (texte seulement, « modifié » posé par la base) ou le retire :
--        texte et mentions effacés en base, « message supprimé » à l'écran. Un commentaire retiré ne se modifie
--        plus (commentaire_retire) ;
--      - l'opération donne le client (trigger a_client, private.client_de_operation, prévue aussi pour les tâches,
--        les documents et les mails aux sprints 4 et 5) ;
--   3. notifications écrites par la base :
--      - mention : la personne mentionnée, avec mail rapide. Une mention ajoutée en modifiant un commentaire ne
--        prévient que la nouvelle personne ;
--      - commentaire sur une opération : ses intervenants, sauf l'auteur et les mentionnés ; commentaire sur le
--        client lui-même : son chargé. Sans mail ;
--      - étape ou statut changé par un autre : le référent et la déco (c_operations_apres). Sans mail ;
--      - quelqu'un rejoint l'opération : le référent (c_membres_apres), pas pour la déco ajoutée d'office à la
--        création. Sans mail ;
--      - un commentaire retiré efface ses notifications encore non lues : aucun mail ne part pour un message
--        supprimé.
--      Rien de tout cela pendant la reprise ni pendant la copie vers la production (capsul.reprise) ;
--   4. chacun ne lit que ses notifications et ne fait que les marquer lues : heure posée par la base, une
--      notification lue le reste ;
--   5. temps réel : notifications et activites rejoignent la publication supabase_realtime (la RLS de l'abonné
--      s'applique à chaque ligne envoyée) ;
--   6. mails rapides (route /api/cron/notifications, clé de service seulement) : reserver_notifications_email
--      réserve pour 10 minutes, sans bloquer un appel simultané, tout ce qu'attendent les destinataires dont une
--      notification rapide n'est pas lue depuis 5 minutes ; marquer_notifications_email note l'envoi, ou l'échec
--      (verrou levé, nouvel essai au passage suivant, 5 échecs au plus).
-- Hors de cette migration : tâches planifiées (pg_cron, pg_net, Vault, capsul-controle, etat_planification :
-- v2_planification) ; « En faire une tâche », rappels et résumé du matin (sprint 4) ; photos du point chantier
-- (sprint 5).
--
-- Effet sur l'application en service : aucun. Le fil et les notifications ne servent qu'aux écrans du suivi,
-- derrière SUIVI_ACTIF, et les tables du suivi sont vides en production. Les fonctions c_operations_apres et
-- c_membres_apres sont remplacées par leur version précédente complétée (notifications ajoutées à la fin, le reste
-- à l'identique).
--
-- Prérequis : v2_operations et v2_compromis_prevu. À appliquer dans une seule transaction (apply_migration le
-- fait). Bornes en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la
-- migration. Les create policy de postgres verrouillent aussi auth, storage et realtime (supautils 3.4.0) ;
-- create trigger verrouille un instant activites et notifications ; alter publication verrouille un instant les
-- deux tables. En cas d'attente, la migration s'annule sans rien changer et se relance. Appliquer en heure creuse.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_fil_notifications.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis : les fonctions de v2_operations et la colonne de v2_compromis_prevu (c_operations_apres la suit)

do $$
begin
  if pg_catalog.to_regprocedure('private.operations_apres()') is null
     or pg_catalog.to_regprocedure('private.membres_apres()') is null
     or pg_catalog.to_regprocedure('private.ecrire_evenement(uuid, uuid, text, jsonb)') is null
     or not exists (select 1 from pg_catalog.pg_attribute a
                     where a.attrelid = 'public.operations'::pg_catalog.regclass and a.attname = 'date_compromis_prevue'
                       and not a.attisdropped) then
    raise exception 'v2_fil_notifications annulée : prérequis absents (v2_operations et v2_compromis_prevu). Rien n''a été changé.';
  end if;
end $$;

-- 1. Notifications : seul point d'insertion ----------------------------------------------------------------

-- p_cle identifie l'événement chez son producteur ; la clé de déduplication est p_cle suivie du destinataire.
-- Ne lève jamais : une erreur (lien refusé, type inconnu...) est notée dans private.journal_erreurs.
create or replace function private.notifier(p_dest uuid[], p_type text, p_client uuid, p_op uuid, p_tache uuid,
  p_activite bigint, p_donnees jsonb, p_lien text, p_mode text, p_cle text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() then
    return;
  end if;
  insert into public.notifications (destinataire_id, type, client_id, operation_id, tache_id, activite_id,
                                    donnees, lien, email_mode, cle_dedup)
  select t.d, p_type, p_client, p_op, p_tache, p_activite, coalesce(p_donnees, '{}'), p_lien,
         coalesce(p_mode, 'aucun'), p_cle || ':' || t.d
    from (select distinct u.d from pg_catalog.unnest(p_dest) as u(d) where u.d is not null) as t
    join public.users us on us.id = t.d and us.actif
   where t.d is distinct from auth.uid()
  on conflict (cle_dedup) do nothing;
exception when others then
  begin
    insert into private.journal_erreurs (source, message, contexte)
    values ('notifier', sqlerrm, pg_catalog.jsonb_build_object('etat', sqlstate, 'type', p_type, 'cle', p_cle,
                                                               'client', p_client, 'operation', p_op));
  exception when others then
    null;   -- le journal lui-même en échec : la notification est perdue, l'écriture qui l'a produite passe
  end;
end
$$;
comment on function private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text) is
  'Seul point d''insertion des notifications : comptes actifs autres que l''appelant, sans doublon, ne lève jamais.';

-- 2. Commentaires (gardes, before) ---------------------------------------------------------------------------

-- Comptes mentionnés dans un texte : jetons <@uuid>, comptes actifs seulement, sans l'auteur, triés, sans doublon.
create or replace function private.mentions_de(p_contenu text, p_auteur uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(distinct x.id order by x.id), '{}')
    from (select (r.m[1])::uuid as id
            from pg_catalog.regexp_matches(coalesce(p_contenu, ''),
                   '<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>', 'g') as r(m)) as x
   where x.id is distinct from p_auteur and private.compte_actif(x.id)
$$;
comment on function private.mentions_de(text, uuid) is
  'Comptes actifs mentionnés par un texte (jetons <@uuid>), sans l''auteur. Appelée par b_activites_avant.';

-- Le client d'une ligne rattachée à une opération est celui de l'opération (a_client : avant les autres triggers
-- before, qui se déclenchent par ordre alphabétique). Une opération inconnue laisse la valeur reçue : la clé
-- étrangère la refuse ensuite.
create or replace function private.client_de_operation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
begin
  if new.operation_id is not null then
    select o.client_id into v_client from public.operations o where o.id = new.operation_id;
    if found then
      new.client_id := v_client;
    end if;
  end if;
  return new;
end
$$;
comment on function private.client_de_operation() is
  'Trigger a_client : le client d''une ligne rattachée à une opération est celui de l''opération.';

-- Commentaires : auteur, heure et mentions posés par la base ; modification du texte seulement, par l'auteur
-- (droits de colonnes et policy) ; retrait qui efface le texte. Pendant la reprise et la copie vers la
-- production, les lignes sont écrites telles quelles. Les événements ne viennent que des triggers c_.
create or replace function private.activites_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_at := pg_catalog.now();
    new.modifie_le := null;
    new.supprime_le := null;
    if new.type <> 'commentaire' then
      new.mentions := '{}';
      return new;
    end if;
    if (select auth.uid()) is not null then
      new.auteur_id := (select auth.uid());
    end if;
    if new.contenu is null or new.contenu !~ '\S' then
      raise exception 'commentaire_vide';
    end if;
    new.donnees := '{}';
    new.mentions := private.mentions_de(new.contenu, new.auteur_id);
    return new;
  end if;

  -- Modification : l'auteur et l'heure de création ne changent jamais
  new.created_at := old.created_at;
  new.auteur_id := old.auteur_id;
  if new.type <> 'commentaire' then
    return new;
  end if;
  if old.supprime_le is not null then
    if new.contenu is not null or new.supprime_le is distinct from old.supprime_le then
      raise exception 'commentaire_retire';
    end if;
    new.mentions := '{}';
    return new;
  end if;
  if new.supprime_le is not null then
    new.supprime_le := pg_catalog.now();
    new.contenu := null;
    new.mentions := '{}';
    return new;
  end if;
  if new.contenu is distinct from old.contenu then
    if new.contenu is null or new.contenu !~ '\S' then
      raise exception 'commentaire_vide';
    end if;
    new.mentions := private.mentions_de(new.contenu, new.auteur_id);
    if current_user = 'authenticated' then   -- modification depuis l'application : « modifié »
      new.modifie_le := pg_catalog.now();
    end if;
  end if;
  return new;
end
$$;
comment on function private.activites_avant() is
  'Trigger b_activites_avant : auteur, heure et mentions des commentaires posés par la base ; modification et retrait.';

create trigger a_client before insert or update of operation_id on public.activites
  for each row execute function private.client_de_operation();
create trigger b_activites_avant before insert or update on public.activites
  for each row execute function private.activites_avant();

-- 3. Notifications des commentaires (effets, after) ----------------------------------------------------------

create or replace function private.activites_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_lien text;
  v_nouvelles uuid[];
  v_dest uuid[];
begin
  if private.en_reprise() then
    return null;
  end if;
  -- Retrait : les notifications encore non lues de ce commentaire disparaissent, aucun mail ne part
  if new.supprime_le is not null then
    if tg_op = 'UPDATE' and old.supprime_le is null then
      delete from public.notifications n
       where n.activite_id = new.id and n.lue_le is null and n.email_envoye_le is null;
    end if;
    return null;
  end if;

  v_lien := case when new.operation_id is not null then '/operations/' || new.operation_id
                 else '/clients/' || new.client_id end || '?activite=' || new.id;

  -- Mentions : à l'insertion, toutes ; en modification, seulement les nouvelles. La clé (mention, commentaire,
  -- personne) empêche de prévenir deux fois la même personne pour le même commentaire.
  if tg_op = 'INSERT' then
    v_nouvelles := new.mentions;
  else
    select pg_catalog.array_agg(m.id) into v_nouvelles
      from pg_catalog.unnest(new.mentions) as m(id)
     where not (m.id = any (old.mentions));
  end if;
  if coalesce(pg_catalog.cardinality(v_nouvelles), 0) > 0 then
    perform private.notifier(v_nouvelles, 'mention', new.client_id, new.operation_id, null, new.id,
      pg_catalog.jsonb_build_object('auteur', new.auteur_id), v_lien, 'rapide', 'mention:' || new.id);
  end if;
  if tg_op = 'UPDATE' then
    return null;
  end if;

  -- Commentaire : les intervenants de l'opération, ou le chargé du client, sauf l'auteur et les mentionnés
  if new.operation_id is not null then
    select pg_catalog.array_agg(m.user_id) into v_dest
      from public.operation_membres m
     where m.operation_id = new.operation_id
       and m.user_id is distinct from new.auteur_id
       and not (m.user_id = any (new.mentions));
  else
    select pg_catalog.array_agg(c.charge_id) into v_dest
      from public.clients c
     where c.id = new.client_id and c.charge_id is not null
       and c.charge_id is distinct from new.auteur_id
       and not (c.charge_id = any (new.mentions));
  end if;
  if v_dest is not null then
    perform private.notifier(v_dest, 'commentaire', new.client_id, new.operation_id, null, new.id,
      pg_catalog.jsonb_build_object('auteur', new.auteur_id), v_lien, 'aucun', 'commentaire:' || new.id);
  end if;
  return null;
end
$$;
comment on function private.activites_apres() is
  'Trigger c_activites_apres : notifications des commentaires (mentions, intervenants ou chargé du client).';

create trigger c_activites_apres after insert or update on public.activites
  for each row when (new.type = 'commentaire')
  execute function private.activites_apres();

-- 4. Notifications lues --------------------------------------------------------------------------------------

-- Depuis l'application, une notification se marque lue à l'heure de la base et le reste.
create or replace function private.notifications_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.lue_le := case when old.lue_le is not null then old.lue_le
                       when new.lue_le is not null then pg_catalog.now() end;
  end if;
  return new;
end
$$;
comment on function private.notifications_avant() is
  'Trigger b_notifications_avant : lue_le posée par la base depuis l''application, et définitive.';

create trigger b_notifications_avant before update on public.notifications
  for each row execute function private.notifications_avant();

-- 5. Notifications des opérations : étape ou statut, quelqu'un rejoint ---------------------------------------

-- Version de v2_compromis_prevu, à l'identique, plus l'étape 5 (notification « etape »).
create or replace function private.operations_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_deco uuid;
  v_modifs jsonb;
begin
  -- 1. Le référent est toujours intervenant « charge » ; l'ancien passe « suivi » (avant l'insertion, pour
  --    l'index unique) et ses tâches « chargé » ouvertes passent au nouveau. Aussi pendant la reprise.
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id then
    update public.operation_membres set role = 'suivi'
     where operation_id = new.id and user_id = old.charge_id and role = 'charge';
    if new.charge_id is not null then
      update public.taches set assigne_id = new.charge_id
       where operation_id = new.id and role_cible = 'charge' and statut = 'a_faire' and assigne_id = old.charge_id;
    end if;
  end if;
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id) then
    insert into public.operation_membres (operation_id, user_id, role)
    values (new.id, new.charge_id, 'charge')
    on conflict (operation_id, user_id) do update set role = 'charge';
  end if;

  -- 2. Reprise : ni déco ajoutée d'office, ni événement
  if private.en_reprise() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- 3. Déco par défaut : le seul compte actif de fonction deco, pour une opération locative ou RP
    if new.nature in ('locatif', 'rp') then
      select (pg_catalog.array_agg(u.id))[1] into v_deco
        from public.users u
       where u.actif and 'deco' = any (u.fonctions)
      having pg_catalog.count(*) = 1;
      if v_deco is not null and v_deco is distinct from new.charge_id then
        insert into public.operation_membres (operation_id, user_id, role)
        values (new.id, v_deco, 'deco')
        on conflict (operation_id, user_id) do nothing;
      end if;
    end if;
    -- 4. Événement de création
    perform private.ecrire_evenement(new.client_id, new.id, 'operation_creee',
      pg_catalog.jsonb_build_object('etape', new.etape, 'statut', new.statut, 'charge', new.charge_id));
    return null;
  end if;

  -- 4. Événements : étape, statut (avec le motif), référent, puis une seule ligne pour le reste
  if new.etape is distinct from old.etape then
    perform private.ecrire_evenement(new.client_id, new.id, 'etape',
      pg_catalog.jsonb_build_object('etape', pg_catalog.jsonb_build_array(old.etape, new.etape)));
  end if;
  if new.statut is distinct from old.statut then
    perform private.ecrire_evenement(new.client_id, new.id, 'statut',
      pg_catalog.jsonb_build_object('statut', pg_catalog.jsonb_build_array(old.statut, new.statut),
                                    'motif', new.motif_abandon));
  end if;
  if new.charge_id is distinct from old.charge_id then
    perform private.ecrire_evenement(new.client_id, new.id, 'charge',
      pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(old.charge_id, new.charge_id)));
  end if;
  select pg_catalog.jsonb_object_agg(n.key, pg_catalog.jsonb_build_array(o.value, n.value))
    into v_modifs
    from pg_catalog.jsonb_each(pg_catalog.to_jsonb(new)) as n
    join pg_catalog.jsonb_each(pg_catalog.to_jsonb(old)) as o on o.key = n.key
   where n.key = any (array[
           'client_id', 'fiche_id', 'adresse', 'ville_id', 'ville_autre', 'type_bien', 'nature', 'exploitations',
           'projet_supp', 'financement_mode',
           'date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret',
           'date_acte_prevue', 'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux',
           'date_livraison_prevue', 'date_livraison', 'date_revente',
           'prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures',
           'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier', 'montant_pret',
           'prix_revente'])
     and n.value is distinct from o.value;
  if v_modifs is not null then
    perform private.ecrire_evenement(new.client_id, new.id, 'modification', v_modifs);
  end if;

  -- 5. Étape ou statut changé : le référent et la déco sont prévenus (notifier écarte l'auteur du changement).
  --    Une notification par enregistrement et par personne, même si l'étape et le statut changent ensemble : la
  --    clé reprend l'identifiant du dernier événement que cet enregistrement vient d'écrire (currval, propre à la
  --    session), unique pour chaque changement.
  if new.etape is distinct from old.etape or new.statut is distinct from old.statut then
    perform private.notifier(
      array[new.charge_id] || array(select m.user_id from public.operation_membres m
                                     where m.operation_id = new.id and m.role = 'deco'),
      'etape', new.client_id, new.id, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'auteur', auth.uid(),
        'etape', case when new.etape is distinct from old.etape
                      then pg_catalog.jsonb_build_array(old.etape, new.etape) end,
        'statut', case when new.statut is distinct from old.statut
                       then pg_catalog.jsonb_build_array(old.statut, new.statut) end,
        'motif', case when new.statut is distinct from old.statut then new.motif_abandon end)),
      '/operations/' || new.id, 'aucun', 'etape:' || pg_catalog.currval('public.activites_id_seq'));
  end if;
  return null;
end
$$;
comment on function private.operations_apres() is
  'Trigger c_operations_apres : référent intervenant charge, déco par défaut, événements, notification d''étape (sans tâche avant le sprint 4).';

-- Version de v2_operations, à l'identique, plus la notification « rejoint ».
create or replace function private.membres_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_referent uuid;
begin
  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Le référent est posé par c_operations_apres : son ajout automatique n'écrit rien
    if new.role = 'charge' then
      return null;
    end if;
    select o.client_id, o.charge_id into v_client, v_referent from public.operations o where o.id = new.operation_id;
    if v_client is not null then
      perform private.ecrire_evenement(v_client, new.operation_id, 'membre_ajoute',
        pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role));
      -- Quelqu'un rejoint l'opération (ou y est ajouté) : le référent est prévenu. Pas pour la déco ajoutée
      -- d'office à la création de l'opération (ajout fait par un trigger). Clé : l'événement membre_ajoute qui
      -- vient d'être écrit (currval, propre à la session).
      if pg_catalog.pg_trigger_depth() = 1 then
        perform private.notifier(array[v_referent], 'rejoint', v_client, new.operation_id, null, null,
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role,
                                                                     'auteur', auth.uid())),
          '/operations/' || new.operation_id, 'aucun', 'rejoint:' || pg_catalog.currval('public.activites_id_seq'));
      end if;
    end if;
  else
    select o.client_id into v_client from public.operations o where o.id = old.operation_id;
    if v_client is not null then   -- opération disparue : rien à écrire
      perform private.ecrire_evenement(v_client, old.operation_id, 'membre_retire',
        pg_catalog.jsonb_build_object('user_id', old.user_id, 'role', old.role));
    end if;
  end if;
  return null;
end
$$;
comment on function private.membres_apres() is
  'Trigger c_membres_apres : événements membre_ajoute et membre_retire (pas pour le référent posé par trigger), notification rejoint au référent.';

-- 6. Droits (option 2, section 7) ----------------------------------------------------------------------------

-- Commenter ce qu'on voit ; modifier ou retirer ses propres commentaires (texte et retrait seulement).
create policy activites_commenter on public.activites for insert to authenticated
  with check (type = 'commentaire' and auteur_id = (select auth.uid()) and private.peut_voir_client(client_id));
create policy activites_mes_commentaires on public.activites for update to authenticated
  using (type = 'commentaire' and auteur_id = (select auth.uid()) and supprime_le is null
         and (select private.est_membre_actif()))
  with check (auteur_id = (select auth.uid()));
-- Colonnes : les autres (heure, mentions, données, modifié) sont posées par la base.
revoke insert, update on public.activites from authenticated;
grant insert (client_id, operation_id, type, auteur_id, contenu) on public.activites to authenticated;
grant update (contenu, supprime_le) on public.activites to authenticated;

-- Notifications : chacun les siennes, en lecture, et ne fait que les marquer lues (droit de colonne lue_le, posé
-- par v2_squelette, réaffirmé ici quelle que soit l'image).
create policy notifications_lire on public.notifications for select to authenticated
  using (destinataire_id = (select auth.uid()) and (select private.est_membre_actif()));
create policy notifications_marquer_lue on public.notifications for update to authenticated
  using (destinataire_id = (select auth.uid()) and (select private.est_membre_actif()))
  with check (destinataire_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from authenticated;
grant update (lue_le) on public.notifications to authenticated;

-- 7. Temps réel ----------------------------------------------------------------------------------------------

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    raise exception 'v2_fil_notifications annulée : la publication supabase_realtime n''existe pas. Rien n''a été changé.';
  end if;
  foreach v_table in array array['notifications', 'activites'] loop
    if not exists (select 1 from pg_catalog.pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
      execute pg_catalog.format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;

-- 8. Mails rapides (route serveur, clé de service) ---------------------------------------------------------

-- Réserve, pour 10 minutes, toutes les notifications rapides en attente des destinataires (comptes actifs) dont
-- au moins une attend depuis plus de 5 minutes, p_limite destinataires au plus (20 par défaut) : un seul mail par
-- personne regroupe tout. Deux appels simultanés ne réservent jamais la même ligne (skip locked). La plage horaire
-- (7 h à 20 h à Paris) est vérifiée par la tâche planifiée et par la route.
create or replace function public.reserver_notifications_email(p_limite int)
returns table (id bigint, destinataire_id uuid, email text, nom text, type text, client_id uuid, client_nom text,
               operation_id uuid, operation_adresse text, donnees jsonb, lien text, created_at timestamptz)
language sql security invoker set search_path = '' as $$
  with destinataires as (
    select n.destinataire_id
      from public.notifications n
      join public.users u on u.id = n.destinataire_id and u.actif
     where n.email_mode = 'rapide' and n.lue_le is null and n.email_envoye_le is null and n.email_tentatives < 5
       and (n.email_verrou_jusqua is null or n.email_verrou_jusqua < pg_catalog.now())
       and n.created_at <= pg_catalog.now() - interval '5 minutes'
     group by n.destinataire_id
     order by pg_catalog.min(n.created_at), n.destinataire_id
     limit greatest(coalesce(p_limite, 20), 1)
  ), reservees as (
    update public.notifications n
       set email_verrou_jusqua = pg_catalog.now() + interval '10 minutes'
     where n.id in (select x.id
                      from public.notifications x
                     where x.destinataire_id in (select d.destinataire_id from destinataires d)
                       and x.email_mode = 'rapide' and x.lue_le is null and x.email_envoye_le is null
                       and x.email_tentatives < 5
                       and (x.email_verrou_jusqua is null or x.email_verrou_jusqua < pg_catalog.now())
                       for update skip locked)
    returning n.id, n.destinataire_id, n.type, n.client_id, n.operation_id, n.donnees, n.lien, n.created_at
  )
  select r.id, r.destinataire_id, u.email, u.full_name, r.type, r.client_id, c.nom, r.operation_id, o.adresse,
         r.donnees, r.lien, r.created_at
    from reservees r
    join public.users u on u.id = r.destinataire_id
    left join public.clients c on c.id = r.client_id
    left join public.operations o on o.id = r.operation_id
   order by r.destinataire_id, r.created_at, r.id
$$;
comment on function public.reserver_notifications_email(int) is
  'Mails rapides : réserve 10 minutes les notifications en attente (non lues depuis 5 minutes), par destinataire. Clé de service.';

-- Après l'envoi : envoyé (date posée), ou échec (une tentative de plus, verrou levé pour le passage suivant).
create or replace function public.marquer_notifications_email(p_ids bigint[], p_envoye boolean) returns integer
language sql security invoker set search_path = '' as $$
  with maj as (
    update public.notifications n
       set email_envoye_le = case when p_envoye then pg_catalog.now() end,
           email_tentatives = case when p_envoye then n.email_tentatives else n.email_tentatives + 1 end,
           email_verrou_jusqua = null
     where n.id = any (p_ids) and n.email_envoye_le is null
    returning 1
  )
  select pg_catalog.count(*)::int from maj
$$;
comment on function public.marquer_notifications_email(bigint[], boolean) is
  'Mails rapides : note l''envoi ou l''échec des notifications réservées. Clé de service.';

-- 9. Droits d'exécution ---------------------------------------------------------------------------------------

revoke execute on function private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text),
  private.mentions_de(text, uuid), private.client_de_operation(), private.activites_avant(),
  private.activites_apres(), private.notifications_avant(), private.operations_apres(), private.membres_apres()
  from public, anon, authenticated;
-- mentions_de est appelée par b_activites_avant avec les droits de l'appelant (application ou clé de service).
grant execute on function private.mentions_de(text, uuid) to authenticated, service_role;
revoke execute on function public.reserver_notifications_email(int), public.marquer_notifications_email(bigint[], boolean)
  from public, anon, authenticated;
grant execute on function public.reserver_notifications_email(int), public.marquer_notifications_email(bigint[], boolean)
  to service_role;

-- 10. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('policy %s', p) as objet
        from pg_catalog.unnest(array['activites_lire', 'activites_commenter', 'activites_mes_commentaires',
                                     'notifications_lire', 'notifications_marquer_lue']) as p
       where not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = p)
      union all
      select pg_catalog.format('trigger %s', t)
        from pg_catalog.unnest(array['activites.a_client', 'activites.b_activites_avant', 'activites.c_activites_apres',
                                     'notifications.b_notifications_avant']) as t
       where not exists (select 1 from pg_catalog.pg_trigger g
                          where g.tgrelid = pg_catalog.to_regclass('public.' || pg_catalog.split_part(t, '.', 1))
                            and g.tgname = pg_catalog.split_part(t, '.', 2) and not g.tgisinternal)
      union all
      select pg_catalog.format('table %s dans la publication supabase_realtime', t)
        from pg_catalog.unnest(array['notifications', 'activites']) as t
       where not exists (select 1 from pg_catalog.pg_publication_tables
                          where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t)
      union all
      select 'modification d''une autre colonne que contenu et supprime_le par authenticated'
       where pg_catalog.has_table_privilege('authenticated', 'public.activites', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.activites', 'donnees', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.activites', 'created_at', 'insert')
          or not pg_catalog.has_column_privilege('authenticated', 'public.activites', 'contenu', 'update')
      union all
      select 'insertion dans notifications par authenticated'
       where pg_catalog.has_table_privilege('authenticated', 'public.notifications', 'insert')
      union all
      select 'exécution de private.notifier par authenticated'
       where pg_catalog.has_function_privilege('authenticated',
               'private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)', 'execute')
      union all
      select pg_catalog.format('exécution de %s par %s', f, r)
        from pg_catalog.unnest(array['public.reserver_notifications_email(int)',
                                     'public.marquer_notifications_email(bigint[], boolean)']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_fil_notifications annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
