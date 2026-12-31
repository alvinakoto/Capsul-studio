# Capsul Studio v2 : spécification de la Phase 1

Version du 2 décembre 2026, relue pour la conformité aux décisions prises et pour la sécurité Supabase.

Lecture conseillée : Alvin, tout le document. Lucas, les sections 0, 3 et 13 (« Pour Lucas »), et le paragraphe « Recette métier » de la section 10. Les passages marqués (Alvin) sont techniques.

## 0. Résumé pour Lucas

**L'objectif.** Studio devient le seul outil de suivi des clients et des opérations. Notion s'arrête, sauf une petite base qui reçoit le formulaire NoteForms jusqu'à la Phase 2. HubSpot garde seulement les prospects jusqu'à la Phase 2. Un client est créé dans Studio le jour où il signe le contrat d'accompagnement.

**Ce qui change pour l'équipe**
- Chaque matin, l'écran « Aujourd'hui » montre à chacun ses tâches (en retard, du jour, de la semaine) et les dates proches de ses dossiers. Un mail récapitulatif part à 7 h 30. Personne n'a besoin d'aller vérifier si quelque chose a bougé.
- L'écran « Opérations » remplace « Suivi Projets Client ». Les dossiers y sont rangés par étape : Sous offre, Offre validée, Compromis, Acte authentique, Travaux, Décoration, Terminée, avec le statut Standby. Il sert en réunion d'équipe et pour répondre à « où en est X ? ». Le nom de l'écran et deux libellés restent à choisir (section 13).
- L'écran « Clients » remplace « Clients Recherche ». Chaque client a ses personnes (un couple = deux personnes, chacune avec son téléphone et son mail), ses critères, les fiches qu'on lui a proposées et ses opérations.
- Dans le suivi d'une opération, le changement d'étape est le seul geste obligatoire. Studio demande les dates utiles (compromis, condition de prêt, acte), crée les tâches de l'étape pour les bonnes personnes (le chargé, la déco, Alvin pour les factures) et prévient les intéressés.
- La checklist de 58 actions, jamais cochée dans Notion, devient 45 tâches types, plus une pour les achats-reventes. Chacune a un responsable et une date. Les actions qu'un automatisme remplace disparaissent.
- Studio prévient avant les dates qui coûtent cher : la condition de prêt (21, 7 et 2 jours avant), l'acte, le démarrage des travaux, la livraison. Une alerte qui n'a pas pu partir part au passage suivant, dans l'heure.
- Chaque dossier a son fil interne : commentaires de l'équipe, @mentions (la personne mentionnée est prévenue tout de suite) et historique automatique (« Florian a passé l'opération en Compromis »). Les clients ne le voient jamais.
- Les documents (devis validés, compromis, fiches de renseignements, fiches projet) sont rangés sur le client ou l'opération, dans un espace privé. La fiche de renseignements et les pièces de financement ne sont lisibles que par le chargé du client, le référent de l'opération et les admins.
- Les mails aux clients partent de la boîte Outlook du chargé : il les retrouve dans ses éléments envoyés et la réponse arrive chez lui.
- Tout se fait au téléphone en trois appuis au plus : cocher une tâche, commenter, changer d'étape, appeler le client, ouvrir le groupe WhatsApp.

**Ce qui disparaît de Notion**
- Les bases « Suivi Projets Client », « Clients Recherche » et « Clients Capsul » sont reprises dans Studio, y compris les 115 opérations terminées, pour garder les statistiques.
- La liste de la campagne partenaires d'octobre 2025 est archivée et gardée sur chaque client concerné pour la Phase 3, sans écran pour l'instant.
- La checklist, l'espace client partagé (jamais utilisé) et la base « Interactions client » s'arrêtent. L'ancienne base « Projets » de 2024 est ignorée.
- Notion passe en lecture seule le soir de la bascule, puis il est archivé. Seule la petite base du formulaire NoteForms reste active jusqu'à la Phase 2.

**Ce qui reste sur WhatsApp et ailleurs**
- Le groupe WhatsApp de chaque projet (chargé, déco, Lucas, client) reste le canal avec le client, photos de chantier comprises. Studio y renvoie en un appui. Studio remplace Notion et les échanges internes (« où en est… », « peux-tu faire la facture… »), pas ce groupe.
- Calendly et son lien vers Excel ne changent pas. La newsletter reste hors de Studio. Les conventions partenaires restent dans Microsoft 365 : Studio garde un lien vers chacune.

**Ce qu'on attend de toi**, avec une date pour chaque point (section 13) :
- ~~avant le sprint 3, le sens de deux colonnes Notion~~ : reçu le 3 décembre (« Archivé » = projet qui n'a pas abouti ; « Montant négocié » = remise) ;
- ~~la validation des 46 tâches types~~ : validées le 3 décembre ; avant le sprint 4, les « 5 points essentiels au compromis », sur une proposition d'Alvin ;
- pendant le sprint 4, la relecture du rapprochement des clients ;
- les réponses aux autres questions de la section 13.

Chaque question a une réponse par défaut.

**Le calendrier.** 6 sprints de 2 semaines, avec une démonstration à la fin de chaque sprint, sur les données reprises de Notion à partir du sprint 2.
- Bascule un vendredi soir, à la fin de la 11e semaine.
- Prise en main de 30 minutes le lundi suivant.
- Accompagnement pendant la 12e semaine, puis un mois de mesure d'usage.

## 1. Vocabulaire et principes

### Termes retenus (écran / base)
- **Client** (`clients`) : le dossier d'un foyer, d'un groupe ou d'une société qui a signé le contrat d'accompagnement. « Martin et Alexis T. » est un seul client. Type « interne » pour les achats-reventes de Lucas, exclus des statistiques clients.
- **Personne** (`contacts`) : un membre du client, qui porte le mail et le téléphone. C'est aussi la clé de rapprochement avec HubSpot, Calendly et Outlook en Phase 2.
- **Opération** (`operations`) : l'achat suivi d'un bien, de l'offre à la livraison. C'est ce que Notion appelle « projet ». Natures : locatif clé en main (« Projet Immo »), RP (résidence principale, hors cœur de métier), marchand (achat-revente : un client ou Lucas achète, rénove, revend). Le libellé affiché, « Opération » ou « Projet », est une question pour Lucas ; le nom en base ne change pas.
- **Projet supp.** : une case sur l'opération (deuxième opération d'un même client), pas une nature.
- **Fiche** (`projects`, inchangée) : la fiche d'analyse actuelle (wizard, simulateur, PDF). Le menu « Projets » devient « Fiches », l'adresse /projets ne change pas. Une fiche peut être proposée à un client, et une opération pointe vers la fiche retenue.
- **Étape** : Sous offre, Offre validée, Compromis, Acte authentique, Travaux, Décoration, Terminée (ou « Terminé » comme dans Notion : section 13).
- **Statut de l'opération** : En cours, Standby (l'étape est gardée, les rappels de jalons sont suspendus), Terminée, Abandonnée (avec un motif). Comme dans Notion, où l'on avait « Étape » et « État ».
- **Statut du client** : les 7 valeurs de Notion. Libre, Sous proposition, Standby, OFF et Terminé sont saisis. Sous offre et Sous projet sont déduits des opérations en cours, et Standby s'affiche aussi quand la seule opération active est en standby : rien n'est saisi deux fois.
- **Exploitation** : LLD = location meublée longue durée, colocation comprise (jamais la location nue). LCD = courte durée. RP seulement comme critère de recherche d'un client.
- **Jalon** : une date clé de l'opération (offre validée, compromis, limite d'obtention du prêt, accord de prêt, acte prévu puis signé, travaux, livraison, revente).
- **Tâche** et **modèle de tâche** : une action avec un responsable et une échéance. Les modèles forment la checklist.
- **Fil** (`activites`) : les commentaires internes et les événements automatiques d'un client et de ses opérations.
- **Intervenants** (`operation_membres`) : le référent (chargé), la déco, le responsable travaux et ceux qui suivent l'opération.
- **Partenaire** (`partenaires`) : courtier (VANETYS), CGP, entreprise apporteuse, entreprise de travaux, assurance, expert-comptable (QLOWER), gestion locative. **Apporteur** : le partenaire ou le client parrain à l'origine d'un client.
- Exclus de l'interface : « projet » employé seul pour désigner une fiche, « espace client », « portail », « location nue », tout vocabulaire lié aux impôts.

### Principes
1. Le groupe WhatsApp avec le client reste. Studio remplace Notion et les échanges internes. Sans accès client, rien ne peut remplacer ce groupe, et la bascule du suivi de chantier vers Notion n'a jamais eu lieu.
2. Une seule saisie par événement réel. Le changement d'étape et ses dates produisent le reste : tâches, fil, statut du client, notifications.
3. Ce qui doit être fait a un responsable et une date, sinon c'est un commentaire.
4. L'outil vient à vous : résumé du matin, alertes d'échéance, mentions. Une notification n'existe que si elle appelle une action.
5. Le téléphone d'abord : trois appuis, une main, feuilles en bas d'écran.
6. Les mots de l'équipe : étapes et statuts de Notion repris. Chaque écart (« Opération », « Terminée », « Abandonnée ») est une question pour Lucas.
7. (Alvin) Importer, ne jamais recopier.
   - Une conversion par table, sur le modèle de `ligneVersVille` : `ligneVersClient` (avec `ligneVersContact`), `ligneVersOperation`, `ligneVersTache`, `ligneVersModeleTache`, `ligneVersActivite`, `ligneVersDocument`, `ligneVersNotification`, `ligneVersEmail`, `ligneVersPartenaire`.
   - Libellés et listes de codes dans `lib/data/suivi.ts`. La base stocke des codes et du jsonb, jamais un libellé.
   - Un test lit toutes les contraintes de codes (`pg_get_constraintdef`) et les compare aux listes de `lib/data/suivi.ts` : étapes, statuts, catégories de documents, catégories confidentielles, types de notification et d'événement, fonctions.
   - Types de bien : une source unique, `lib/data/typesBien.ts`, pour les fiches (aujourd'hui en double dans `BlocA.tsx` et `WizardShell.tsx`), pour les lots (`TYPES_LOT` de `lib/data/immeuble.ts`) et pour les opérations (types des fiches, plus lot et local).
   - L'enregistrement automatique réutilise `useEnregistrementAuto` et `IndicateurEnregistrement`, importés et jamais réécrits.
8. (Alvin) Les automatismes vivent en base (triggers `SECURITY DEFINER` dans `private`) : la saisie à l'écran, la reprise et un futur webhook Make passent par le même chemin.
9. (Alvin) Aucune écriture refusée en silence : toute écriture passe par `ecritureVerifiee()` (erreur si 0 ligne touchée). Et aucune notification ne fait échouer l'écriture qui la produit.
10. (Alvin) Données personnelles privées par défaut : bucket privé, liens signés de courte durée, comptes inactifs à la création, confidentialité imposée par la base.
11. (Alvin) Préparer les Phases 2 et 3 par des clés étrangères et des colonnes nullables, jamais par du texte libre qu'il faudrait rapprocher plus tard. Aucune migration cassante ensuite.
12. (Alvin) On ne supprime pas : on désactive (comptes, partenaires, modèles de tâches) ou on clôt (opérations terminées ou abandonnées avec un motif). Aucune suppression en cascade n'efface le fil ni les tâches. L'historique sert aux statistiques et aux futures commissions.

### Choix retenus
- **Pas de rappel au chargé quand un dossier n'a pas bougé depuis N jours.** Le suivi avec le client vit dans WhatsApp, et un rappel qui demande d'écrire pour écrire n'est pas une action. La carte d'une opération affiche « Dernière activité il y a N j », et le résumé admin du lundi liste les dossiers sans activité depuis 21 jours. Activable après un mois si Lucas le souhaite (section 13).
- **Environnement de recette : une branche persistante « recette » du projet Supabase**, sur l'offre Pro, branchée sur les previews Vercel. Une branche ne contient pas les données de production : un script la peuple (comptes de test, villes, échantillon de fiches). Les reprises à blanc s'y jouent, et les previews ne touchent plus la production.
- **Partenaires d'une opération : une table et un bloc « Partenaires » dans l'onglet Infos.** Cocher une tâche reste un seul appui. Quatre tâches proposent ensuite, sans bloquer, de choisir le partenaire : le courtier, l'assurance de prêt, l'agence de gestion locative, l'expert-comptable.
- **Mails par Microsoft Graph, avec une permission d'application limitée par un rôle Exchange aux 7 boîtes de l'équipe**, plutôt qu'une connexion de chaque utilisateur : aucun jeton à stocker, aucune reconnexion imposée par la double authentification.
- **Pièces confidentielles réservées au chargé du client, au référent et aux admins.** C'est un droit qu'on ne peut pas s'accorder soi-même, contrairement à « Rejoindre une opération ».

## 2. Modèle de données (Alvin)

> **Mise en œuvre du sprint 1, en production depuis le 4 décembre 2026.** Les migrations de `supabase/migrations/` font foi. Elles s'écartent de ce texte sur 17 points acceptés par Alvin le 4 décembre (E1 à E17, détaillés dans `docs/v2/sprint-1/README.md`, section 8.1) et sur deux décisions du même jour : l'origine « inconnue » est réservée à la reprise (`b_clients_avant`, erreur `origine_obligatoire`) ; les droits de table et d'exécution sont écrits explicitement dans chaque migration, sans compter sur les privilèges par défaut de la plateforme. Les passages concernés de cette section sont corrigés, avec le numéro de l'écart.

### Conventions et ordre d'application
- **Application.** Migrations appliquées par `apply_migration`, d'abord sur la branche de recette, puis en production. Après chacune, `get_advisors` (sécurité et performance) ne doit montrer aucun avertissement `function_search_path_mutable` ni `unindexed_foreign_keys`. Chaque migration est aussi copiée dans `supabase/migrations/` (section 13).
- **Types et clés.**
  - `uuid` pour les entités, `bigint identity` pour les journaux.
  - Codes en `text` + `CHECK`, jamais d'`ENUM`. Montants en `numeric(12,2)`.
  - « Aujourd'hui » est calculé à l'heure de Paris.
  - Chaque clé étrangère est indexée. Les clés étrangères vers `users` sont en `RESTRICT` : un compte se désactive, il ne se supprime pas.
- **Chaque nouvelle table**, dans la migration qui la crée : `enable row level security`, puis ses droits écrits explicitement : `grant all ... to authenticated, service_role` (la RLS filtre les lignes) et `revoke all ... from anon`. La production (image 17.6) accorde encore ces droits par défaut sur une nouvelle table de `public`, mais les images récentes de Supabase ne les accordent plus à `authenticated` ni à `service_role` (constaté sur la branche de recette, 17.12, le 4 décembre 2026) : écrits explicitement, ils donnent le même résultat partout.
- **Ordre.** Une migration « squelette », au sprint 1, crée toutes les tables de 2.2 à 2.5, dans cet ordre : partenaires, clients, contacts, client_villes, operations, operation_membres, operation_partenaires, modeles_taches, activites, taches, documents, notifications, emails.
  - Ces tables sont vides, avec la RLS activée et sans policy, donc fermées, et sans trigger.
  - Policies, triggers, vues et RPC arrivent ensuite sprint par sprint (tableau 2.9).
  - Une fonction `language sql` est validée à sa création : elle ne peut citer que des tables qui existent déjà, ce que le squelette garantit.
  - Avant chaque démonstration, toutes les migrations sont rejouées sur la branche de recette remise à zéro (`reset_branch`).
- **Fonctions.**
  - Toutes portent `set search_path = ''` et des noms qualifiés.
  - Toute nouvelle fonction est exécutable par `public`, et la production l'accorde aussi par défaut à `anon`, `authenticated` et `service_role`. Chacune reçoit donc un `revoke execute ... from public, anon` explicite, plus `authenticated` quand ni une policy ni l'interface ne l'appelle, et un `grant` explicite à chaque rôle qui doit l'exécuter (`service_role` compris : les images récentes ne le lui accordent plus par défaut). Une migration se termine par un contrôle qui l'annule si une fonction de `private` reste exécutable par `public` ou `anon` (E3).
- **Triggers.**
  - Tout contrôle fondé sur `auth.uid()` ou `private.is_admin()` est court-circuité par `private.en_reprise()`, car le script de reprise n'a pas de JWT.
  - Les gardes « colonne non modifiable » ne visent que les modifications directes (`pg_trigger_depth() = 1`) : les cascades `on update cascade` et les recalculs internes passent.
  - Les noms fixent l'ordre d'exécution, qui est alphabétique : `a_` pour la recopie du client depuis l'opération, `b_` pour les gardes et l'horodatage, `c_` pour les événements et les notifications.
- **« Colonnes d'audit »** désigne partout `created_by`, `created_at default now()`, `updated_by` et `updated_at default now()`.
  - Ce sont des clés vers `users`, en `on delete restrict`, nullables pour les automatismes et la reprise.
  - Elles sont posées par `private.horodater()`.

### 2.1 Socle (sprint 1, avant toute donnée client)
```sql
create extension if not exists pg_trgm  with schema extensions;
create extension if not exists unaccent with schema extensions;

-- users reste en lecture seule depuis l'API : colonnes posées par la migration, puis depuis le dashboard
alter table public.users
  add column actif boolean not null default false,          -- un compte inscrit n'a accès à rien avant activation
  add column fonctions text[] not null default '{}'
    check (fonctions <@ array['charge','deco','travaux','gestion','direction','partenariats']);
-- (E1) Mise en œuvre : activation de tous les comptes existants, sans liste d'adresses dans le fichier. Le
-- contrôle annule toute la migration si un compte est hors du domaine (dans public.users ou auth.users) ou s'il
-- n'y a pas exactement 2 admins, avec un message distinct pour « moins » et « plus ». Les fonctions se posent
-- juste après, depuis le dashboard : Alvin {gestion}, Lucas {direction,charge}, Quentin, Eloïse, Florian,
-- Jules et le compte de chargé d'Alvin {charge}, Enzo {deco} (posées le 4 décembre 2026, 8 comptes).
update public.users set actif = true;

create or replace function private.est_membre_actif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif) $$;
create or replace function private.is_admin() returns boolean     -- existante : exige désormais un compte actif
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif and role = 'admin') $$;
create or replace function private.compte_actif(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = p and actif) $$;
create or replace function private.aujourdhui() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Paris')::date $$;
create or replace function private.en_reprise() returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('capsul.reprise', true), '') = 'on'   -- posé par le script de reprise
     and session_user <> 'authenticator' $$;                            -- sans effet depuis l'API
create or replace function private.normaliser(t text) returns text          -- recherche sans accents, index
language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))) $$;
create or replace function private.horodater() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not private.en_reprise() then new.created_by := auth.uid(); new.created_at := now(); end if;
  else
    new.created_by := old.created_by; new.created_at := old.created_at;   -- non modifiables depuis l'API
  end if;
  new.updated_by := auth.uid(); new.updated_at := now();
  return new;
end $$;
-- (E3) « alter default privileges in schema private revoke execute on functions from public » est sans effet
-- dans PostgreSQL : remplacé par des révocations explicites et un contrôle en fin de migration.
-- Droits : revoke execute on all functions in schema private from public, anon ; grant execute à authenticated
-- seulement pour les fonctions lues par les policies, les index ou les triggers qui s'exécutent avec les droits de
-- l'appelant : est_membre_actif, is_admin, compte_actif, aujourdhui, normaliser, peut_voir_client,
-- peut_modifier_client, peut_modifier_operation, peut_voir_confidentiel, et (E4) en_reprise, fiche_existe,
-- dernier_proprietaire. (E16) service_role reçoit l'usage de private et l'exécution de en_reprise,
-- est_membre_actif, compte_actif, is_admin et normaliser, sans lesquels un traitement serveur ne pourrait écrire
-- ni client, ni partenaire, ni personne.

-- Inscription : le domaine n'est vérifié aujourd'hui que dans app/inscription/page.tsx.
-- handle_new_user : reprendre la définition actuelle et ajouter en tête :
--   if not private.adresse_autorisee(new.email) then raise exception 'domaine_non_autorise'; end if;
-- (E2) private.adresse_autorisee est la seule définition du domaine (inscription, changement d'adresse,
-- activation) : une arobase, aucun espace, domaine exact, sous-domaines refusés. La règle split_part prévue
-- d'abord acceptait x@capsul-france.com@gmail.com. (E10) Le trigger on_auth_user_email_change applique la même
-- règle à tout changement d'adresse de connexion, sans liste de colonnes pour ne pas bloquer les migrations
-- du service Auth, et recopie la nouvelle adresse dans users.email.
-- signUp ne renvoie alors que « Database error saving new user » : translateAuthError le traduit par
-- « Inscription réservée aux adresses @capsul-france.com. ». Le contrôle de la page reste fait en premier.
```

**Durcissement de l'existant, même migration.** Une partie du schéma a été créée à la main : on relève d'abord les policies existantes. (E8) Mise en œuvre : le socle supprime les 16 policies relevées le 3 décembre 2026 et s'annule en la nommant si une autre existe, au lieu d'un relevé manuel le jour même. (E15) Chaque migration et chaque annulation commence par `set local lock_timeout = '5s'; set local transaction_timeout = '6s';` : supautils 3.4.0 verrouille les tables d'auth et de storage à chaque policy créée ou supprimée, et une migration qui attend un verrou s'annule sans rien changer au lieu de bloquer l'application.
```sql
select schemaname, tablename, policyname, roles, cmd, qual, with_check from pg_policies
 where (schemaname = 'public' and tablename in ('projects','project_images','villes'))
    or (schemaname = 'storage' and tablename = 'objects');
```
Ensuite, chaque policy est réécrite avec une clause `to` explicite. Aucune policy `to public` ne reste sur une table durcie.
- `projects_owner` : `(select private.est_membre_actif())` en plus de la propriété ou de `is_admin()`.
- `project_images` et le bucket `project-images`, en écriture : la propriété de la fiche est vérifiée explicitement. Jamais par un `EXISTS` sur `projects` qui hériterait de sa RLS, élargie au sprint 2 aux fiches rattachées d'un collègue.
- `villes` : lecture pour `authenticated` sous `est_membre_actif()`, écriture inchangée sous la même condition. La lecture anonyme reste une policy distincte, `to anon`, et les droits de colonnes ne changent pas : le PDF diagnostic garde ses 5 colonnes.
```sql
create policy project_images_ecrire on public.project_images for all to authenticated
  using ((select private.est_membre_actif()) and exists (select 1 from public.projects p where p.id = project_id
         and (p.charge_id = (select auth.uid()) or (select private.is_admin()))))
  with check ((select private.est_membre_actif()) and exists (select 1 from public.projects p where p.id = project_id
         and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
-- bucket project-images : insert, update, delete comparent le premier segment du chemin aux fiches possédées
create policy project_images_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and (select private.est_membre_actif()));   -- bucket déjà public ; permet storage.copy()
create policy villes_lire_equipe on public.villes for select to authenticated using ((select private.est_membre_actif()));
create policy villes_lire_anon on public.villes for select to anon using (true);  -- colonnes limitées par les GRANT
```
Mise en œuvre de ce durcissement (sprint 1) :
- (E7) `project_images` : une policy par commande (lire, ajouter, modifier, supprimer) plutôt qu'une policy « for all », avec la propriété de la fiche vérifiée explicitement pour l'écriture.
- (E5) Suppression dans le dossier d'une fiche supprimée : par l'auteur du fichier, par le dernier propriétaire de la fiche (table `private.fiches_supprimees`, remplie par le trigger `c_fiche_supprimee`) ou par un admin ; `deleteProject` vide ainsi tout le dossier. Un compte qui a supprimé une fiche ne se supprime plus (clé RESTRICT) : il se désactive et se bannit.
- (E6) Trigger `b_projects_avant` : l'identifiant d'une fiche ne se modifie pas depuis l'API (`identifiant_fige`), et aucune fiche ne se crée sous l'identifiant d'un dossier de photos encore occupé (`dossier_occupe`), sauf pour le propriétaire ou un admin qui enregistre sa fiche par un upsert ; un compte inactif reçoit toujours le refus de la RLS.

Tous les comptes existants sont activés dans la même transaction : sinon `is_admin()` et `projects_owner` durcis couperaient l'accès de tout le monde, admins compris. Le bloc de contrôle annule la migration si un compte est hors du domaine ou s'il n'y a pas exactement 2 admins : poser le rôle de Lucas depuis le dashboard avant d'appliquer (fait le 4 décembre 2026).

La lecture de l'annuaire par l'équipe (`users_select`) est un choix de la section 7 (point 6). (E9) Elle est posée par le socle, et non par la migration des droits : le socle supprime l'ancienne policy de `users` et doit en poser une, sinon personne ne lirait plus sa propre ligne entre les deux migrations.

### 2.2 Clients, personnes, partenaires (squelette au sprint 1)
```sql
create table public.partenaires (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(btrim(nom)) between 2 and 120),
  categories text[] not null default '{}' check (categories <@ array['courtier','cgp','entreprise_apporteuse',
    'entreprise_travaux','assurance','expert_comptable','gestion_locative','agence','ameublement','autre']),
  lien_convention text check (lien_convention ~ '^https://'),    -- Microsoft 365 : un lien, jamais le fichier
  actif boolean not null default true,                           -- désactivé, jamais supprimé
  notes text check (char_length(notes) <= 2000)
  -- + colonnes d'audit
);
create unique index partenaires_nom_uniq on public.partenaires (private.normaliser(nom));
-- Amorçage : VANETYS, QLOWER, les 2 CGP, l'agence de gestion locative partenaire.

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  stade text not null default 'client' check (stade in ('prospect','client')),   -- 'prospect' : Phase 2
  type_client text not null default 'particulier' check (type_client in ('particulier','societe','interne')),
  nom text not null check (char_length(btrim(nom)) between 2 and 120),           -- affiché tel quel
  statut text not null default 'libre' check (statut in ('libre','sous_proposition','standby','off','termine')),
  charge_id uuid references public.users(id) on delete restrict,                 -- vide ou inactif : « à attribuer »
  date_signature_contrat date,                                                   -- « Date d'entrée » de Notion
  budget numeric(12,2) check (budget >= 0),
  exploitations_recherchees text[] not null default '{}' check (exploitations_recherchees <@ array['lld','lcd','rp']),
  ville_indifferente boolean not null default false,                             -- « Peu importe »
  villes_hors_catalogue text[] not null default '{}',                            -- Niort…
  notes text check (char_length(notes) <= 5000),
  origine text not null default 'inconnue' check (origine in ('site','publicite','recommandation_client',
    'partenaire','linkedin','reseaux_sociaux','reseau_equipe','autre','inconnue')),         -- 'inconnue' : reprise seulement
  apporteur_partenaire_id uuid references public.partenaires(id) on delete restrict,
  parrain_client_id uuid references public.clients(id) on delete restrict,
  origine_precision text check (char_length(origine_precision) <= 200),
  a_completer boolean not null default false,                                    -- créé par la reprise sans fiche client
  notion_id text unique, import_notion jsonb,                                    -- page principale et ligne brute, figées
  -- + colonnes d'audit
  constraint clients_signature_ou_reprise check (stade <> 'client' or date_signature_contrat is not null
    or notion_id is not null or import_notion is not null or type_client = 'interne'),
  check (origine <> 'partenaire' or apporteur_partenaire_id is not null),
  check (parrain_client_id <> id)
);
create index on public.clients (charge_id);
create index on public.clients (apporteur_partenaire_id);
create index on public.clients (parrain_client_id);
create index clients_nom_trgm on public.clients using gin (private.normaliser(nom) extensions.gin_trgm_ops);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  prenom text check (char_length(prenom) <= 60),
  nom text check (char_length(nom) <= 80),
  email text check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telephone text check (telephone ~ '^\+[1-9][0-9]{7,14}$'),    -- E.164, normalisé par lib/utils/telephone.ts
  est_principal boolean not null default false,
  hubspot_id text unique,                                         -- rapprochement de la Phase 2
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (coalesce(btrim(prenom), '') <> '' or coalesce(btrim(nom), '') <> '')
);
create index on public.contacts (client_id);
create unique index contacts_un_principal on public.contacts (client_id) where est_principal;
create unique index contacts_email_client on public.contacts (client_id, email) where email is not null;
create index on public.contacts (email) where email is not null;
create index on public.contacts (telephone) where telephone is not null;

create table public.client_villes (
  client_id uuid not null references public.clients(id) on delete cascade,
  ville_id uuid not null references public.villes(id) on delete restrict,
  primary key (client_id, ville_id)
);
create index on public.client_villes (ville_id);

alter table public.projects add column client_id uuid references public.clients(id) on delete set null;
alter table public.projects add constraint projects_id_client_uniq unique (id, client_id);   -- cible de operations
create index on public.projects (client_id) where client_id is not null;
```
Un client ne se supprime pas depuis l'application, et la cascade vers `contacts` et `client_villes` ne sert qu'à la procédure d'effacement RGPD (section 7).

### 2.3 Opérations (squelette au sprint 1, logique au sprint 2)
```sql
create or replace function private.rang_etape(e text) returns int language sql immutable set search_path = '' as $$
  select array_position(array['sous_offre','offre_validee','compromis','acte_authentique','travaux','decoration','terminee'], e) $$;

create table public.operations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  fiche_id uuid unique,                                   -- fiche retenue, du même client (clé composite plus bas)
  adresse text not null check (char_length(btrim(adresse)) between 3 and 200),
  ville_id uuid references public.villes(id) on delete restrict,
  ville_autre text check (char_length(btrim(ville_autre)) between 2 and 80),  -- Albi, hors catalogue
  type_bien text check (type_bien in ('studio','T1','T2','T3','T4','T5','T6+','maison','immeuble','lot','local')),
  nature text not null default 'locatif' check (nature in ('locatif','rp','marchand')),
  exploitations text[] not null default '{}' check (exploitations <@ array['lld','lcd']),
  projet_supp boolean not null default false,
  etape text not null default 'sous_offre' check (etape in ('sous_offre','offre_validee','compromis',
    'acte_authentique','travaux','decoration','terminee')),
  statut text not null default 'en_cours' check (statut in ('en_cours','standby','terminee','abandonnee')),
  motif_abandon text check (motif_abandon in ('offre_refusee','financement_refuse','retractation_client',
    'retractation_vendeur','doublon','archive_notion','autre')),
  charge_id uuid references public.users(id) on delete restrict,             -- référent
  charge_historique text,                                 -- reprise : premier nom de « Personne assignées »
  intervenants_historiques text[] not null default '{}',  -- reprise : anciens collaborateurs
  date_offre_validee date, date_compromis date, date_limite_pret date, date_accord_pret date,
  date_acte_prevue date, date_acte date, date_debut_travaux date, date_fin_travaux_prevue date,
  date_fin_travaux date, date_livraison_prevue date, date_livraison date, date_revente date,
  date_cloture date,                                    -- posée par trigger ; vide pour l'historique repris
  -- date_compromis_prevue date : ajoutée le 5 décembre 2026 (migration v2_compromis_prevu, vue Gantt, docs/v2/vue-gantt)
  prix_affiche numeric(12,2), prix_achat numeric(12,2), -- prix_achat : prix obtenu, celui de l'acte
  budget_travaux numeric(12,2), budget_decoration numeric(12,2),
  honoraires_achat_factures numeric(12,2), honoraires_travaux_factures numeric(12,2),  -- null = inconnu, 0 = rien facturé
  retro_commission_travaux numeric(12,2), commission_courtier numeric(12,2),           -- reçues par Capsul ; null = inconnu
  financement_mode text check (financement_mode in ('courtier_partenaire','banque_client','comptant')),
  montant_pret numeric(12,2), prix_revente numeric(12,2),
  lien_whatsapp text check (lien_whatsapp ~ '^https://chat\.whatsapp\.com/'),
  lien_canva text check (lien_canva ~ '^https://'), lien_3d text check (lien_3d ~ '^https://'),
  notion_id text unique, import_notion jsonb,             -- figés comme sur clients
  -- + colonnes d'audit
  unique (id, client_id),                               -- cible des clés étrangères composites
  constraint operations_fiche_du_client foreign key (fiche_id, client_id)
    references public.projects (id, client_id) deferrable initially deferred,
  check ((etape = 'terminee') = (statut = 'terminee')),
  check ((motif_abandon is not null) = (statut = 'abandonnee')),
  check (statut not in ('en_cours','standby') or charge_id is not null),
  check (ville_id is null or ville_autre is null),
  check ((prix_revente is null and date_revente is null) or nature = 'marchand'),
  check (least(prix_affiche, prix_achat, budget_travaux, budget_decoration, honoraires_achat_factures,
               honoraires_travaux_factures, retro_commission_travaux, commission_courtier,
               montant_pret, prix_revente) >= 0)
);
create index on public.operations (client_id);
create index on public.operations (charge_id);
create index on public.operations (ville_id);
create index operations_actives on public.operations (etape) where statut in ('en_cours','standby');

create table public.operation_membres (
  operation_id uuid not null references public.operations(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  role text not null check (role in ('charge','deco','travaux','suivi')),
  ajoute_par uuid references public.users(id) on delete restrict,   -- posés par trigger
  ajoute_le timestamptz not null default now(),
  primary key (operation_id, user_id)
);
create index on public.operation_membres (user_id);
create unique index operation_un_charge on public.operation_membres (operation_id) where role = 'charge';

create table public.operation_partenaires (
  operation_id uuid not null references public.operations(id) on delete restrict,
  partenaire_id uuid not null references public.partenaires(id) on delete restrict,
  role text not null check (role in ('courtier','assurance_emprunteur','entreprise_travaux','gestion_locative',
    'expert_comptable','agence','autre')),
  created_by uuid references public.users(id) on delete restrict,      -- posés par trigger
  created_at timestamptz not null default now(),
  primary key (operation_id, partenaire_id, role)
);
create index on public.operation_partenaires (partenaire_id);
```
`operations_fiche_du_client` est vérifiée à la validation de la transaction. Une fiche retenue ne peut donc ni être supprimée, ni changer de client seule. Une opération ne peut pas non plus pointer vers la fiche d'un autre client. La correction d'un rattachement par un admin (`fusionner_clients`, 2.7) déplace l'opération et sa fiche dans la même transaction.

### 2.4 Tâches (squelette au sprint 1, logique au sprint 4)
```sql
create table public.modeles_taches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                                   -- 'compromis.devis_signes'
  etape text not null check (etape in ('client','sous_offre','offre_validee','compromis','acte_authentique',
    'travaux','decoration','terminee')),
  ordre smallint not null,
  titre text not null check (char_length(titre) between 3 and 140),
  aide text check (char_length(aide) <= 1000),
  role_cible text not null check (role_cible in ('charge','deco','travaux','gestion')),
  echeance_ref text check (echeance_ref in ('date_etape','date_compromis','date_limite_pret','date_accord_pret',
    'date_acte','date_debut_travaux','date_fin_travaux_prevue','date_livraison_prevue')),
  echeance_jours smallint check (echeance_jours between -180 and 365),
  natures text[] not null default '{locatif,rp,marchand}'
    check (cardinality(natures) > 0 and natures <@ array['locatif','rp','marchand']),
  sauf_comptant boolean not null default false,                -- tâches 18 et 19 : rien à financer
  sauf_interne boolean not null default false,                 -- tâches 43 et 44 : achats-reventes de Lucas
  role_partenaire text check (role_partenaire in ('courtier','assurance_emprunteur','gestion_locative','expert_comptable')),
  actif boolean not null default true,                         -- un modèle se désactive, il ne se supprime pas
  -- + colonnes d'audit
  check ((echeance_ref is null) = (echeance_jours is null))
);

create table public.taches (                     -- créée après activites (activite_source_id)
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  modele_id uuid references public.modeles_taches(id) on delete restrict,
  etape text,                                                  -- copiée du modèle : regroupement à l'écran
  titre text not null check (char_length(btrim(titre)) between 1 and 200),
  description text check (char_length(description) <= 2000),
  role_cible text check (role_cible in ('charge','deco','travaux','gestion')),
  assigne_id uuid references public.users(id) on delete restrict,   -- vide ou inactif : « à attribuer »
  echeance date, echeance_ref text, echeance_jours smallint,        -- copiés du modèle (instantané)
  echeance_auto boolean not null default true,                 -- false dès qu'une personne change la date
  statut text not null default 'a_faire' check (statut in ('a_faire','faite','sans_objet')),
  traitee_le timestamptz, traitee_par uuid references public.users(id) on delete restrict,
  activite_source_id bigint references public.activites(id) on delete set null,   -- créée depuis un commentaire
  ordre smallint not null default 0,
  -- + colonnes d'audit
  foreign key (operation_id, client_id) references public.operations (id, client_id) on update cascade on delete restrict,
  check ((statut = 'a_faire') = (traitee_le is null))
);
create unique index taches_modele_operation on public.taches (operation_id, modele_id)
  where operation_id is not null and modele_id is not null;      -- génération idempotente
create unique index taches_modele_client on public.taches (client_id, modele_id)
  where operation_id is null and modele_id is not null;
create index taches_ouvertes on public.taches (assigne_id, echeance) where statut = 'a_faire';
create index on public.taches (operation_id);
create index on public.taches (client_id);
create index on public.taches (modele_id);
create index on public.taches (activite_source_id) where activite_source_id is not null;
```

### 2.5 Fil, documents, notifications, mails (squelette au sprint 1)
```sql
create table public.activites (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  type text not null check (type in ('commentaire','evenement')),
  evenement text check (evenement in ('client_cree','statut_client','client_charge','operation_creee','etape',
    'statut','charge','modification','membre_ajoute','membre_retire','partenaire_ajoute','tache_creee',
    'document_ajoute','document_supprime','email_envoye','fiche_liee','import_notion')),
  auteur_id uuid references public.users(id) on delete restrict,      -- vide : automatisme ou reprise
  contenu text check (char_length(contenu) <= 5000),                   -- mentions en jetons <@uuid> ; vidé au retrait
  mentions uuid[] not null default '{}',                                -- extraites des jetons par trigger
  donnees jsonb not null default '{}',                                  -- {"etape":["compromis","acte_authentique"]}
  created_at timestamptz not null default now(),                        -- posée par la base (hors reprise)
  modifie_le timestamptz, supprime_le timestamptz,
  foreign key (operation_id, client_id) references public.operations (id, client_id) on update cascade on delete restrict,
  check ((type = 'commentaire') = (evenement is null)),
  check (type = 'evenement' or auteur_id is not null)
);
create index on public.activites (operation_id, created_at desc) where operation_id is not null;
create index on public.activites (client_id, created_at desc);
create unique index activites_import_notion_uniq on public.activites ((donnees->>'notion_ref'))
  where evenement = 'import_notion';                                    -- clé de reprise des événements repris

create table public.documents (
  id uuid primary key,                          -- généré par le navigateur (crypto.randomUUID) : chemin connu avant l'envoi
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  activite_id bigint references public.activites(id) on delete set null,   -- photo jointe à un commentaire
  categorie text not null check (categorie in ('fiche_renseignements','offre','compromis','financement','devis',
    'fiche_projet','acte','facture','plan','photo','autre')),
  nom text not null check (char_length(btrim(nom)) between 1 and 200),
  storage_path text not null unique check (storage_path like id::text || '/%'),   -- '<id>/<nom-normalise.ext>'
  type_mime text, taille_octets bigint check (taille_octets between 1 and 26214400),
  statut text not null default 'televersement' check (statut in ('televersement','disponible')),
  confidentiel boolean not null default false,  -- imposé à vrai par trigger pour fiche_renseignements et financement
  sha256 text, notion_ref text unique,          -- notion_ref figée (reprise)
  ajoute_par uuid references public.users(id) on delete restrict,          -- posés par trigger (sauf reprise)
  created_at timestamptz not null default now(),
  foreign key (operation_id, client_id) references public.operations (id, client_id) on update cascade on delete restrict
);
create index on public.documents (client_id);
create index on public.documents (operation_id) where operation_id is not null;
create index on public.documents (activite_id) where activite_id is not null;

create table public.notifications (
  id bigint generated always as identity primary key,
  destinataire_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('mention','commentaire','tache_attribuee','taches_etape','etape','rejoint',
    'echeance','taches_du_jour')),
  client_id uuid references public.clients(id) on delete cascade,
  operation_id uuid references public.operations(id) on delete cascade,
  tache_id uuid references public.taches(id) on delete cascade,
  activite_id bigint references public.activites(id) on delete cascade,
  donnees jsonb not null default '{}',          -- codes et chiffres ; le texte est composé par lib/data/notifications.ts
  lien text not null check (lien ~ '^/[^/]'),   -- chemin interne seulement (refuse « //domaine »)
  cle_dedup text not null unique,               -- fournie par tout producteur : rejouable sans doublon
  email_mode text not null default 'aucun' check (email_mode in ('aucun','rapide','resume')),
  lue_le timestamptz, email_envoye_le timestamptz,
  email_tentatives smallint not null default 0, email_verrou_jusqua timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_destinataire on public.notifications (destinataire_id, created_at desc);
create index notifications_non_lues on public.notifications (destinataire_id, created_at desc) where lue_le is null;
create index notifications_a_envoyer on public.notifications (created_at)
  where email_mode = 'rapide' and lue_le is null and email_envoye_le is null;
create index on public.notifications (client_id) where client_id is not null;
create index on public.notifications (operation_id) where operation_id is not null;
create index on public.notifications (tache_id) where tache_id is not null;
create index on public.notifications (activite_id) where activite_id is not null;

create table public.emails (                    -- Phase 1 : envois ; Phase 2 : réponses, même table
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  operation_id uuid,
  sens text not null default 'sortant' check (sens in ('sortant','entrant')),
  utilisateur_id uuid not null references public.users(id) on delete restrict,   -- boîte de l'expéditeur, imposée
  expediteur text not null,                                                      -- imposé par trigger
  destinataires text[] not null check (cardinality(destinataires) between 1 and 10),
  copies text[] not null default '{}',
  objet text not null check (char_length(btrim(objet)) between 1 and 200),
  corps text not null check (char_length(corps) <= 20000),
  pieces_jointes uuid[] not null default '{}',   -- documents disponibles du même client, vérifiés par trigger
  statut text not null default 'en_cours' check (statut in ('en_cours','envoye','echec')),
  erreur text,
  cle_idempotence uuid not null unique,          -- créée à l'ouverture du formulaire : un double clic n'envoie qu'un mail
  conversation_id text, internet_message_id text unique,    -- remplis en Phase 2
  created_at timestamptz not null default now(), envoye_le timestamptz,
  foreign key (operation_id, client_id) references public.operations (id, client_id) on update cascade on delete restrict
);
create index on public.emails (client_id, created_at desc);

-- Journaux internes (schéma private, non exposé par l'API)
create table private.journal_erreurs (id bigint generated always as identity primary key,
  source text not null, message text, contexte jsonb, created_at timestamptz not null default now());
create table private.journal_cron (id bigint generated always as identity primary key,
  statut int, detail text, created_at timestamptz not null default now());
create table private.resumes_envoyes (user_id uuid not null references public.users(id) on delete restrict, -- (E11)
  jour date not null, envoye_le timestamptz not null default now(), primary key (user_id, jour));

-- Droits de table
revoke insert, update, delete on public.notifications from authenticated;    -- insérées par private.notifier()
grant update (lue_le) on public.notifications to authenticated;
create policy notifications_lire on public.notifications for select to authenticated
  using (destinataire_id = (select auth.uid()) and (select private.est_membre_actif()));
create policy notifications_marquer_lue on public.notifications for update to authenticated
  using (destinataire_id = (select auth.uid())) with check (destinataire_id = (select auth.uid()));
revoke update on public.documents from authenticated;
grant update (nom, categorie, operation_id, activite_id, confidentiel) on public.documents to authenticated;
revoke update, delete on public.emails from authenticated;                    -- statut posé par la route serveur
alter publication supabase_realtime add table public.notifications, public.activites;   -- sprint 3 ; taches au sprint 4
```

### 2.6 Triggers
Règles communes : voir les conventions en tête de section. Tout trigger qui produit un événement, une notification, une tâche ou un mail sort aussitôt pendant la reprise. Toute fonction `AFTER` qui relit l'opération parente sort si celle-ci n'existe plus.

**Gardes et horodatage (`b_`, before)**
- `b_audit` (`private.horodater()`) : partenaires, clients, operations, modeles_taches, taches.
- `b_horodatage`, sur activites, documents, emails, operation_membres et operation_partenaires : `created_at` (ou `ajoute_le`) vaut `now()` hors reprise, et l'auteur (`ajoute_par`, `created_by`) vaut `auth.uid()`. Jamais l'heure du téléphone.
- `b_figer_reprise` (`private.figer_reprise()`) : `notion_id` et `import_notion` sur clients et operations, plus `charge_historique` et `intervenants_historiques` sur operations, et `notion_ref` sur documents. Ces colonnes ne sont posées que par la reprise et ne se modifient jamais depuis l'API.
- `b_clients_avant` :
  - un chargé attribué doit être un compte actif ;
  - un chargé déjà posé et actif ne change que par lui-même ou par un admin.
- `b_operations_avant` :
  - l'étape Terminée entraîne le statut terminée, et sortir de Terminée remet en cours ;
  - `date_cloture` vaut `private.aujourdhui()` à la clôture, sauf en reprise, et se vide à la réouverture ;
  - un changement de `client_id` est réservé aux admins ;
  - le référent suit les deux mêmes règles que le chargé d'un client.
- `b_taches_avant` :
  - `traitee_le` et `traitee_par` sont posés ici ;
  - `echeance_auto` passe à false si l'échéance change hors recalcul ;
  - le responsable doit être un compte actif ;
  - pour un non-admin, client, opération, modèle, étape, référence d'échéance et commentaire source ne se modifient pas.
- `b_activites_avant` :
  - à l'insertion, `created_at` vaut `now()` hors reprise ; un commentaire reçoit `donnees = '{}'` ; les jetons `<@uuid>` sont extraits dans `mentions`, en ne gardant que les comptes actifs autres que l'auteur ;
  - en modification directe, seuls `contenu` et `supprime_le` changent, et `modifie_le` est posé ;
  - un retrait vide `contenu` et `mentions`, et un commentaire retiré ne se modifie plus.
- `b_documents_avant` :
  - `confidentiel` vaut true pour les catégories confidentielles ;
  - pour un non-admin, un document ne se déclasse pas et ne change pas de client.
- `b_emails_avant` : voir ci-dessous.
- `a_client` (`private.client_de_operation()`, before insert or update of operation_id), sur taches, activites, documents et emails : recopie `client_id` depuis l'opération. Les clés composites empêchent ensuite toute incohérence, et `on update cascade` fait suivre les enfants.

**Effets (`c_`, after, `security definer`)**
- `c_operations_apres`, dans cet ordre :
  1. Le référent est toujours membre `charge`, par un `insert ... on conflict (operation_id, user_id) do update set role = 'charge'`. S'il change, l'ancien devient `suivi` (avant l'insertion, pour l'index unique) et ses tâches « chargé » ouvertes passent au nouveau. Cette étape tourne aussi pendant la reprise.
  2. Garde de reprise : `if private.en_reprise() then return null; end if;`.
  3. À la création d'une opération locatif ou RP, la déco par défaut (le seul compte actif de fonction `deco`) est ajoutée comme membre.
  4. Événements : `operation_creee`, `etape`, `statut` (avec motif), `charge`, et une seule ligne `modification` par enregistrement pour les dates et montants (`donnees = {champ: [avant, après]}`). L'historique des étapes, c'est ces événements : qui, quand, avant, après, non modifiables.
  5. Tâches (sprint 4) : à la création, celles de l'étape de départ ; à chaque avancée, celles de toutes les étapes franchies, étapes sautées comprises ; rien en reculant ; rien pour une opération abandonnée.
  6. À l'abandon, les tâches ouvertes de l'opération passent « sans objet ».
  7. Recalcul des échéances quand une date de référence change (sprint 4).
- `c_clients_apres` : événements `client_cree`, `statut_client` et `client_charge` ; à la création, tâches de l'étape `client` (sprint 4).
- `c_taches_apres` :
  - notification `tache_attribuee` quand quelqu'un d'autre vous attribue une tâche, sauf pendant une génération ;
  - événement `tache_creee` à l'insertion d'une tâche qui a un `activite_source_id`.
- `c_activites_apres` : notifications (section 6).
- `c_membres_apres` : `membre_ajoute` et `membre_retire`, sauf pour l'ajout automatique du référent. Notification `rejoint` au référent.
- `c_operation_partenaires_apres` : `partenaire_ajoute` (`{partenaire_id, role}`).
- `c_documents_apres` : `document_ajoute` au passage à « disponible ». `document_supprime` seulement si le document était disponible : une purge d'envoi avorté ne laisse aucune trace dans le fil.
- `c_emails_apres` : `email_envoye` au passage à « envoye ».
- `c_projects_client`, sur `projects`, uniquement quand `client_id` change vraiment (`when (old.client_id is distinct from new.client_id)`, ou à l'insertion d'une fiche rattachée) : vérifie `private.peut_voir_client(new.client_id)`, puis écrit `fiche_liee`.

```sql
create or replace function private.notifier(p_dest uuid[], p_type text, p_client uuid, p_op uuid, p_tache uuid,
  p_activite bigint, p_donnees jsonb, p_lien text, p_mode text, p_cle text) returns void
language plpgsql security definer set search_path = '' as $$
begin   -- seul point d'insertion des notifications ; ne lève jamais
  insert into public.notifications (destinataire_id, type, client_id, operation_id, tache_id, activite_id,
                                    donnees, lien, email_mode, cle_dedup)
  select t.d, p_type, p_client, p_op, p_tache, p_activite, coalesce(p_donnees, '{}'), p_lien, p_mode, p_cle || ':' || t.d
    from (select distinct d from unnest(p_dest) as u(d) where d is not null) t
    join public.users us on us.id = t.d and us.actif
   where t.d is distinct from auth.uid()
  on conflict (cle_dedup) do nothing;
exception when others then
  insert into private.journal_erreurs (source, message, contexte)
  values ('notifier', sqlerrm, jsonb_build_object('type', p_type, 'operation', p_op, 'client', p_client));
end $$;

create or replace function private.clients_avant() returns trigger language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() then return new; end if;
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id)
     and not private.compte_actif(new.charge_id) then
    raise exception 'compte_inactif';
  end if;
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id
     and private.compte_actif(old.charge_id) and old.charge_id <> (select auth.uid()) and not private.is_admin() then
    raise exception 'reattribution_reservee';
  end if;
  return new;
end $$;   -- operations_avant applique les mêmes règles au référent, taches_avant la première au responsable

create or replace function private.figer_reprise() returns trigger language plpgsql set search_path = '' as $$
begin   -- version clients ; operations ajoute charge_historique et intervenants_historiques, documents notion_ref
  if private.en_reprise() or auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then new.notion_id := null; new.import_notion := null;
  else new.notion_id := old.notion_id; new.import_notion := old.import_notion; end if;
  return new;
end $$;

create or replace function private.documents_avant() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.categorie in ('fiche_renseignements','financement') then new.confidentiel := true; end if;  -- liste testée (principe 7)
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and not private.is_admin() and not private.en_reprise() then
    if old.confidentiel and not new.confidentiel then raise exception 'declassement_reserve_admin'; end if;
    if new.client_id is distinct from old.client_id then raise exception 'changement_client_interdit'; end if;
  end if;
  return new;
end $$;

create or replace function private.emails_avant() returns trigger language plpgsql set search_path = '' as $$
begin   -- SECURITY INVOKER : la lecture de documents passe par la RLS, confidentialité comprise
  if auth.uid() is null then return new; end if;   -- service_role : mails entrants de la Phase 2
  new.utilisateur_id := auth.uid();
  new.expediteur := (select u.email from public.users u where u.id = auth.uid());
  new.sens := 'sortant'; new.statut := 'en_cours'; new.erreur := null; new.envoye_le := null;
  new.created_at := now(); new.conversation_id := null; new.internet_message_id := null;
  if exists (select 1 from unnest(new.pieces_jointes) as p(id)
             where not exists (select 1 from public.documents d
                               where d.id = p.id and d.client_id = new.client_id and d.statut = 'disponible')) then
    raise exception 'piece_jointe_invalide';
  end if;
  return new;
end $$;

create or replace function private.date_etape(o public.operations, e text) returns date
language sql stable set search_path = '' as $$
  select case e when 'offre_validee' then o.date_offre_validee when 'compromis' then o.date_compromis
    when 'acte_authentique' then o.date_acte when 'travaux' then o.date_debut_travaux
    when 'decoration' then o.date_fin_travaux when 'terminee' then coalesce(o.date_livraison, o.date_revente) end $$;

create or replace function private.date_ref(o public.operations, ref text, e text) returns date
language sql stable set search_path = '' as $$
  select case ref
    when 'date_etape' then coalesce(private.date_etape(o, e), private.aujourdhui())   -- J+n : date de l'étape, sinon le jour du passage
    when 'date_compromis' then o.date_compromis when 'date_limite_pret' then o.date_limite_pret
    when 'date_accord_pret' then case when o.financement_mode = 'comptant' then o.date_compromis else o.date_accord_pret end
    when 'date_acte' then o.date_acte when 'date_debut_travaux' then o.date_debut_travaux
    when 'date_fin_travaux_prevue' then o.date_fin_travaux_prevue
    when 'date_livraison_prevue' then o.date_livraison_prevue end $$;

create or replace function private.responsable_par_defaut(p_op uuid, p_role text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from public.users u                 -- ne renvoie qu'un compte actif, sinon « à attribuer »
   where u.actif and u.id = case p_role
     when 'charge' then (select charge_id from public.operations where id = p_op)
     when 'gestion' then (select (array_agg(g.id))[1] from public.users g
                           where g.actif and 'gestion' = any (g.fonctions) having count(*) = 1)
     else coalesce((select (array_agg(m.user_id))[1] from public.operation_membres m
                     join public.users mu on mu.id = m.user_id and mu.actif
                     where m.operation_id = p_op and m.role = p_role having count(*) = 1),
                   case when p_role = 'travaux' then (select charge_id from public.operations where id = p_op) end)
   end $$;

create or replace function private.generer_taches(p_op uuid, p_rang_de int, p_rang_a int) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.operations; v_interne boolean; v_assignes uuid[]; r record;
begin
  select * into o from public.operations where id = p_op;
  if not found or private.en_reprise() then return; end if;
  select c.type_client = 'interne' into v_interne from public.clients c where c.id = o.client_id;
  perform set_config('capsul.generation', 'on', true);
  with nouvelles as (
    insert into public.taches (client_id, operation_id, modele_id, etape, titre, description, role_cible,
                               assigne_id, echeance_ref, echeance_jours, echeance, ordre)
    select o.client_id, o.id, m.id, m.etape, m.titre, m.aide, m.role_cible,
           private.responsable_par_defaut(o.id, m.role_cible), m.echeance_ref, m.echeance_jours,
           private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours, m.ordre
      from public.modeles_taches m
     where m.actif and o.nature = any (m.natures) and m.etape <> 'client'
       and private.rang_etape(m.etape) > p_rang_de and private.rang_etape(m.etape) <= p_rang_a
       and not (m.sauf_comptant and coalesce(o.financement_mode, '') = 'comptant')
       and not (m.sauf_interne and coalesce(v_interne, false))
    on conflict (operation_id, modele_id) where operation_id is not null and modele_id is not null do nothing
    returning assigne_id)
  select array_agg(assigne_id) into v_assignes from nouvelles;
  for r in select a, count(*) as nb from unnest(v_assignes) as t(a) where a is not null group by a loop
    perform private.notifier(array[r.a], 'taches_etape', o.client_id, o.id, null, null,   -- une par personne et par étape
      jsonb_build_object('nb', r.nb, 'etape', o.etape), '/operations/' || o.id || '?onglet=taches', 'rapide',
      'taches_etape:' || o.id || ':' || p_rang_a);
  end loop;
  perform set_config('capsul.generation', '', true);
end $$;
-- Le recalcul des échéances encadre son UPDATE par set_config('capsul.recalcul','on',true) puis le remet à ''.
-- revoke execute on function private.notifier(...), private.generer_taches(uuid, int, int),
--   private.responsable_par_defaut(uuid, text) from public, anon, authenticated ;
-- même chose pour private.generer_rappels() (section 6) et toutes les fonctions de trigger.
```

### 2.7 Vues et RPC
```sql
create view public.clients_liste with (security_invoker = true) as
select c.*,
  case when exists (select 1 from public.operations o where o.client_id = c.id
                     and o.statut = 'en_cours' and o.etape <> 'sous_offre') then 'sous_projet'
       when exists (select 1 from public.operations o where o.client_id = c.id and o.statut = 'en_cours') then 'sous_offre'
       when exists (select 1 from public.operations o where o.client_id = c.id and o.statut = 'standby') then 'standby'
       else c.statut end as statut_affiche,
  (c.charge_id is null or not private.compte_actif(c.charge_id)) as a_attribuer
from public.clients c;
-- operations_tableau (security_invoker) : opération, nom du client, ville, prochaine échéance non réalisée,
-- tâches ouvertes et en retard (hors standby), dernière activité (max des commentaires, événements et tâches traitées).
revoke all on public.clients_liste, public.operations_tableau from anon;
```
- `creer_client(p_client jsonb, p_contacts jsonb, p_villes uuid[])`, `security invoker`. Il crée le client, ses personnes et ses villes en une transaction, dans cet ordre :
  1. il vérifie que le chargé choisi est un compte actif ;
  2. il insère le client sans chargé ;
  3. il insère ses personnes et ses villes, ce que la RLS autorise tant que le client n'a pas de chargé ;
  4. il pose le chargé en dernier.

  Un non-admin peut ainsi créer un client pour un collègue. La fonction lit une liste explicite de colonnes, jamais `notion_id`, `import_notion` ni `stade`.

  (E13) Mise en œuvre : `acces_refuse` (42501) en premier pour un compte inactif ; clés inconnues refusées (`champ_non_autorise`) ; seules les clés présentes sont insérées, les autres prennent la valeur par défaut de la colonne ; adresses en minuscules et sans espaces autour, texte vide en null ; villes en double ignorées ; erreurs nommées (`compte_inactif`, `client_invalide`, `personnes_invalides`, `nom_obligatoire`, `ecriture_refusee`, et `origine_obligatoire` posée par `b_clients_avant`). Pour un compte connecté inactif, `b_clients_avant` ne vérifie rien (la RLS le refuse ensuite) : il n'apprend pas quels comptes sont actifs. Exécutable par `authenticated` et `service_role`.
- `clients_similaires(p_nom text, p_emails text[], p_telephones text[])`, `security definer` : vérifie `private.est_membre_actif()` en première ligne, puis renvoie au plus 5 candidats (id, nom, nom du chargé, motif, score). Score 1 si un mail ou un téléphone est identique, sinon similarité trigramme de `private.normaliser(nom)` au-dessus de 0,5. (E14) Mise en œuvre : compte inactif refusé (42501), meilleur motif par client, nom d'au moins 2 caractères, opérateur `%` pour passer par l'index trigramme `clients_nom_trgm`.
- `generer_taches_etape(p_op uuid)`, `security definer` : vérifie `private.peut_modifier_operation(p_op)` et l'absence de tâche issue d'un modèle, puis génère les tâches de l'étape en cours. Réservé aux opérations reprises de Notion.
- `confirmer_document(p_id uuid)`, `security definer` : exige `ajoute_par = auth.uid()`, le statut « televersement » et l'objet présent dans `storage.objects`, puis passe le document à « disponible » avec la taille et le type réels.
- `fusionner_clients(p_source uuid, p_cible uuid)`, `security definer`, `private.is_admin()` vérifié en première ligne.
  - Elle déplace d'abord les opérations, avec leurs fiches retenues : la cascade fait suivre leurs enfants.
  - Elle déplace ensuite les personnes, puis le fil, les tâches, les documents et les mails de niveau client, puis les fiches, les villes et les parrainages qui désignaient le client source.
  - Elle écrit un événement sur le client cible, puis supprime le client source devenu vide.
- `etat_planification()`, `security definer`, réservée aux admins : incidents des tâches planifiées sur 7 jours (section 6).
- `reserver_notifications_email(p_limite int)`, `security invoker`, réservée à `service_role`. Elle réserve les notifications de comptes actifs par `for update skip locked` et pose un verrou de 10 minutes.

```sql
revoke execute on function public.creer_client(jsonb, jsonb, uuid[]), public.clients_similaires(text, text[], text[]),
  public.generer_taches_etape(uuid), public.confirmer_document(uuid), public.fusionner_clients(uuid, uuid),
  public.etat_planification() from public, anon;
grant execute on function public.creer_client(jsonb, jsonb, uuid[]), public.clients_similaires(text, text[], text[]),
  public.generer_taches_etape(uuid), public.confirmer_document(uuid), public.fusionner_clients(uuid, uuid),
  public.etat_planification() to authenticated;
revoke execute on function public.reserver_notifications_email(int) from public, anon, authenticated;
grant execute on function public.reserver_notifications_email(int) to service_role;
```
La création d'une opération n'a pas besoin de RPC : une seule insertion, le reste est fait par les triggers. Depuis une fiche, `projects.client_id` est renseigné d'abord, puis l'opération est insérée avec `fiche_id`.

### 2.8 Ce que l'existant reçoit
- **`projects`.**
  - Nouveautés : `client_id`, `unique (id, client_id)`, la policy de lecture des fiches rattachées (section 7) et la clé composite depuis `operations`.
  - Supprimer une fiche retenue affiche « Cette fiche est liée à une opération ». Aujourd'hui, `ProjetHeader` ne fait qu'un `console.error`.
  - Les fonctions `update*` de `lib/supabase/projects.ts` passent par `ecritureVerifiee()`. Aujourd'hui, `updateProjectScenario` ferait afficher « Enregistré » sur une écriture refusée par la RLS.
  - `deleteProject` passe aussi par `ecritureVerifiee()`, et ne supprime les photos qu'après la suppression effective de la ligne.
  - `duplicateProject` lit la source par `getFicheConsultation()`, sous la seule RLS. Aujourd'hui, `getProjectById` filtre sur `charge_id` : la fiche d'un collègue ne se lit pas, et l'échec reste muet. La copie recopie `client_id` et affiche « N photos non copiées » quand `copierPhotosProjet` signale des échecs.
  - En consultation, `ProjetHeader` n'affiche que « Dupliquer » et les téléchargements.
- **`project_images` et bucket `project-images`** : écriture limitée au propriétaire de la fiche, lecture du bucket pour l'équipe active (2.1). Un collègue lit les photos d'une fiche rattachée, il ne peut ni en ajouter ni en supprimer.
- **`users`** : `actif`, `fonctions`, et `users_select` selon le point 6 de la section 7. Toujours aucune écriture via l'API.
- **`villes`** :
  - policies réécrites avec une clause `to` explicite (2.1) ;
  - référencée par `client_villes` et `operations`, en `RESTRICT` ;
  - le message de `supprimerVille()` devient « Des fiches, des opérations ou des clients utilisent cette ville. ».
- **Libellés**, derrière le drapeau de bascule (section 9) : « Nouveau projet » devient « Nouvelle fiche » (`Sidebar.tsx`, `app/projets/page.tsx`, `app/projets/nouveau/page.tsx`, `RecapSticky.tsx`).
  - « Aucun projet… » devient « Aucune fiche… ».
  - « Modifier le projet » et « Supprimer le projet » deviennent « Modifier la fiche » et « Supprimer la fiche » (`ProjetHeader.tsx`, `app/projets/[id]/modifier/page.tsx`).
  - Le fil d'Ariane « Projets » devient « Fiches », et « Aucun projet ne l'utilise » devient « Aucune fiche ne l'utilise » (`app/villes/[id]/page.tsx`).
- **Enregistrement automatique** : `useEnregistrementAuto` et `IndicateurEnregistrement` passent dans un module partagé (`lib/hooks/enregistrementAuto.ts`), réexportés par `components/projects/simulateur.tsx` pour `ScenarioPanel` et `ImmeublePanel`.

### 2.9 Calendrier des migrations
| Sprint | Migrations |
|---|---|
| 1 | Socle (2.1), avec l'annuaire (section 7, point 6, E9) ; squelette (toutes les tables de 2.2 à 2.5, fermées) ; droits de l'option retenue pour clients, contacts, client_villes et partenaires, avec les triggers de garde `b_audit`, `b_clients_avant`, `b_figer_reprise` et `b_dates` (E12) ; `creer_client`, `clients_similaires` (E13, E14). En production depuis le 4 décembre 2026 |
| 2 | Policies d'operations, operation_membres, operation_partenaires, activites et des fiches rattachées ; triggers d'opération et de client, sans notification ni génération de tâches ; événements ; vues ; `fusionner_clients` |
| 3 | `private.notifier`, triggers de commentaires et de mentions, notifications des triggers du sprint 2, Realtime, `pg_cron`, `pg_net`, Vault, `capsul-controle`, `etat_planification`, `reserver_notifications_email` |
| 4 | Amorçage des modèles, policies de taches, `generer_taches`, triggers d'opération et de client complétés, `generer_rappels`, Realtime sur taches, `generer_taches_etape` |
| 5 | Bucket `documents` et ses policies, `confirmer_document`, triggers des documents et des mails |

## 3. Étapes, jalons et tâches

### Étapes et statut
L'ordre des étapes est fixe. Il est défini une fois dans `ETAPES` (`lib/data/suivi.ts`) et dans `private.rang_etape`, et un test compare les deux listes.
- **Avancer et reculer.** On avance librement, étapes sautées comprises. On peut reculer, avec une confirmation : cela ne crée rien et ne supprime rien.
- **Standby** garde l'étape. Les rappels de jalons sont suspendus, et les tâches de l'opération sortent des retards et des rappels jusqu'à la reprise.
- **Abandonner** demande un motif : offre refusée, financement refusé, rétractation du client, rétractation du vendeur, doublon, autre. Les tâches encore ouvertes passent « sans objet ». Le motif « archivé dans Notion » est réservé à la reprise.
- **Pas d'étape Finalisation** : ses tâches naissent au passage en Terminée, pour que « 115 terminées » garde son sens. **Pas d'étape Revente** : pour un achat-revente, Terminée veut dire « revendu ». Ces deux choix sont des questions pour Lucas (section 13). Les tâches d'une opération terminée restent dans Aujourd'hui et dans les rappels jusqu'à ce qu'elles soient faites.
- **Fin du dernier dossier d'un client.** Quand sa dernière opération en cours se termine, Studio demande : « Le client cherche-t-il un autre bien ? ». Oui : Libre, pour un prochain projet supp. Non : Terminé. Aucun trigger ne réécrit un statut saisi.
- **Première fiche.** Rattacher une première fiche à un client Libre propose, en un appui, de le passer en Sous proposition.

### Jalons : la feuille de changement d'étape
Le bouton « Passer à : Compromis » ouvre une feuille en bas d'écran. La date de l'événement est obligatoire, préremplie à aujourd'hui. Les dates prévues sont facultatives, mais proposées.
- Offre validée : date de l'offre validée, compromis prévu (ajouté le 5 décembre 2026 pour la vue Gantt).
- Compromis : date du compromis, limite d'obtention du prêt (ou « Achat comptant »), acte prévu.
- Acte authentique : date de l'acte, début des travaux si connu.
- Travaux : début des travaux, fin prévue.
- Décoration : fin des travaux, livraison prévue.
- Terminée : date de livraison (locatif, RP), ou date et prix de revente (achat-revente).

Le bouton « Financement obtenu » apparaît sur une opération en Compromis. Il pose la date d'accord et, en option, le montant du prêt. Il coupe les alertes de condition de prêt.

Deux montants reçus par Capsul se saisissent dans l'onglet Infos, bloc Financement et honoraires : la rétro-commission de l'entreprise de rénovation, en cochant la tâche 28, et la commission du courtier, à réception du versement de VANETYS. Vides tant qu'ils ne sont pas connus, ils servent aux statistiques de partenaires de la Phase 3.

### Génération des tâches
- **Un seul chemin.** Les tâches sont créées en base, dans la transaction du changement d'étape (`private.generer_taches`). La saisie à l'écran, la reprise et un futur webhook passent ainsi par le même chemin.
- **Sans doublon.** La génération peut être rejouée sans rien dupliquer (index uniques et `on conflict do nothing`).
- **Filtres.** Les modèles se filtrent par nature (locatif, RP, achat-revente). Deux exclusions s'ajoutent : achat comptant (tâches 18 et 19 : rien à financer) et client interne (tâches 43 et 44 : les achats-reventes de Lucas).
- **Échéance.** J+n compte n jours après la date de l'étape, celle saisie dans la feuille de changement d'étape, et non après le jour du clic : une étape saisie avec quelques jours de retard ne décale rien.
  - Si l'étape a été sautée sans date, on compte à partir du jour du passage.
  - Les autres échéances partent d'une date de référence : accord de prêt, fin des travaux prévue, livraison prévue… Si cette date manque, l'échéance reste vide et se calcule quand la date arrive.
  - Une échéance est recalculée quand sa date de référence bouge, sauf si quelqu'un l'a changée à la main. Le recalcul ne touche que les tâches dont la date de référence a changé.
- **Responsable par défaut.**
  - Chargé : le référent de l'opération (le chargé du client pour les tâches de création du client).
  - Déco : la déco de l'opération.
  - Travaux : l'intervenant « travaux », à défaut le référent.
  - Gestion : la seule personne qui a cette fonction (Alvin).
  - Sinon, ou si la personne trouvée n'a plus de compte actif, la tâche est « à attribuer », visible des admins. C'est le cas, par exemple, des tâches de la déco sur un achat-revente sans déco.
- **Notification.** Une par personne et par changement d'étape (« Compromis, 12 rue X : 4 tâches pour vous »), jamais une par tâche.
- **Opérations reprises.** Les opérations reprises de Notion n'ont aucune tâche. Le bouton « Générer les tâches de l'étape en cours » les crée à la demande, une seule fois.

### Modèles de tâches (45, plus 1 pour les achats-reventes)
Les modèles sont insérés par la migration du sprint 4, après une validation ligne à ligne par Lucas. Un admin peut les modifier ensuite. Format : titre (responsable, échéance ; restrictions).

**Création du client** (J+n à partir de la date de signature du contrat)
1. Récupérer la fiche de renseignements et les documents (chargé, J+7).
2. Envoyer une première sélection de biens par mail (chargé, J+14).

**Sous offre**
3. Contrôler les 5 points essentiels au compromis (chargé, J+2 ; liste dans l'aide).
4. Déposer l'offre signée par le client (chargé, J+1).

**Offre validée (environ 2 semaines)**
5. Déposer l'offre contresignée (chargé, J+1).
6. Créer le groupe WhatsApp (chargé, déco, Lucas, client) et coller le lien d'invitation (chargé, J+1).
7. Transmettre à l'agent ou au vendeur la CNI, le plan de financement et les coordonnées du notaire (chargé, J+3).
8. Faire établir le devis travaux sur Obat d'après le cahier des charges du client (chargé, J+7).
9. Vérifier le cahier des charges avant l'artisan (travaux, J+9).
10. Devis ameublement, offre LLD ou LCD (déco, J+10 ; locatif, RP).
11. Valider le financement des meubles avec le client (chargé, J+10 ; locatif, RP).
12. Placer le chantier dans le rétroplanning (travaux, J+10).
13. Étudier le projet de compromis avec le client (chargé, J+12).
14. Organiser la signature, en présence ou par procuration (chargé, J+12).
15. Bloquer les budgets avec le client, le courtier, le décorateur, les artisans et le notaire (chargé, J+14).

**Compromis (environ 3 mois)**
16. Rappeler la date de démarrage à l'entreprise de rénovation (chargé, J+3).
17. Reporter les dates du compromis, de la condition de prêt et de l'acte prévu dans le rétroplanning chantier (travaux, J+3).
18. Lancer le dossier de financement, avec le courtier partenaire ou la banque du client (chargé, J+3 ; sauf achat comptant ; propose le courtier).
19. Mise en relation avec le partenaire assurance de prêt (chargé, J+7 ; sauf achat comptant ; propose l'assurance).
20. Prise de cotes ou visite virtuelle hors Reims (déco, J+14).
21. Faire régler le devis ameublement pour lancer les 3D (déco, J+21 ; locatif, RP).
22. Envoyer la 1re facture d'acompte travaux sur Obat (travaux, J+21).
23. Collecter les 2 devis signés (chargé, accord de prêt + 11 j, après le délai de réflexion de 10 jours ; achat comptant : compromis + 11 j).

**Acte authentique**
24. Récupérer les clés et faire un double (chargé, J+2).
25. Refacturer le double des clés (gestion, J+7).
26. Ouvrir l'électricité, numéro PRM (chargé, J+3).
27. Confirmer la date précise de démarrage, acompte reçu (travaux, J+3).

**Travaux**
28. Facture de rétro-commission à l'entreprise de rénovation, montant reporté sur l'opération (gestion, J+7).
29. Facture de suivi de chantier au client (gestion, J+7).
30. Envoyer la liste de matériaux aux artisans (déco, J+3).
31. Réaliser les 3D si le devis ameublement est réglé (déco, J+14 ; locatif, RP).
32. Vérifier les finitions (travaux, fin prévue - 2 j).
33. Déclencher le dernier acompte, chantier terminé seulement (travaux, fin prévue).
34. Mettre le bien en vente (chargé, fin prévue + 7 j ; achat-revente).

**Décoration (environ 6 semaines ; locatif, RP)**
35. Moodboard (déco, J+7).
36. Liste shopping (déco, J+14).
37. Passer les commandes après règlement (déco, J+21).
38. Planifier les livraisons et les monteurs (déco, J+24).
39. Organiser le ménage (déco, livraison prévue - 1 j).
40. Vérifier le règlement total, facture de complément si besoin (gestion, livraison prévue).
41. Vérifier que le ménage est passé, puis informer le client de la livraison (chargé, livraison prévue).

**Terminée (environ 3 mois)**
42. Passation à l'agence partenaire de gestion locative (chargé, J+7 ; locatif ; propose l'agence).
43. Envoyer puis analyser le questionnaire de satisfaction (chargé, J+7 ; sauf client interne).
44. Avis Google, recommandation, envie de réinvestir (chargé, J+30 ; sauf client interne).
45. Proposer les partenaires assurance et expert-comptable (chargé, J+30 ; locatif ; propose l'expert-comptable).
46. Photos et contenu réseaux sociaux (déco, J+14).

Au passage en Compromis, une opération locative ou RP financée reçoit donc 8 tâches (16 à 23), et 6 en achat comptant.

**Retirés de la checklist Notion, car remplacés par un automatisme**
- Négociation et validation de l'offre, signature du compromis : ce sont des changements d'étape.
- Suivi toutes les deux semaines et « financement validé ? » : alertes de dates et bouton « Financement obtenu ».
- Suivi hebdomadaire du chantier : il reste dans le groupe WhatsApp.

« Ménage passé », de l'ancienne phase Finalisation, est fusionné dans la tâche 41.

### Suivi des tâches à l'écran
- Sur l'opération, les tâches sont groupées par étape. L'étape en cours est ouverte, les étapes passées sont repliées avec leur reste (« 2 non faites »).
- Une case de 44 px : un appui marque la tâche faite, annulable pendant 5 secondes.
- Le menu ou un appui long permet de réattribuer, de changer l'échéance (Aujourd'hui, Demain, Lundi, date) ou de passer en sans objet. « Tout passer en sans objet » vaut pour une étape entière.
- Une tâche issue d'un modèle ne se supprime pas : elle passe « sans objet ». Une tâche libre (titre, responsable, échéance, en trois appuis) peut être supprimée par son auteur.
- Pour les quatre tâches marquées « propose », une ligne discrète, par exemple « Choisir le courtier », reste sur la tâche cochée. Elle est facultative et remplit le bloc Partenaires de l'opération.

## 4. Fil d'activité, commentaires et mentions

- **Un fil par client**, filtrable par opération. La fiche opération montre son fil, la fiche client montre tout (`client_id` est sur chaque ligne). Pagination par 30. Filtres : Tout, Commentaires, Événements.
- **Événements**, écrits uniquement par les triggers, une ligne par enregistrement :
  - client créé, statut ou chargé du client changé ;
  - opération créée, étape, statut (avec motif), référent ;
  - dates et montants modifiés (« Acte prévu : 12/03 → 26/03 ») ;
  - intervenant ajouté ou retiré (« Florian a rejoint l'opération »), partenaire ajouté ;
  - tâche créée depuis un commentaire, document ajouté ou supprimé, mail envoyé, fiche liée ;
  - reprise Notion, avec les valeurs brutes.

  Les tâches cochées ne vont pas dans le fil : la tâche garde qui l'a faite, et quand.
- **Textes** composés par `lib/data/activites.ts` à partir du code et des données. Un libellé renommé se met à jour dans tout l'historique.
- **Horodatage par la base** : l'heure d'un commentaire, d'un document ou d'un mail est celle du serveur, jamais celle du téléphone. Un commentaire ne peut pas être antidaté ni postdaté.
- **Commentaires.**
  - Texte brut de 5 000 caractères au plus, liens cliquables (`rel="noopener noreferrer"`), aucun HTML stocké.
  - Modifiables par leur auteur, avec la mention « modifié ».
  - Un commentaire retiré affiche « message supprimé ». Son texte et ses mentions sont effacés en base, et il ne se modifie plus.
  - Le brouillon est gardé en `localStorage` par opération (dans un `try/catch`), et n'est effacé qu'après confirmation de la base.
  - Le composeur est posé au-dessus du clavier (`--cs-clavier`).
- **Notes d'appel ou de rendez-vous** : un commentaire sur le client. Pas de formulaire dédié, puisque la base « Interactions client » n'a reçu que 5 entrées.
- **Mentions.**
  - « @ » propose les comptes actifs et insère un jeton `<@uuid>`, affiché « @Eloïse » avec le nom actuel.
  - Le trigger ne garde que les comptes actifs autres que l'auteur.
  - Une mention ajoutée en modifiant un commentaire ne prévient que la nouvelle personne.
- **« En faire une tâche »** sur un commentaire : tâche attribuée à la personne mentionnée, avec un lien vers le commentaire, qui doit concerner le même client. L'événement « tâche créée » s'inscrit dans le fil.
- **Point chantier, facultatif.**
  - Un bouton préremplit Avancement, Observations et Avis du client, avec des photos jointes (documents de catégorie `photo`, convertis par `ensureJpeg`).
  - Il sert à garder au dossier ce qui doit se retrouver plus tard : réserves, relevé de compteur, livraison.
  - Personne n'est invité à recopier WhatsApp, et aucun rappel n'existe.
- **Temps réel.**
  - La page ouverte s'abonne aux insertions de `activites` filtrées sur son `operation_id` (ou son `client_id`), sous la RLS de l'utilisateur.
  - Le fil est relu au statut `SUBSCRIBED`, au retour au premier plan (`visibilitychange`) et au retour du réseau (`online`), car Safari coupe la connexion en arrière-plan.

## 5. Documents

> **Mise en œuvre, 28 décembre 2026** : `docs/v2/sprint-5/README.md` et la migration `v2_documents` font foi. Ce qui change par rapport à ce texte : 50 Mo par fichier au lieu de 25 ; une suppression passe par une corbeille de 30 jours ; un document s'ouvre par `/documents/<id>`, qui revérifie les droits et relaie le fichier, sans lien de 60 secondes ; la personne qui a ajouté un document peut aussi le déclasser ; on ne se nomme pas soi-même référent chez un client qui a un chargé actif (`referent_reserve`) ; les photos dans le fil viendront plus tard.

- **Stockage.**
  - Table `documents` et bucket privé `documents` : 25 Mo par fichier ; PDF, JPEG, PNG, WebP, Word, Excel.
  - Chemin `<document_id>/<nom-normalise.ext>`, imposé par une contrainte. L'accès se décide par la ligne, et corriger un rattachement ne déplace aucun fichier.
  - Aucun document client dans les buckets publics `project-images` et `villes`.
- **Catégories** : fiche de renseignements, offre, compromis, financement, devis, fiche projet, acte, facture, plan, photo, autre.
- **Pièces confidentielles.**
  - La fiche de renseignements et les pièces de financement sont confidentielles. La base l'impose, quel que soit le chemin d'écriture : écran, reprise ou futur webhook.
  - Elles sont lisibles seulement par le chargé du client, le référent de l'une de ses opérations et les admins, en base comme dans le stockage. Rejoindre une opération ne suffit pas. Reprendre un dossier sans chargé actif donne accès à ses pièces : c'est le but, et le fil garde qui l'a repris.
  - Seul un admin peut déclasser un document. Personne ne peut changer le client d'un document.
  - Pas de pièce d'identité dans Studio par défaut (section 13).
- **Dépôt en 3 temps** (`lib/supabase/documents.ts`, `ajouterFichier`) :
  1. Préparation : les images passent par `ensureJpeg()` (HEIC d'iPhone, 2 400 px, JPEG 85 %) ; contrôle de la taille et du type.
  2. Insertion de la ligne au statut « televersement », avec un id issu de `crypto.randomUUID()`.
  3. Envoi direct du navigateur vers le stockage. La policy exige la ligne en attente, du même auteur et au même chemin. L'envoi ne passe pas par Vercel, qui limite le corps d'une requête à 4,5 Mo. Puis appel de `confirmer_document`, qui vérifie que le fichier existe et relève sa taille réelle.

  Une ligne restée en « televersement » n'est visible que de son auteur. Elle est purgée après 24 heures, sans aucune trace dans le fil.
- **Lecture** : `GET /api/documents/[id]`, route serveur avec session obligatoire.
  - La route lit la ligne sous RLS, confidentialité comprise, crée un lien signé de 60 secondes avec le client Supabase de l'utilisateur, puis redirige (302).
  - Aucun lien signé n'est stocké. Un lien interne collé dans un commentaire reste valable, puisqu'il est revérifié à chaque clic.
- **Suppression.**
  - Par son auteur ou par une personne qui peut modifier le client, avec confirmation.
  - La route supprime la ligne sous RLS et lit le chemin renvoyé par cette suppression. Elle supprime ensuite ce fichier avec la clé service, jamais un chemin envoyé par le navigateur.
  - Aucune policy de suppression ni de remplacement sur le stockage depuis le navigateur.
- **Liens fixes** sur l'opération, à un appui : groupe WhatsApp, dossier Canva, plan 3D HomeByMe. Conventions partenaires : `partenaires.lien_convention`, un lien vers Microsoft 365.
- **Fiche figée.**
  - La génération de `app/api/projets/[id]/fiche/route.ts` est extraite dans `genererFichePdf(supabase, projectId)`, importée par la route actuelle et par l'envoi Graph.
  - Au passage en Compromis, le bouton « Archiver la fiche » range le PDF en « fiche projet ».
  - Les chiffres montrés au client restent ainsi figés, alors que le simulateur continue de s'enregistrer tout seul.

## 6. Notifications et rappels

**Dans l'application.** La table `notifications` n'est remplie que par `private.notifier()`, appelée par les triggers et par la fonction de rappels. Personne n'a le droit d'y insérer. Une notification qui échoue (destinataire absent ou inactif, doublon) est ignorée ou journalisée, et ne fait jamais échouer le commentaire ou le changement d'étape qui l'a produite.

| Événement | Qui est prévenu | Mail |
|---|---|---|
| Mention | la personne mentionnée (sauf l'auteur) | rapide |
| Commentaire sur une opération | les intervenants, sauf l'auteur et les mentionnés | non |
| Commentaire sur le client lui-même | son chargé, s'il en a un | non |
| Tâche attribuée par quelqu'un d'autre | le responsable | rapide |
| Tâches créées par un changement d'étape | chaque responsable, une notification groupée | rapide |
| Étape ou statut changé par un autre | le référent et la déco, s'il y en a une | non |
| Quelqu'un rejoint l'opération | le référent | non |
| Échéance de dossier | voir les rappels | résumé, sauf prêt à J-2 |

Seuls les comptes actifs reçoivent une notification : rien ne part vers la boîte d'un ancien collaborateur.

- `AppLayout` s'abonne aux insertions de `notifications` filtrées sur `destinataire_id = moi` (hook `useNotifications()` dans `components/layout/navigation.ts`, à côté de `useUtilisateur()`).
- Une pastille sur la cloche (barre latérale) et sur l'onglet Aujourd'hui est annoncée par `aria-live="polite"`. Un message bref s'affiche pour les mentions et les attributions.
- Le compteur est relu au statut `SUBSCRIBED`, sur `visibilitychange`, sur `online`, et toutes les 5 minutes tant que l'onglet est visible.
- Ouvrir une notification pose `lue_le`. « Tout marquer comme lu » existe. Depuis le 31 décembre 2026 (demande d'Alvin, `docs/v2/sprint-3/README.md`, section 7) : chaque alerte dit d'elle-même ce qui arrive (quelle échéance et dans combien de jours, quelles tâches et pour quand), et une notification lue se remet en non lue. Les admins ne reçoivent pas chaque changement d'étape en temps réel : ils l'ont dans leur résumé.

**Par mail (Resend, `Capsul Studio <studio@capsul-france.com>`)**
- **Mail rapide** : pour une notification `rapide` non lue depuis plus de 5 minutes, de 7 h à 20 h (heure de Paris). Un seul mail par personne, qui regroupe tout ce qui est en attente. Si la notification a été lue dans l'application entre-temps, aucun mail ne part.
- **Résumé du matin**, à 7 h 30 du lundi au vendredi : tâches en retard, du jour et de la semaine ; échéances de dossier à 15 jours ; mentions non lues. Rien n'est envoyé si tout est vide, et rien n'est répété de ce qui est déjà parti en mail rapide.
- **Variante admin** : opérations par étape, échéances de l'équipe à 15 jours, tâches à attribuer, comptes en attente d'activation, clients « à compléter ». Le lundi, en plus : dossiers en cours sans activité depuis 21 jours, mails en échec, incidents des tâches planifiées.
- Pas de pixel de suivi, pas de montant ni de document dans les mails : des noms de dossiers et des liens.
- Pas de notification push : Studio reste un site (choix d'Alvin), et le mail lu dans l'application Outlook du téléphone en tient lieu.
- Pas de préférences individuelles en Phase 1 (section 13).

**Rappels planifiés** (`private.generer_rappels()`, toutes les heures de 6 h à 21 h, heure de Paris)
- **Tâches dues aujourd'hui ou en retard** : une notification `taches_du_jour` par personne et par jour. Les tâches d'une opération en standby n'en font pas partie.
- **Condition de prêt** à J-21, J-7 et J-2, tant que l'accord n'est pas saisi (sauf achat comptant) : le référent et les admins.
- **Autres jalons** : acte prévu à J-14 (référent) ; début des travaux à J-2 (référent et responsable travaux) ; livraison prévue à J-7 (déco et référent).
- **Seuils franchis, pas dates exactes.** Chaque passage envoie le seuil le plus proche déjà franchi et pas encore envoyé. Une limite de prêt saisie à J-5 produit tout de suite l'alerte « J-7 », puis « J-2 » le moment venu. Un passage manqué est rattrapé à l'heure suivante, et une date déplacée donne de nouveaux rappels.
- **Rappels de jalons** : jamais pour une opération en standby, terminée ou abandonnée. Les tâches d'une opération terminée restent rappelées jusqu'à ce qu'elles soient faites.

**Mécanique (Alvin)**
```sql
create or replace function private.generer_rappels() returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_jour date := private.aujourdhui();
begin
  if extract(hour from now() at time zone 'Europe/Paris') not between 6 and 20 then return; end if;
  for r in select t.assigne_id, count(*) as nb
             from public.taches t left join public.operations o on o.id = t.operation_id
            where t.statut = 'a_faire' and t.echeance <= v_jour and t.assigne_id is not null
              and coalesce(o.statut, 'en_cours') not in ('standby', 'abandonnee')
            group by t.assigne_id loop
    perform private.notifier(array[r.assigne_id], 'taches_du_jour', null, null, null, null,
      jsonb_build_object('nb', r.nb), '/aujourdhui', 'resume', 'taches_du_jour:' || v_jour);
  end loop;
  for r in
    select o.id, o.client_id, j.jalon, j.date_jalon, j.dest,
           (select min(s) from unnest(j.seuils) as s where j.date_jalon - v_jour <= s) as seuil
      from public.operations o
      cross join lateral (values
        ('limite_pret', o.date_limite_pret, array[21, 7, 2],
           case when o.date_accord_pret is null and coalesce(o.financement_mode, '') <> 'comptant'
                then o.charge_id || array(select u.id from public.users u where u.role = 'admin') end),
        ('acte', o.date_acte_prevue, array[14],
           case when o.date_acte is null then array[o.charge_id] end),
        ('debut_travaux', o.date_debut_travaux, array[2],
           case when private.rang_etape(o.etape) < private.rang_etape('travaux') then o.charge_id
                || array(select m.user_id from public.operation_membres m where m.operation_id = o.id and m.role = 'travaux') end),
        ('livraison', o.date_livraison_prevue, array[7],
           case when o.date_livraison is null then o.charge_id
                || array(select m.user_id from public.operation_membres m where m.operation_id = o.id and m.role = 'deco') end)
      ) as j(jalon, date_jalon, seuils, dest)
     where o.statut = 'en_cours' and j.dest is not null
       and j.date_jalon - v_jour between 0 and (select max(s) from unnest(j.seuils) as s)
  loop
    perform private.notifier(r.dest, 'echeance', r.client_id, r.id, null, null,
      jsonb_build_object('jalon', r.jalon, 'date', r.date_jalon, 'jours', r.date_jalon - v_jour),
      '/operations/' || r.id, case when r.jalon = 'limite_pret' and r.seuil = 2 then 'rapide' else 'resume' end,
      'echeance:' || r.jalon || ':' || r.id || ':' || r.date_jalon || ':j' || r.seuil);
  end loop;
end $$;
```
La clé de déduplication contient le jalon, la date et le seuil : un rappel n'est créé qu'une fois, même si la fonction tourne toutes les heures.

Tâches planifiées (`pg_cron` en UTC, d'où les plages horaires et une garde sur l'heure de Paris ; `pg_net` ; secrets `studio_url`, `cron_secret` et, sur la branche de recette, `vercel_bypass` dans Vault) :

| Tâche | Horaire (UTC) | Rôle |
|---|---|---|
| `capsul-rappels` | `5 * * * *` | `private.generer_rappels()`, qui ne fait rien hors de 6 h à 21 h à Paris |
| `capsul-notifications` | `*/5 * * * *` | appelle `/api/cron/notifications` seulement s'il y a des mails rapides en attente, de 7 h à 20 h à Paris |
| `capsul-resume` | `30 5-9 * * 1-5` | appelle `/api/cron/resume` ; la route n'envoie qu'à partir de 7 h 30 à Paris, et une seule fois par personne et par jour (`private.resumes_envoyes`) : les passages suivants servent de rattrapage |
| `capsul-controle` | `20 * * * *` | copie dans `private.journal_cron` les appels HTTP de l'heure qui n'ont pas répondu 200 (`net._http_response`) et les tâches planifiées en échec (`cron.job_run_details`) |
| `capsul-menage` | `15 2 * * *` | supprime en SQL les notifications lues depuis plus de 90 jours et les journaux de plus de 90 jours, puis appelle `/api/cron/menage` pour les envois de documents avortés (ligne et fichier) |

- **Appels HTTP.** `net.http_post` reçoit un délai de 30 secondes (5 par défaut, trop court pour un envoi de mails groupé) et les en-têtes `Authorization: Bearer <cron_secret>`, plus `x-vercel-protection-bypass` sur la branche de recette, dont les previews sont protégées par Vercel. `studio_url` y vise une adresse stable (alias de la branche git de recette), jamais l'adresse d'un déploiement.
- **Pannes visibles.** `pg_net` est asynchrone : une tâche planifiée est notée réussie dès que la requête est en file, même si la route répond 401 ou 500. D'où `capsul-controle` et `etat_planification()`. Un incident des dernières 24 heures affiche un bandeau rouge aux admins dans Studio. Cette alerte ne dépend pas des routes qui seraient en panne.
- **Routes `/api/cron/*`.**
  - Elles sont ajoutées aux `publicPaths` de `proxy.ts`. Sinon le middleware renvoie une redirection vers `/login`, et rien ne part, sans aucune erreur visible.
  - Chaque route compare son en-tête `Authorization` au secret à temps constant (`timingSafeEqual`), et répond 500 si la variable manque.
  - Elles utilisent un client service (`lib/supabase/admin.ts`, `import 'server-only'`).
- **Envoi des mails rapides.** La route réserve les notifications par `reserver_notifications_email()`, avec un verrou de 10 minutes. L'envoi porte un en-tête `Idempotency-Key` par lot. En cas d'erreur, le verrou est levé et une nouvelle tentative a lieu au passage suivant. À 5 échecs, le mail est listé dans le résumé admin.

## 7. Droits d'accès : options à décider ensemble

Alvin et Lucas sont admins. Le reste se décide ensemble. Les trois options partagent le même schéma et les mêmes policies : seuls changent les corps de deux fonctions, `private.peut_voir_client()` et `private.peut_modifier_client()`. L'option 3 ajoute en plus deux réglages (voir plus bas). Passer d'une option à l'autre est une migration de quelques lignes, sans déplacer de données.

### Socle commun aux trois options
- **Comptes.** Domaine vérifié côté serveur, comptes inactifs à la création, `private.est_membre_actif()` dans toutes les policies. Jamais `auth.jwt() ->> 'role'`.
- **Fil.** Chacun commente ce qu'il voit et ne modifie que ses propres commentaires. Les événements ne viennent que des triggers. Chacun ne lit que ses notifications.
- **Pièces confidentielles.** Le chargé du client, le référent de l'une de ses opérations et les admins, dans les trois options. C'est un droit qu'on ne peut pas s'accorder soi-même : rejoindre une opération ne le donne pas, et un chargé ou un référent actif ne change que par lui-même ou par un admin (section 2.6).
- **Rien ne s'efface** (principe 12, et point 7 ci-dessous).
  - Une opération créée par erreur passe « abandonnée », avec le motif doublon ou autre.
  - Deux clients en double se fusionnent par une fonction réservée aux admins (`fusionner_clients`, 2.7).
  - Un modèle de tâche ou un partenaire se désactive.
  - Aucune policy de suppression n'existe sur les clients, les opérations ni les modèles de tâches, admins compris. Les clés en `RESTRICT` protègent aussi d'une suppression faite à la main dans le dashboard.
- **Effacement RGPD** (demande d'un client) : une procédure SQL écrite, jouée par Alvin dans une transaction.
  - Le client est anonymisé (« Client effacé »). Ses personnes, ses documents (lignes et fichiers) et ses mails sont supprimés. Le texte de ses commentaires, ses notes et les valeurs brutes reprises de Notion sont vidés.
  - Ses opérations et leurs événements restent pour les statistiques, sans donnée personnelle.
- **Fiches non rattachées** : toujours privées à leur auteur (`projects_owner` inchangée).

```sql
create or replace function private.est_intervenant_client(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients c where c.id = p_client and c.charge_id = (select auth.uid()))
      or exists (select 1 from public.operation_membres m join public.operations o on o.id = m.operation_id
                  where o.client_id = p_client and m.user_id = (select auth.uid())) $$;
create or replace function private.peut_voir_confidentiel(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.est_membre_actif() and (private.is_admin()
    or exists (select 1 from public.clients c where c.id = p_client and c.charge_id = (select auth.uid()))
    or exists (select 1 from public.operations o where o.client_id = p_client and o.charge_id = (select auth.uid()))) $$;
create or replace function private.peut_modifier_operation(p_op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.peut_modifier_client((select client_id from public.operations where id = p_op)) $$;

-- Policies, écrites une seule fois
create policy clients_lire on public.clients for select to authenticated using (private.peut_voir_client(id));
create policy clients_creer on public.clients for insert to authenticated with check ((select private.est_membre_actif()));
create policy clients_modifier on public.clients for update to authenticated
  using (private.peut_modifier_client(id)) with check (private.peut_modifier_client(id));
-- contacts, client_villes, operations : lecture peut_voir_client(client_id) ;
--   insertion, modification (et suppression pour contacts et client_villes) peut_modifier_client(client_id).
-- Aucune policy delete sur clients, operations, modeles_taches.
create policy operation_membres_lire on public.operation_membres for select to authenticated
  using (exists (select 1 from public.operations o where o.id = operation_id));   -- la RLS d'operations s'applique
create policy operation_membres_ajouter on public.operation_membres for insert to authenticated with check (
  role <> 'charge' and (                                    -- le référent est posé par trigger, jamais à la main
    (user_id = (select auth.uid()) and role = 'suivi' and exists (select 1 from public.operations o where o.id = operation_id))
    or private.peut_modifier_operation(operation_id)));     -- « Rejoindre », ou ajout par qui peut modifier
create policy operation_membres_retirer on public.operation_membres for delete to authenticated using (
  role <> 'charge' and (user_id = (select auth.uid()) or private.peut_modifier_operation(operation_id)));
-- operation_partenaires : lecture comme operation_membres ; ajout et retrait peut_modifier_operation(operation_id)
-- partenaires : lecture, ajout et modification sous est_membre_actif() ; modeles_taches : lecture par l'équipe,
--   insertion et modification sous is_admin() (points 8 et 10).
create policy taches_lire on public.taches for select to authenticated using (private.peut_voir_client(client_id));
create policy taches_creer on public.taches for insert to authenticated with check (
  private.peut_voir_client(client_id) and modele_id is null and statut = 'a_faire'
  and (activite_source_id is null or exists (select 1 from public.activites a
        where a.id = activite_source_id and a.client_id = taches.client_id)));
create policy taches_modifier on public.taches for update to authenticated
  using (assigne_id = (select auth.uid()) or created_by = (select auth.uid()) or private.peut_modifier_client(client_id))
  with check (private.peut_voir_client(client_id));
-- b_taches_avant (2.6) : pour un non-admin, client, opération, modèle, étape et commentaire source ne changent pas
create policy taches_supprimer on public.taches for delete to authenticated
  using (modele_id is null and (created_by = (select auth.uid()) or (select private.is_admin())));
create policy activites_lire on public.activites for select to authenticated using (private.peut_voir_client(client_id));
create policy activites_commenter on public.activites for insert to authenticated with check (
  type = 'commentaire' and auteur_id = (select auth.uid()) and private.peut_voir_client(client_id));
revoke update on public.activites from authenticated;
grant update (contenu, supprime_le) on public.activites to authenticated;
create policy activites_mes_commentaires on public.activites for update to authenticated
  using (type = 'commentaire' and auteur_id = (select auth.uid()) and supprime_le is null)
  with check (auteur_id = (select auth.uid()));
create policy documents_lire on public.documents for select to authenticated using (
  (select private.est_membre_actif()) and (
    (statut = 'televersement' and ajoute_par = (select auth.uid()))        -- son propre envoi en cours
    or (statut = 'disponible' and private.peut_voir_client(client_id)
        and (not confidentiel or private.peut_voir_confidentiel(client_id)))));
create policy documents_deposer on public.documents for insert to authenticated with check (
  private.peut_voir_client(client_id) and ajoute_par = (select auth.uid()) and statut = 'televersement');
create policy documents_modifier on public.documents for update to authenticated   -- colonnes limitées (2.5)
  using (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id))
  with check (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id));
create policy documents_supprimer on public.documents for delete to authenticated
  using (ajoute_par = (select auth.uid()) or private.peut_modifier_client(client_id));
create policy emails_lire on public.emails for select to authenticated using (private.peut_voir_client(client_id));
create policy emails_envoyer on public.emails for insert to authenticated with check (
  private.peut_modifier_client(client_id));                 -- expéditeur, statut et pièces jointes imposés par b_emails_avant
create policy projects_lire_rattachees on public.projects for select to authenticated
  using (client_id is not null and private.peut_voir_client(client_id));          -- s'ajoute à projects_owner
create policy project_images_lire_rattachees on public.project_images for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id));      -- lecture seulement (écriture : 2.1)

-- Stockage privé : la RLS de documents décide, confidentialité comprise
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, array['application/pdf','image/jpeg','image/png','image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create policy documents_fichiers_lire on storage.objects for select to authenticated using (
  bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = objects.name and d.statut = 'disponible'));
create policy documents_fichiers_deposer on storage.objects for insert to authenticated with check (
  bucket_id = 'documents' and exists (select 1 from public.documents d where d.storage_path = objects.name
    and d.statut = 'televersement' and d.ajoute_par = (select auth.uid())));
-- Aucune policy update ni delete sur le bucket documents : suppression par la route serveur.
```

### Option 1 : équipe ouverte (l'usage Notion actuel)
Tout compte actif lit et modifie tout, hors pièces confidentielles.
```sql
-- peut_voir_client et peut_modifier_client :
select private.est_membre_actif()
```
- **Avantages** : aucune friction ; remplacements pendant les congés sans démarche ; policies les plus rapides ; aucune habitude à changer.
- **Inconvénients** : rien ne protège d'une erreur de manipulation sur le dossier d'un collègue (date de compromis changée sur la mauvaise opération depuis un téléphone), à part une trace dans le fil. Pas de minimisation de l'accès aux données personnelles, hors pièces confidentielles.

### Option 2 : lecture commune, modification par les intervenants (recommandée)
Tout le monde lit tout (sauf les pièces confidentielles), commente, dépose un document et crée une tâche pour un collègue.
- **Qui modifie un client et ses opérations** : son chargé, les intervenants de l'une de ses opérations et les admins. Tout le monde peut aussi le modifier tant qu'il n'a pas de chargé actif, pour pouvoir se l'attribuer, y compris quand son chargé a quitté l'équipe.
- **Tâches** : le responsable d'une tâche la coche où qu'elle soit, comme Alvin pour les factures.
- **Rejoindre** : « Rejoindre l'opération » ajoute la personne comme intervenant `suivi`. C'est tracé dans le fil et signalé au référent, et cela ne donne pas accès aux pièces confidentielles.
```sql
-- peut_voir_client :
select private.est_membre_actif()
-- peut_modifier_client :
select private.est_membre_actif() and (private.is_admin()
  or exists (select 1 from public.clients c where c.id = p_client
             and (c.charge_id is null or not private.compte_actif(c.charge_id)))
  or private.est_intervenant_client(p_client))
```
- **Avantages** : « où en est X ? » trouve sa réponse pour tous, Lucas et Quentin compris. Les échanges internes ne sont jamais bloqués. Une erreur ne touche que ses propres dossiers. Être intervenant prend un sens pour les notifications et les futurs tableaux de bord par rôle.
- **Inconvénients** :
  - une marche de plus (« Rejoindre ») pour aider un collègue ;
  - les droits sont au niveau du client : un intervenant d'une opération modifie aussi les autres opérations du même client ;
  - la déco intervenante peut corriger un montant (point 3) ;
  - les données non confidentielles (mails, budgets, notes) restent lisibles par toute l'équipe.

### Option 3 : chacun son portefeuille
On ne voit que les clients dont on est chargé, ceux où l'on intervient sur une opération et ceux où une tâche nous est attribuée. Les admins et la fonction `direction` voient tout.
```sql
-- peut_voir_client et peut_modifier_client :
select private.est_membre_actif() and (private.is_admin()
  or exists (select 1 from public.users u where u.id = (select auth.uid()) and 'direction' = any (u.fonctions))
  or private.est_intervenant_client(p_client)
  or exists (select 1 from public.taches t where t.client_id = p_client and t.assigne_id = (select auth.uid())))
```
Réglages propres à cette option :
- `clients_lire` ajoute `or charge_id = (select auth.uid())`, parce qu'une fonction `STABLE` ne voit pas la ligne qu'on vient d'insérer (`insert ... returning`) ;
- un trigger exige un chargé à la création ;
- `creer_client` passe en `security definer`, avec `private.est_membre_actif()` vérifié en première ligne et la liste explicite des colonnes insérées ;
- `clients_similaires` continue de signaler un doublon chez un collègue, avec le nom et le chargé seulement.

- **Avantages** : minimisation de l'accès aux données personnelles, la plus défendable au regard du RGPD ; prépare des tableaux de bord cloisonnés.
- **Inconvénients** :
  - casse l'usage principal demandé par Lucas : un chargé ne peut plus répondre à « où en est X ? » ;
  - les clients sans chargé, fréquents depuis 2026, disparaissent pour les chargés ;
  - une mention vers quelqu'un hors du dossier mène à une page vide ;
  - remplacer un collègue absent demande un admin ;
  - c'est l'option qui risque le plus un retour vers WhatsApp.

### Recommandation et points à trancher
**Option 2.** La priorité de Lucas est de suivre les dossiers ensemble et de communiquer entre équipes. La lecture doit donc être commune, sinon les questions repartent sur WhatsApp. Limiter l'écriture aux intervenants protège les dates et les montants sans bloquer les échanges. Aucune lecture ne dépend d'une affectation, donc aucun dossier ne « disparaît ». Si « Rejoindre » s'avère pénible après un mois, on passe à l'option 1 en changeant le corps d'une fonction.

**Décidé le 3 décembre : option 2, et les réponses par défaut pour les points 2 à 10** (Quentin : voir le point 5).

Points, avec la réponse retenue :
1. **Option** 1, 2 ou 3 ? Par défaut : 2.
2. **Changement de chargé d'un client ou de référent d'une opération.** Par défaut : par la personne en place, qui passe la main, ou par un admin ; par tout le monde si la personne en place n'a plus de compte actif. L'ouvrir à tout intervenant obligerait à fonder la confidentialité sur autre chose.
3. **Montants facturés et reçus** (honoraires, rétro-commission, commission du courtier) modifiables seulement par la gestion et les admins, par un trigger de garde ? Par défaut : non, chaque modification est tracée dans le fil.
4. **Catégories confidentielles** : fiche de renseignements et financement. Faut-il ajouter les compromis ? Par défaut : non.
5. **Quentin** : ~~compte non admin avec la fonction `direction`~~ décidé le 3 décembre : compte non admin, fonction `charge`.
6. **Annuaire** : lecture de `users` élargie à l'équipe active (par défaut), ou une RPC qui n'expose que le nom et les fonctions ?
7. **Suppression d'un client ou d'une opération** : personne, admins compris (par défaut). Une suppression par les admins demanderait des suppressions en cascade, qui effaceraient le fil et les tâches.
8. **Partenaires** : lecture, ajout, modification et désactivation par l'équipe active, comme les villes (par défaut) ; aucune suppression.
9. **Fiches rattachées à un client** : lisibles par les collègues, en consultation seulement (par défaut), ou privées à leur auteur comme aujourd'hui ?
10. **Modèles de tâches** : modifiables par les admins seulement (par défaut), ou aussi par la fonction `direction` ?

**Tests** (`test/rls/*.sql`, joués sur le banc local, `test/rls/lancer.sh`, avec l'image Postgres de la production ; sur la branche de recette : empreintes et recette à la main, E17). Chaque test suit ce gabarit : `begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);`, puis les requêtes attendues, puis `rollback`.
- **Profils** : admin, chargé, déco, compte inactif, compte d'un domaine extérieur créé par appel direct à l'API, `anon`.
- **Cas négatifs obligatoires** :
  - un compte inactif ne lit rien ; `anon` ne lit aucune nouvelle table et lit toujours les 5 colonnes de `villes` ;
  - personne n'écrit dans `users` ni dans `notifications`, et personne ne lit les notifications d'un autre ;
  - un non-intervenant ne modifie pas une opération (option 2) ;
  - la déco rejoint une opération, puis ne voit toujours pas la fiche de renseignements du client, ni en base ni dans le stockage ;
  - un non-admin ne déclasse pas un document, ne change pas le client d'un document et ne remplace pas le chargé actif d'un collègue ;
  - une tâche issue d'un modèle ne se supprime pas, même après une tentative de vider son modèle, et ne change pas de client ;
  - un fichier ne se dépose pas sans ligne en attente au même chemin ;
  - le statut, l'expéditeur et les pièces jointes d'un mail ne se forgent pas, et une pièce d'un autre client est refusée ;
  - un commentaire inséré avec une date de 2030 reçoit l'heure du serveur ;
  - un collègue ne peut ni ajouter ni supprimer les photos d'une fiche rattachée qu'il consulte ;
  - personne ne supprime un client ni une opération ;
  - un compte inactif ne reçoit ni tâche, ni rôle de chargé ou de référent, ni notification.
- **Non-régression du PDF diagnostic** : un script `npx tsx` appelle `chargerMarketData('Reims')` avec la clé anonyme et échoue si `villeConnue` est faux. Il est rejoué après chaque migration qui touche `villes`, le schéma `private` ou les droits, car la page retombe sans erreur sur les moyennes nationales.

## 8. Intégrations (Outlook / Microsoft Graph, Make, Resend)

> **Mise en œuvre de l'envoi depuis Studio, 30 décembre 2026** : `docs/v2/sprint-5/README.md`, section 10, et la migration `v2_mails` font foi. Ce qui change par rapport à ce texte, avec l'accord d'Alvin : ni certificat ni secret chez Vercel, qui prouve son identité à Microsoft à chaque envoi ; un mail se lit par le chargé du client, les référents de ses opérations, les admins et son auteur, plus par toute l'équipe ; chacun modifie les modèles et en ajoute ; la signature est l'image de chacun ; pas de questionnaire de satisfaction pour l'instant.

### Phase 1
**Outlook, en deux temps**
- **Sprint 2, bouton « Écrire »** (client et opération), en deux liens, avec toutes les personnes du client qui ont un mail et un objet prérempli (« 12 rue X, Reims ») :
  - un lien `mailto:`, qui ouvre l'application de messagerie par défaut : Mail sur iPhone tant qu'Outlook n'a pas été choisi comme application par défaut ;
  - un lien vers la rédaction d'Outlook sur le web (`https://outlook.office.com/mail/deeplink/compose?to=…&subject=…`).

  Au sprint 2, on vérifie l'application de messagerie par défaut sur les téléphones et les postes de l'équipe (iOS : « App de messagerie par défaut » ; Windows : « Applications par défaut »).
- **Sprint 5, envoi depuis Studio par Microsoft Graph**, depuis la boîte de l'utilisateur. Le mail est dans ses éléments envoyés, et la réponse du client arrive dans son Outlook.
  - Application Entra « Capsul Studio », mono-locataire, déclarée par Alvin, avec un certificat (pas de secret client).
  - **Aucune permission Mail.Send accordée dans Entra** : ce consentement vaudrait pour toutes les boîtes du tenant, et s'ajouterait au rôle ci-dessous. À la place, dans Exchange Online PowerShell :
    - `New-ServicePrincipal` ;
    - `New-ManagementScope -Name "Studio expediteurs" -RecipientRestrictionFilter "MemberOfGroup -eq '<DN du groupe des 7 boîtes>'"` ;
    - `New-ManagementRoleAssignment -App <id> -Role "Application Mail.Send" -CustomResourceScope "Studio expediteurs"`.

    `Test-ServicePrincipalAuthorization` doit réussir sur une boîte du groupe et échouer hors du groupe.
  - Secrets `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CERT_PEM` et `GRAPH_CERT_THUMBPRINT` dans Vercel, en production uniquement, marqués Sensitive, lus seulement par `lib/microsoft/graph.ts` (`import 'server-only'`). Jamais `NEXT_PUBLIC`, jamais en base. Hors production, `GRAPH_MODE=simulation` enregistre l'envoi sans l'effectuer.
  - Route `POST /api/mails` :
    1. session et compte actif ;
    2. insertion dans `emails` avec le client Supabase de l'utilisateur. La base impose l'expéditeur (l'adresse du compte connecté, jamais une valeur envoyée par le navigateur), exige le droit de modifier le client, et refuse toute pièce jointe qui n'est pas un document disponible du même client, lisible par l'utilisateur ;
    3. destinataires pris parmi les personnes du client ; copies libres (courtier, notaire), 10 adresses au plus ;
    4. pièces jointes téléchargées avec le client Supabase de l'utilisateur, jamais avec la clé service : la RLS et la confidentialité s'appliquent. 3 Mo au total, car Graph limite une requête d'envoi à 4 Mo, encodage compris. Au-delà, un message propose d'envoyer depuis Outlook ;
    5. la `cle_idempotence` est créée à l'ouverture du formulaire : si elle existe déjà, la route renvoie le statut connu ;
    6. `POST /users/{expéditeur}/sendMail` avec `saveToSentItems: true` et l'en-tête `X-Capsul-Email-Id` (`internetMessageHeaders`) ;
    7. statut posé avec la clé service, puis le trigger écrit `email_envoye` dans le fil. Si le délai est dépassé, l'écran dit « Envoi incertain : vérifiez vos éléments envoyés avant de renvoyer ».
  - **La fiche PDF en pièce jointe.** Une fiche avec photos (couverture, photo principale, jusqu'à 6 photos secondaires, localisation, photo et carte de la ville) dépassera souvent 3 Mo, surtout avec les photos anciennes, restées lourdes. On mesure donc 10 fiches réelles au sprint 4, puis Alvin choisit :
    - **(a), par défaut** : une variante « mail » de `genererFichePdf`, dont les images sont réduites côté serveur (1 200 px, JPEG 75 %), par les transformations d'images de Supabase (comprises dans l'offre Pro, avec un quota mensuel à vérifier) ou par `sharp`. Un rendu réel vérifie qu'elle reste sous 3 Mo ;
    - **(b)** : un brouillon, puis une session d'envoi Graph (`attachments/createUploadSession`, jusqu'à 150 Mo, puis `/send`). Elle exige en plus le rôle « Application Mail.ReadWrite » limité au même groupe, c'est-à-dire un accès en lecture aux 7 boîtes : à faire valider par l'équipe.
  - Trois modèles dans `lib/mails/modeles.ts` : proposition de biens (fiches jointes), documents à fournir, questionnaire de satisfaction. Studio ajoute une signature, car Graph n'ajoute pas celle d'Outlook.
  - Si l'application n'est pas prête, l'envoi Graph passe en Phase 2 et les liens du bouton « Écrire » restent, sans retarder la bascule.

**Resend** : mails internes seulement (mail rapide, résumé, résumé admin). Les mails aux clients passent par Outlook.
- Clé API dédiée, limitée à l'envoi, différente du SMTP de l'authentification, dans `RESEND_API_KEY`.
- Hors production, `EMAIL_MODE=bac_a_sable` envoie tout à Alvin, avec « [TEST] » dans l'objet.
- L'offre gratuite (100 mails par jour, partagés avec l'authentification) suffit pour 7 personnes. À surveiller dans le tableau de bord Resend.

**Make** : rien ne change. Calendly → Make → Excel continue. `/api/diagnostic-pdf` (clé `x-api-key`) et la lecture anonyme des 5 colonnes de `villes` restent intactes, avec un test de non-régression à chaque sprint (R4, section 11).

**Supabase Pro, dès le premier jour du sprint 1.** Il apporte la branche de recette, les sauvegardes quotidiennes (7 jours) et l'option de restauration à un instant donné. Coûts relevés en décembre 2026, à revérifier à la souscription :

| Poste | Coût mensuel |
|---|---|
| Offre Pro, avec 10 $ de crédit de calcul (l'instance Micro du projet) | 25 $ |
| Branche persistante « recette » (instance Micro, 0,01344 $ de l'heure, que le crédit ne couvre pas) | environ 10 $ |
| Restauration à un instant donné (PITR), 7 jours de rétention | 100 $, plus une instance Small au minimum (à confirmer) |

Par défaut : Pro et la branche de recette, soit environ 35 $ par mois, sans PITR (section 13, Alvin n°9). Le stockage n'est pas dans les sauvegardes Supabase : un script copie chaque mois le bucket `documents` vers SharePoint.
Sources : [tarifs Supabase](https://supabase.com/pricing), [facturation des branches](https://supabase.com/docs/guides/platform/manage-your-usage/branching), [facturation du PITR](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery).

**Branche de recette (Alvin).**
- Une branche est construite à partir des migrations, sans les données de production : ni comptes, ni fiches, ni villes, ni fichiers.
- Un script, `scripts/recette/peupler.ts`, la peuple au sprint 1 : 7 comptes de test, une copie des villes, un échantillon de fiches avec leurs photos recopiées dans le stockage de la branche (adresses réécrites). Les reprises à blanc s'y jouent ensuite.
- Les variables Preview de Vercel pointent vers la branche, avec sa propre Vault.

**WhatsApp** : pas d'API pour les groupes. Des liens seulement : `https://wa.me/<numéro>` pour une personne, lien d'invitation du groupe sur l'opération.

**HubSpot** : aucune synchronisation. À la signature, le chargé crée le client dans Studio avec le même mail que dans HubSpot, et peut coller l'identifiant du contact (`contacts.hubspot_id`).

**NoteForms** (fiche de renseignements, branchée sur Notion) : par défaut, le formulaire reste branché sur une petite base Notion dédiée. Le chargé reçoit la notification du formulaire et dépose le PDF sur le client.

### Préparé pour la Phase 2 (prospection, fin de HubSpot), sans le construire
- `clients.stade = 'prospect'` : convertir un prospect en client sera un simple `update`, et rendez-vous, mails et notes resteront sur le même dossier. Les écrans de la Phase 1 filtrent déjà `stade = 'client'`.
- Webhook Make → Studio pour Calendly :
  - `POST /api/webhooks/make/rendez-vous`, ajouté aux `publicPaths`, avec un secret en en-tête comparé à temps constant ;
  - une table `integrations_evenements` pour l'idempotence (source, clé externe unique = identifiant Calendly, contenu brut, statut), et une table `rendez_vous` ;
  - rapprochement par `contacts.email`, sinon création d'un prospect.

  Même modèle pour NoteForms.
- Reprise HubSpot unique, dédoublonnée par `hubspot_id` puis par mail, puis arrêt de HubSpot.
- Lecture des réponses des clients : permission de lecture limitée par le même rôle Exchange, lignes `emails` de sens « entrant », regroupées par `conversation_id`. Les envois de la Phase 1 se retrouvent par `X-Capsul-Email-Id`.

### Préparé pour la Phase 3 (partenaires, commissions, tableaux de bord par rôle)
- `partenaires`, `clients.apporteur_partenaire_id`, `parrain_client_id` et `origine`, saisis dès la Phase 1 : on saura qui a apporté chaque client signé à partir de maintenant.
- `operation_partenaires` (courtier, assurance, gestion locative, expert-comptable) : les quatre tâches « propose » remplissent ce que chaque partenaire a reçu de Capsul.
- Montants saisis dès la Phase 1 : honoraires facturés (achat et travaux), rétro-commission de l'entreprise de rénovation, commission versée par VANETYS, mode de financement et montant du prêt. Ils serviront à calculer ce que chaque partenaire rapporte réellement, sans rien reconstituer depuis la comptabilité.
- `users.fonctions` (dont `partenariats`) : tableaux de bord par rôle, filtrés sur les mêmes tâches.
- Restent à créer en Phase 3 :
  - la table des commissions, dans les deux sens : reçues des partenaires, versées aux CGP et aux entreprises apporteuses ;
  - les orientations vers les partenaires, à partir de la campagne d'octobre 2025 archivée sur chaque client ;
  - les contacts de partenaires (`contacts.partenaire_id`, avec `client_id` rendu facultatif).

## 9. Écrans et navigation

**Navigation** (source unique : `NAV` et `estActif` dans `components/layout/navigation.ts`)
- **Moins de 1 024 px** : barre du bas à 5 onglets.
  - Aujourd'hui (avec pastille), Opérations, « + » en or, Clients, Fiches. Les fiches restent à un appui, car le simulateur sert en rendez-vous.
  - Le « + » ouvre une feuille à 4 entrées : nouveau client, nouvelle opération, nouvelle fiche, nouvelle tâche.
  - Villes, Paramètres et Compte passent dans le menu ouvert par l'avatar (44 px), en tête d'Aujourd'hui.
- **À partir de 1 024 px** : barre latérale avec Aujourd'hui, Opérations, Clients, Fiches, Villes, Paramètres (admins), une cloche avec pastille, et le bouton or « Nouveau », avec les 4 mêmes entrées.
- `/clients/nouveau` et `/operations/nouvelle` n'activent pas l'onglet de leur liste.
- **Drapeau de bascule** : une variable serveur `SUIVI_ACTIF`, sans préfixe `NEXT_PUBLIC`, lue dans `app/layout.tsx` et transmise à `AppLayout`. Vercel lie les variables à un déploiement : la changer demande un redéploiement (section 10).
  - Tant qu'elle est éteinte, les nouvelles entrées et les nouveaux libellés sont masqués, et `proxy.ts` répond 404 à `^/(aujourdhui|operations|clients|notifications|parametres)(/|$)`. Les routes sont fermées côté serveur, pas seulement dans la navigation.
  - `app/page.tsx` ne redirige vers `/aujourdhui` que si le drapeau est actif, sinon vers `/projets` comme aujourd'hui.
  - Pas de double vie avec Notion : les démonstrations se font sur la preview de recette, avec les données reprises.

**Écrans**
1. **Aujourd'hui** (`/aujourdhui`) :
   - notifications non lues ;
   - mes tâches en retard, du jour, de la semaine et plus tard, cochables directement ;
   - échéances de dossier à 15 jours, la limite de prêt en rouge à moins de 7 jours.

   Une bascule « Équipe », pour les admins, montre les tâches de tous, les tâches à attribuer, les clients sans chargé actif et les clients « à compléter ». État vide : « Rien en retard. ».
2. **Opérations** (`/operations`) :
   - Cartes par étape, en colonnes à partir de 1 280 px, en puces d'étapes avec compteurs puis liste en dessous sur téléphone. Pas de glisser-déposer : l'étape change par sa feuille.
   - Carte : adresse, ville, client, initiales du référent, prochaine échéance (« Prêt dans 9 j »), tâches ouvertes et en retard, « Dernière activité il y a N j », badges Standby et Projet supp. Les données arrivent en une requête, par la vue `operations_tableau`.
   - Filtres : mes opérations ou toutes, ville, chargé, nature, statut.
   - Vue Gantt (ajoutée le 5 décembre 2026, `docs/v2/vue-gantt/README.md`) : à partir de 1 024 px, bascule Colonnes | Gantt sur l'onglet En cours. Une ligne par opération, une barre découpée par étape, regroupement et échelle au choix, glisser des dates prévues avec propagation des retards, charge par référent.
   - Onglet Terminées : compteurs par année, par ville et par chargé. L'année est celle de l'acte, sinon de l'offre validée, sinon de la création. Pour les opérations reprises de Notion, le chargé compté est le premier nom de « Personne assignées », ancien collaborateur compris (`charge_historique`).
3. **Opération** (`/operations/[id]`) :
   - En-tête : adresse, client, étape, bouton « Passer à : … », actions Standby et Abandonner. Boutons à un appui : groupe WhatsApp, Canva, 3D, Appeler, Écrire, Fiche liée.
   - Sur téléphone, onglets Tâches (par défaut), Fil, Infos et Documents. À partir de 1 024 px, deux colonnes.
   - Infos : dates, montants, financement, intervenants (« Rejoindre », « Ajouter »), partenaires, fiche liée.
     - Montant théorique des honoraires, libellé « Barème actuel » : affiché seulement quand une fiche est liée, et calculé depuis elle (`calculerDetailHonorairesCapsul`, avec prix, travaux, frais d'agence et montant forcé lus par `depuisProjet.ts`). Jamais pour une opération reprise de Notion, un projet supp. ou le client interne, facturés à d'autres barèmes.
     - Enregistrement automatique : `useEnregistrementAuto` et `IndicateurEnregistrement` sont importés depuis `lib/hooks/enregistrementAuto.ts`, jamais réécrits. Un appel par bloc (dates, montants, financement), avec une fonction d'enregistrement qui passe par `ecritureVerifiee()`, et le statut visible (Enregistrement…, Enregistré, Échec, réessayer).
   - Sans droit de modification : champs en lecture et bandeau « Rejoindre l'opération pour la modifier ».
4. **Clients** (`/clients`) : recherche tolérante (nom, mail, téléphone, sans accents), puces de statut avec compteurs, « Mes clients », « Sans chargé » (chargé absent ou parti), « À compléter », critères (ville, budget, exploitation). Usage : « j'ai un bien à Troyes à 140 000 €, qui cherche ? ».
5. **Client** (`/clients/[id]`) : personnes (appel `tel:`, WhatsApp `wa.me`, mail), statut, critères, origine et apporteur, notes, fiches proposées (« Lier une de mes fiches », « Nouvelle fiche pour ce client » qui préremplit le Bloc A), opérations (« Nouvelle opération »), tâches, documents, fil.
6. **Nouveau client** (feuille plein écran sur téléphone) :
   - nom affiché, une personne (prénom, nom, téléphone, mail, « Ajouter une personne »), date de signature (aujourd'hui), chargé (moi) ;
   - origine en puces, avec « Ajouter un partenaire » en bouton à côté, jamais une option de Select qui ouvre un Dialog ;
   - critères repliés.

   Les doublons s'affichent pendant la saisie : « Un client proche existe : Hugo et Katelyne. Ouvrir ce client ? ». Moins d'une minute en sortant du rendez-vous de signature.
7. **Nouvelle opération** (depuis un client ou une fiche) :
   - Préremplie une seule fois par `operationDepuisFiche()`, qui s'appuie sur `depuisProjet.ts` : adresse, ville, type, prix, budgets, exploitation (scénarios meublé et colocation des fiches → LLD, courte durée → LCD).
   - Nature, étape de départ et dates connues, référent (le chargé du client), déco.
   - « Projet supp. » est coché d'office si le client a déjà une opération.
   - Depuis une fiche, la fiche est d'abord rattachée au client, puis l'opération est créée.
8. **Fiches** (`/projets`, simulateur inchangé) :
   - libellé « Fiches », « Mes fiches » sur le tableau de bord (`getProjects` garde son filtre) ;
   - champ Client facultatif dans le Bloc A (`createProject` et `updateProject` écrivent `client_id`).

   Fiche d'un collègue rattachée à un client :
   - lecture par `getFicheConsultation()`, sans filtre `charge_id` ;
   - bandeau « Fiche d'Eloïse, en consultation. Dupliquer pour la modifier. » ;
   - simulateur désactivé, aucun enregistrement automatique ; `ProjetHeader` n'affiche que « Dupliquer » et les téléchargements PDF.

   Le collègue qui duplique devient propriétaire de la copie, qui garde le client et les photos. « N photos non copiées » s'affiche en cas d'échec.
9. **Notifications** (`/notifications`) : liste complète, filtre « Non lues ».
10. **Paramètres** (`/parametres`) : modèles de tâches (lecture ; modification par les admins au sprint 6 si le temps le permet, sinon par migration), partenaires (liste et formulaire simples), comptes en lecture (actif, fonctions, modifiés depuis le dashboard Supabase).
11. **Compte en attente d'activation** : un compte confirmé mais pas encore activé voit cet écran à la place de tout le reste, avec « Votre compte attend son activation par Alvin ou Lucas ». Le résumé admin liste les comptes en attente.

**Règles téléphone** (S12)
- Toute action quotidienne en 3 appuis au plus et à une main.
- Cibles de 44 px, champs à 16 px, `inputMode` adapté ; feuilles en bas pour les actions ; dates en puces (Aujourd'hui, Demain, +7 j, autre).
- Cartes, jamais de tableau qui défile à l'horizontale sous 640 px.
- Barres fixes calées sur `--cs-sidebar`, `--cs-nav-bas` et `--cs-clavier`, jamais `sticky` dans `<main>`.
- Actions visibles sans survol (`pointer-coarse:opacity-100`).
- Écritures optimistes avec réessai ; montants par `lib/utils/format.ts` ; textes sans tiret cadratin ; états vides rédigés.
- Pas de mode hors ligne.

## 10. Reprise des données Notion

### Source et outillage (Alvin)
- **Source : l'API officielle de Notion**, lue par un script. Elle donne des valeurs typées (dates, nombres, sélections), les identifiants stables des pages et ceux des personnes. L'export « Markdown & CSV » ne convient pas comme source : il n'a pas d'identifiant de page fiable, et il met en forme les dates et les montants.
  - Un export complet est quand même fait le soir de la bascule. C'est l'archive de J0, copiée dans SharePoint avec son empreinte sha256.
  - Les fichiers hébergés par Notion sont téléchargés aussitôt, car leurs liens expirent au bout d'une heure. Un lien externe est gardé tel quel dans `import_notion`.
- **Périmètre** : les bases reprises (« Suivi Projets Client », « Clients Recherche Capsul », « Clients Capsul », « Interactions client ») et la campagne partenaires d'octobre 2025, avec leurs sous-pages et leurs fichiers. Pas l'espace entier.
- **Scripts** : `scripts/reprise-notion/` (lire, rapprocher, importer, fichiers, contrôles), lancés en local par Alvin avec `npx tsx`.
  - Connexion Postgres par Supavisor en mode session (le port direct n'est joignable qu'en IPv6), pour de vraies transactions avec `set local capsul.reprise = 'on'`. Ce réglage coupe événements, tâches, notifications et mails. Il n'a aucun effet depuis l'API (2.1).
  - Clé service pour le stockage. Les secrets (Notion, Postgres, clé service) restent dans `.env.local`, jamais déployés.
- **Schéma `reprise`** (non exposé par l'API, aucun droit pour `anon` ni `authenticated`) :
  - `notion_brut` : une ligne par page et par base, propriétés en jsonb, liste des fichiers ;
  - `correspondances (base, page_id, rang, table_cible)` → identifiant Studio, avec les valeurs que Notion donnait aux colonnes importées au dernier import (`valeurs`, depuis le 22 décembre 2026) et leur empreinte. C'est la seule clé de reprise, pour toutes les entités : le script cherche toujours par page, jamais par nom. Le rang distingue les personnes découpées dans un même nom. Un client fusionné a plusieurs pages qui pointent vers lui. `clients.notion_id` ne garde que la page principale, à titre d'information ;
  - `anomalies` : gravité bloquante, à vérifier ou info.
- **`membres.json`** relie chaque personne Notion (par son identifiant) à l'adresse d'un compte Studio, convertie en identifiant au moment de l'import, ou à un nom pour les anciens collaborateurs.
- **Décisions humaines** : `decisions.csv` (garder, fusionner avec, distincts, ignorer, valeur), rempli par Lucas et Alvin, relu à chaque passage pour un résultat identique. Il contient des noms de clients : il est rangé dans SharePoint, jamais dans le dépôt git.
- **Une valeur par défaut pour chaque décision.** Quand une ligne de `decisions.csv` manque, le script applique le défaut et le signale dans le rapport :
  - montant négocié inférieur à la moitié du prix d'achat : prix obtenu vide, valeur brute gardée ;
  - doublon d'opérations possible : opérations distinctes ;
  - rapprochement probable ou à valider : clients distincts ;
  - fiche Studio proposée pour une opération : non liée ;
  - opération en cours ou en standby sans compte actif : Lucas référent, à réattribuer le lundi.

  Le rapport des défauts appliqués est relu par Lucas avant la bascule.
- **Rejouable, et la recette fait foi** (décision d'Alvin du 22 décembre 2026, après l'entretien avec Lucas, qui corrige la recette au fur et à mesure : Notion n'est pas tenu rigoureusement). Un second passage sur les mêmes données annonce 0 changement. Pour une ligne déjà importée, chaque colonne est comparée à trois valeurs : celle que Notion donnait au dernier import, celle de Studio, celle de Notion aujourd'hui.
  - Studio n'y a pas touché : la colonne suit Notion. Studio l'a corrigée : la correction reste ; si Notion l'a changée aussi, Studio est gardé et la ligne est à vérifier (anomalie « conflit »).
  - Villes recherchées et intervenants comptent chacun pour une colonne. Étape, statut et motif d'une opération, ville du catalogue et ville libre, prénom et nom d'une personne vont ensemble, parce que la base les lie.
  - Ce que Studio a retiré (personne, ville recherchée, intervenant) reste retiré ; un client fusionné dans Studio le reste.
  - Un client ou une opération créés dans Studio ne sont jamais modifiés : une page de Notion au même mail ou au même nom (pour une opération : même client et même adresse) s'y relie au lieu de créer un doublon.
  - Une page qui n'est plus dans Notion (corbeille, page écartée) retire sa ligne si personne n'y a touché dans Studio et que rien n'y est rattaché ; sinon la ligne reste, à vérifier.
  - Chaque passage produit un rapport des corrections faites dans Studio : colonne par colonne, la valeur gardée, celle de Notion et le dernier auteur connu. Il sert aussi à repérer les essais faits sur des données réelles.
  - Le retrait complet d'un import est refusé dès que Studio a fait quelque chose sur les lignes reprises.

  Après la bascule, aucun script de la reprise ne se relance vers la production : elle ne reçoit que la copie de la recette, fichiers compris.

### « Suivi Projets Client » (151) → operations, operation_membres, operation_partenaires, documents
- Identifiant de page → `notion_id` ; ligne entière → `import_notion` ; date de création → `created_at`.
- Adresse du projet (titre) → `adresse`.
- Client (texte libre) → `client_id` par rapprochement. Le texte brut reste dans `import_notion`.
- **Étape et État**, par une seule table, appliquée dans cet ordre :

  | État Notion | Étape Notion | etape | statut |
  |---|---|---|---|
  | Terminé | toutes | `terminee` | `terminee` (étape Notion autre que Terminé : à vérifier) |
  | Archivé | Terminé | `terminee` | `abandonnee`, motif `archive_notion` (contradictoire : à vérifier) |
  | Archivé | autre, Standby compris | étape correspondante | `abandonnee`, motif `archive_notion` (ou `doublon` après décision) |
  | En cours ou vide | Terminé | `terminee` | `terminee` (à vérifier) |
  | En cours ou vide | Standby | déduite de la dernière date remplie (acte, sinon compromis, sinon offre validée, sinon sous offre) | `standby` (à vérifier) |
  | En cours ou vide | autre | étape correspondante | `en_cours` |

  Correspondance des étapes : Sous offre → `sous_offre`, Offre validée → `offre_validee`, Compromis → `compromis`, Acte authentique → `acte_authentique`, Travaux → `travaux`, Décoration → `decoration`, Terminé → `terminee`. L'étape et l'état d'origine restent dans `import_notion`.
- `date_cloture` reste vide pour l'historique : aucune date n'est inventée.
- **Personne assignées** (via `membres.json`) :
  - Le premier nom de la colonne, ancien collaborateur compris, va dans `charge_historique` : c'est lui qui compte dans les statistiques des terminées.
  - Le premier chargé actif devient référent (priorité Eloïse, Florian, Jules, puis Lucas). Le trigger l'ajoute comme intervenant « chargé ».
  - Enzo devient intervenant `deco`, les autres comptes intervenants `suivi`. Le script insère ces intervenants avec `on conflict (operation_id, user_id) do update set role = excluded.role`, et n'insère jamais le référent.
  - Aucune déco n'est ajoutée d'office pendant la reprise : seules les personnes de la colonne deviennent intervenantes.
  - Les 5 anciens collaborateurs vont dans `intervenants_historiques`, sans compte créé.
- **Dates** :
  - offre validée → `date_offre_validee` ;
  - signature du compromis → `date_compromis` ;
  - limite d'obtention du prêt → `date_limite_pret`, sans date d'accord inventée ;
  - acte authentique → `date_acte` si elle est passée, `date_acte_prevue` sinon.
- **Montants** :
  - Prix d'achat → `prix_affiche` ;
  - Montant négocié = remise obtenue (réponse de Lucas, 3 décembre) → `prix_achat = prix_affiche − |montant|` (« −4 000 » et « 4 000 » donnent la même remise). Une remise d'au moins la moitié du prix d'achat ressemble à un prix saisi par erreur : `prix_achat` reste vide et la ligne part en anomalie. La valeur brute reste dans `import_notion` ;
  - Budget travaux → `budget_travaux` ; Budget décoration → `budget_decoration` ;
  - Honoraires Capsul sur l'achat → `honoraires_achat_factures` (vide → null, 0 → 0 : la différence compte pour les projets supp.).
- Type → `type_bien` (Lot de deux appartements → `lot`, Local → `local`).
- **Ville** → `ville_id` par nom normalisé et par les variantes de `villesDiagnostic.ts`. Albi → `ville_autre`, sans l'ajouter au catalogue, qui alimente le wizard, la page Ville et le diagnostic. Autre → à compléter depuis l'adresse (à vérifier).
- **Étiquettes** : Projet Marchand → `marchand`, sinon `locatif` : « Projet Immo » est le clé en main type Capsul (décision d'Alvin, 9 décembre 2026) ; Projet supp. → `projet_supp`. Un client dont l'exploitation est seulement RP déclenche « nature à vérifier ». Un projet supp. sur la première opération d'un client est signalé.
- **Pièces et fiche** : Devis validés → documents `devis` ; Fiche projet → documents `fiche_projet`. Une fiche Studio de même adresse et de même ville est proposée comme fiche liée, non liée par défaut. Si la décision est de la lier, le script rattache d'abord la fiche au client de l'opération, dans la même transaction.
- Résumé : on contrôle qu'il est vide ; sinon il va dans `import_notion`.
- Un événement `import_notion` par opération, daté de sa création dans Notion, avec sa clé de reprise.

### « Clients Recherche Capsul » (68) → clients, contacts, client_villes, documents
- **Prénom et nom** → `clients.nom` tel quel, puis découpage en personnes sur « et », « / », « & », « , » et « + » (« Steve/Damien/Nathaniel » = 3 personnes).
  - La première personne reçoit le téléphone et devient principale. Elle reçoit aussi le mail quand le champ n'en contient qu'un.
  - Un morceau qui ne se découpe pas donne une seule personne (à vérifier).
  - Une société détectée (SCI, SARL, SAS) → `type_client = 'societe'` (à vérifier).
- **État client** : Libre, Sous proposition, Standby, OFF et Terminé → codes correspondants. Sous offre et Sous projet → `libre`, puisque l'affichage les déduit des opérations. Un contrôle vérifie qu'une opération en cours ou en standby existe bien, sinon le cas est listé.
- **Attribution** → `charge_id`. Vide ou ancien collaborateur → aucun chargé (liste « à attribuer »), le nom restant dans `import_notion`.
- Date d'entrée → `date_signature_contrat` ; Budget → `budget` (« 150k », « 150 000 € » ; illisible → en tête des notes, à vérifier).
- **E-mail** → minuscules (invalide : anomalie bloquante) ; Téléphone → E.164 (impossible à normaliser : dans les notes, à vérifier).
  - **Plusieurs adresses dans le champ** (décision d'Alvin, 9 décembre 2026 ; 19 champs à la lecture du même jour, dont 5 dans la campagne partenaires) : séparées par une espace, « / », « ; », « , » ou « et », un tiret isolé étant ignoré. Un mot qui n'est pas une adresse rend le champ invalide, car ce peut être une adresse coupée par une espace.
  - Chaque adresse va à la personne dont le prénom (le premier mot du nom qui n'appartient qu'à elle) se lit avant le @. Les adresses restantes vont dans l'ordre aux personnes restantes ; une adresse en trop passe dans les notes. Chaque champ découpé est à vérifier. Règles : `scripts/reprise-notion/regles.ts`.
- Exploitation (LLD, LCD, RP) → `exploitations_recherchees`. Villes → `client_villes` ; « Peu importe » → `ville_indifferente` ; hors catalogue → `villes_hors_catalogue`.
- Informations → `notes`. Fiche de renseignements → document confidentiel, sans opération.
- `origine` → `inconnue`, à compléter la semaine de la bascule. La relation vers l'ancienne base et l'espace client sont écartés.

### Autres bases
- **« Clients Capsul » (107)** sert à compléter. Un client d'opération introuvable dans « Clients Recherche » y est cherché.
  - S'il y est, il est créé avec la même correspondance que « Clients Recherche » pour Prénom et nom, Date d'entrée, Budget, E-mail, Téléphone, Villes, Informations et Fiche de renseignements (document confidentiel).
  - État client est remplacé par une règle : Terminé si toutes ses opérations sont terminées, sinon Libre.
  - Une attribution vers un ancien collaborateur donne un client sans chargé, le nom restant dans `import_notion`.
  - Présent dans les deux bases : « Clients Recherche » fait foi, l'ancienne base complète les champs vides, et un mail différent passe en note.
  - Les clients sans opération ne sont pas repris par défaut (section 13). Ils sont listés, avec leur motif.
- **Clients signés entre février et septembre 2025**, absents des deux bases clients : créés depuis le texte de l'opération, avec `a_completer` et le texte d'origine dans `import_notion`. Le rapport les liste avec leur opération d'origine. La puce « À compléter » de l'écran Clients et le résumé admin les gardent visibles après la bascule.
- **Campagne partenaires d'octobre 2025** (environ 87 lignes) : pas de table en Phase 1. Les statuts sont rangés sur le client rapproché, dans `import_notion.campagne_partenaires_2025` (clés `assurance_emprunteur`, `expert_comptable` et `statut`, ce dernier pour le statut général « État », gardé par décision d'Alvin du 9 décembre 2026), et la base est archivée en CSV pour la Phase 3. Un champ mail à plusieurs adresses est rapproché par chacune.
- **« Interactions client » (5)** : événements `import_notion` datés, avec leur texte, sur le client rapproché.
- **Écartés** : l'ancienne base « Projets » de 2024, l'espace client, le modèle de checklist (il devient l'amorçage des modèles de tâches).

Pour chaque base, le rapport liste toutes ses colonnes, avec leur destination ou la mention « écartée », et le motif.

### Rapprochement des clients
- **Clé de nom** : minuscules, accents et ponctuation retirés, découpage en personnes, initiales seules (« T. ») mises à part, mots triés dans chaque personne, personnes triées.
- **Fusion automatique** seulement sur un mail identique ou une clé identique : « Cyprien Bigo » = « Bigo Cyprien », « Henri TIA » = « Henri Tia », « Katelyne et Hugo » = « Hugo et Katelyne », « Kévin de Sousa » = « Kevin De Sousa ».
- **Probable, à valider** : une clé incluse dans l'autre (« Édouard / Estelle » dans « Edouard Bergoz / Estelle »), un recouvrement partiel de groupe.
- **À valider, jamais automatique** : un prénom à deux lettres près (« Aurélien et Amélie » / « Aurélien et Emilie »), une similarité trigramme d'au moins 0,6. Ce peut être une autre personne.
- Le client en double de « Clients Recherche » est fusionné par décision : notes concaténées, personnes dédoublonnées par mail, et les deux pages Notion pointent vers lui dans `correspondances`.
- **Doublons d'opérations** (même client, adresse proche) : opérations distinctes, sauf décision contraire. Un investisseur peut acheter deux lots à la même adresse.
- Une fusion reste réversible : personnes et pages Notion sont conservées.

### Utilisateurs et fichiers
- Les 7 comptes sont actifs, avec leurs fonctions, avant l'import (2.1). Les anciens collaborateurs restent du texte.
- **Fichiers** (300, 481 Mo au 29 décembre 2026 ; mise en œuvre : `docs/v2/sprint-5/README.md`, section 9), rangés dans la recette comme le reste :
  - empreinte sha256, envoi par l'API Storage sous `<id>/<nom normalisé>`, fichier rangé relu et comparé à son empreinte ;
  - ligne `documents` au statut « disponible », sans auteur, datée de la page Notion. `notion_ref = '<page>:<sha256>'` : un fichier se reconnaît à son contenu, car son rang et son nom changent dans Notion. Propriété, rang et nom restent dans `reprise.correspondances.valeurs`.

  Un fichier listé mais impossible à télécharger est une anomalie bloquante : on relance le script des fichiers.

### Contrôles chiffrés (rapport CSV et Markdown ; un écart bloquant arrête l'import)
- **Bloquants** :
  - pages par base = importées + fusionnées + rattachées (campagne, interactions) + écartées par règle ou par décision, chaque page écartée étant listée avec son motif ;
  - tableau croisé Notion (Étape × État) → Studio (etape × statut), dont les effectifs attendus sont calculés par la table ci-dessus. Repère du 2 décembre : 151 opérations, 115 terminées, 36 en cours, dont 17 Compromis, 8 Décoration, 6 Travaux, 2 Acte authentique, 2 Offre validée et 1 Sous offre ;
  - sommes par année, colonne Notion par colonne Notion, calculées sur les valeurs brutes de `import_notion` (prix, montants négociés, budgets, honoraires), égales à l'euro près ;
  - toute opération a un client ; toute opération en cours ou en standby a un référent actif ;
  - aucune opération n'a d'intervenant absent de sa colonne « Personne assignées » ;
  - toute opération qui a une fiche liée pointe vers une fiche du même client ;
  - fichiers des pages reprises = fichiers importés (nombre, taille, sha256), chacun présent dans `storage.objects`. Les fichiers des pages écartées sont listés à part ;
  - zéro tâche, zéro notification, zéro mail, et aucun autre événement que `import_notion`, créés par l'import.
- **À vérifier, non bloquants** : cas « à vérifier » de la table Étape × État, dates incohérentes (acte avant compromis), villes Autre, noms non découpés, personnes sans mail, mails répartis entre plusieurs personnes, nature à vérifier, même mail sur deux clients, statut Sous projet sans opération active, défauts appliqués faute de décision.

**Recette métier (Lucas).** Lucas compare côte à côte 10 opérations en cours, 5 terminées et 5 clients. Il retrouve le tableau des terminées par année, par ville et par chargé. Il relit la liste des défauts appliqués et des clients « à compléter ».

### Répétitions et bascule
- **Sprint 1** : lecture de Notion par l'API, schéma `reprise`, inventaire des colonnes de chaque base.
- **Reprise à blanc n°1, sprint 2** : clients, personnes et villes recherchées, avec le rapport de rapprochement.
- **Reprise à blanc n°2, sprint 3** : opérations, intervenants et partenaires en plus. Elle demande les réponses de Lucas sur « Archivé » et « Montant négocié ».
- **Reprise à blanc n°3, fin du sprint 4** : avec les décisions de Lucas sur le rapprochement.
- **Répétition générale, fin de la 1re semaine du sprint 5** : reprise complète avec les fichiers, une fois le stockage privé livré.
- **J-3** : plus aucun changement de structure dans Notion ; date annoncée à l'équipe ; décision NoteForms prise.
- **J0, vendredi soir de la 11e semaine** (le déroulé à suivre : `docs/v2/bascule.md`). La production est remplie par une copie de la recette, jamais depuis Notion (la recette fait foi, décision du 22 décembre 2026) :
  1. Pré-contrôle : aucun client, aucune opération et aucun partenaire en production (`select (select count(*) from public.clients) + (select count(*) from public.operations) + (select count(*) from public.partenaires)` doit valoir 0).
  2. Notion en lecture seule (« Peut lire », bandeau « Utiliser Capsul Studio »).
  3. Lecture finale par l'API, export complet archivé. Sauvegarde quotidienne de la production vérifiée dans Supabase.
  4. Import final et fichiers de Notion dans la recette, contrôles bloquants au vert, puis relecture des rapports (import, corrections, fichiers) par Alvin et Lucas.
  5. Recette fermée : ses comptes désactivés, sauf Lucas et Alvin, pour que personne n'y travaille plus, ni ce soir-là ni le lundi. La copie s'arrête si la recette change.
  6. Copie de la recette vers la production (`copier-vers-production.ts` : simulation, puis écriture) : partenaires, clients, personnes, villes recherchées, opérations, intervenants, partenaires d'opération, fil, documents (lignes et fichiers), tâches et schéma `reprise`. Les comptes sont retrouvés par leur nom complet et leur rôle, les villes par leur slug ; ni les notifications ni les mails simulés ne sont copiés. Contrôles bloquants au vert. Les tâches planifiées ne sont pas suspendues : elles ne voient rien avant la fin de la copie.
  7. `SUIVI_ACTIF` activé dans les variables de production de Vercel, puis redéploiement de la production.
  8. Vérification par Lucas. Les fiches d'analyse, qui n'existent qu'en production, se relient ensuite à leur client : la copie propose celles qui sont à la même adresse qu'une opération ouverte.
- **Lundi** :
  - à 9 h 30, 30 minutes de prise en main sur téléphone ;
  - chaque chargé attribue ses clients, complète les dates manquantes de ses opérations en cours, et lance « Générer les tâches de l'étape en cours » ;
  - dans la semaine : origine des quelque 70 clients actifs, clients « à compléter ».
- **Retour arrière** possible jusqu'au lundi 9 h, avant la prise en main. Il consiste à rouvrir Notion en écriture, éteindre `SUIVI_ACTIF` et redéployer ; aucun mail ne part plus. `retirer-copie.ts` défait ensuite la copie, avec l'accord d'Alvin, tant que personne ne s'est servi du suivi. Au-delà, les saisies du lundi seraient perdues : on corrige dans Studio.
- **J+90** : bases Notion archivées, export rangé dans SharePoint.

## 11. Découpage en sprints avec critères de recette

Sprints de 2 semaines, Alvin à 80 %. Recette sur iPhone à 375 px et sur ordinateur, démonstration à Lucas à chaque fin de sprint, sur la preview de recette et avec les données reprises à partir du sprint 2.

**Non-régression à chaque sprint**
- (R1) `npx tsx lib/calculs/test.ts` : Créteil 270 055 €, Troyes 404 342 € et 244 €/mois inchangés.
- (R2) `test/render-fiche.tsx` et `test/render-test.tsx` : même nombre de pages.
- (R3) wizard, enregistrement automatique du simulateur, fiche et rapport PDF, modification d'une ville.
- (R4) `/api/diagnostic-pdf` : 200 avec la clé, 401 sans ; et `chargerMarketData('Reims')` avec la clé anonyme renvoie `villeConnue: true`.
- (R5) navigation à 375, 768 et 1 280 px.
- (R6) tests RLS au vert.

À chaque fin de sprint, une mise à jour du CLAUDE.md est proposée à Alvin.

**S1. Socle, sécurité, clients (semaines 1 et 2)**
- **Le premier jour** : passage à Supabase Pro, vérification de la région d'hébergement (section 13, Alvin n°10), branche de recette, script de peuplement, variables Preview.
- **Migrations** : relevé des policies existantes ; migration socle (2.1), avec l'activation contrôlée des 7 comptes ; squelette ; droits de l'option retenue et annuaire ; clients, personnes, villes recherchées, partenaires, `projects.client_id` ; tests RLS.
- **Code** :
  - `ecritureVerifiee()`, branchée aussi sur les `update*` existants et sur `deleteProject` ;
  - `lib/data/suivi.ts`, `lib/data/typesBien.ts`, `lib/utils/telephone.ts`, `lib/supabase/clients.ts`, `lib/hooks/enregistrementAuto.ts` ;
  - écrans Clients, Client, Nouveau client et Compte en attente d'activation ;
  - nouvelle navigation et nouveaux libellés derrière `SUIVI_ACTIF`.
- **Reprise** : lecture de Notion par l'API, schéma `reprise`, inventaire des colonnes.
- **Recette** :
  - un compte Gmail créé par appel direct à l'API est refusé, avec le message en français ;
  - un compte inactif voit l'écran d'attente et ne lit rien ;
  - les 7 comptes gardent leurs fiches après la migration, et R4 passe ;
  - un couple avec deux téléphones est créé en moins d'une minute ; un deuxième contact principal ou un mail invalide est refusé par la base ;
  - Quentin crée un client pour Eloïse : le client, ses personnes et ses villes sont créés, et Eloïse en est la chargée ;
  - « Kevin De Sousa » propose « Kévin de Sousa » ; « Hugo et Katelyne » propose « Katelyne et Hugo » ;
  - une écriture refusée par la RLS affiche « Échec », et non « Enregistré » ;
  - en production, `/clients` répond 404 tant que le drapeau est éteint.

**S2. Opérations et étapes (semaines 3 et 4)**
- **Base** : opérations, intervenants, partenaires d'opération, `activites` et événements, triggers sans génération de tâches, vues `clients_liste` et `operations_tableau`, `fusionner_clients`.
- **Écrans** :
  - Opérations, Opération, Nouvelle opération ;
  - feuille de changement d'étape, « Financement obtenu », Standby, Abandonner ;
  - fiche rattachée en consultation et duplication corrigée ; message de suppression d'une fiche liée ;
  - bouton « Écrire » (deux liens), WhatsApp, Canva, 3D.
- **Reprise à blanc n°1** (clients).
- **Recette** :
  - passer de Compromis à Acte en 3 appuis avec les dates ; le fil montre l'auteur, l'avant et l'après ;
  - le client s'affiche Sous offre puis Sous projet sans saisie, et un statut OFF posé à la main n'est jamais réécrit ;
  - une opération en cours sans référent est refusée ; un non-admin ne peut pas rattacher une opération à un autre client ;
  - après le rattachement d'une opération à un autre client par un admin, aucune tâche, aucun événement ni aucun document ne garde l'ancien client ;
  - un collègue télécharge le PDF d'une fiche d'Eloïse rattachée à un client, photos comprises, sans pouvoir la modifier. Il la duplique : la copie lui appartient et garde le client et ses 6 photos. Il ne peut pas supprimer la fiche d'Eloïse, et aucun fichier n'est touché ;
  - ajouter un partenaire à une opération écrit « partenaire ajouté » dans le fil ;
  - « Écrire » ouvre Outlook sur un iPhone et sur un PC de l'équipe ;
  - reprise n°1 : pages de clients = importées + fusionnées + écartées, rapport de rapprochement produit.

**S3. Fil, mentions, notifications, priorité 1 de Lucas (semaines 5 et 6)**
- **Fil** : commentaires, mentions, modification et retrait, « En faire une tâche », point chantier sans photo.
- **Notifications** : `private.notifier()` et ses triggers, abonnement Realtime et relecture, pastille, page Notifications.
- **Planification** : `pg_cron`, `pg_net`, Vault, `capsul-controle`, `etat_planification()` et bandeau rouge, route `/api/cron/notifications` dans les `publicPaths`, Resend (mail rapide).
- **Reprise à blanc n°2** (opérations en plus), avec les réponses de Lucas sur « Archivé » et « Montant négocié ».
- **Recette** :
  - une mention apparaît en moins de 3 secondes sur un autre appareil, sans recharger ;
  - après 10 minutes de veille, le compteur est exact au retour au premier plan ;
  - non lue après 5 minutes, la mention part par mail une seule fois ; lue avant, aucun mail ;
  - ajouter une mention en modifiant un commentaire ne prévient que la nouvelle personne ;
  - un commentaire sur un client sans chargé est enregistré, sans erreur ni notification ;
  - le texte d'un commentaire retiré n'est plus en base ;
  - « En faire une tâche » écrit « tâche créée » dans le fil ;
  - une preview n'envoie aucun vrai mail ;
  - sur la branche de recette, les appels des tâches planifiées répondent 200 avant la démonstration, et une route qui répond 401 fait apparaître le bandeau rouge dans l'heure ;
  - reprise n°2 : tableau croisé Étape × État conforme aux effectifs attendus, anomalies listées.

**S4. Tâches, Aujourd'hui, rappels (semaines 7 et 8)**
- **Tâches** : les 46 modèles validés par Lucas, génération, responsables par défaut, échéances et recalcul ; tâches libres, sans objet en lot, réattribution ; bouton « Générer les tâches de l'étape en cours ».
- **Écran Aujourd'hui**, avec la vue Équipe.
- **Rappels** horaires et résumé du matin, avec la variante admin.
- **Préparation du sprint 5** : mesure du poids de 10 fiches PDF réelles (section 8), application Entra et rôle Exchange créés par Alvin.
- **Reprise à blanc n°3**, avec les décisions de Lucas sur le rapprochement.
- **Recette** :
  - le passage en Compromis d'une opération locative financée crée exactement les 8 tâches prévues (6 en achat comptant), bien attribuées, avec une notification par personne ;
  - Compromis vers Travaux crée aussi les tâches de l'Acte ; reculer ne crée rien ; relancer la génération n'ajoute rien ;
  - saisir la date d'accord fixe l'échéance de « Collecter les 2 devis signés ». La déplacer décale l'échéance, sauf si elle a été retouchée à la main. En achat comptant, l'échéance suit le compromis ;
  - un achat-revente n'a aucune tâche d'ameublement et reçoit « Mettre le bien en vente » ; une opération du client interne ne reçoit pas les tâches 43 et 44 ;
  - une limite de prêt saisie à J-5 produit tout de suite l'alerte J-7, puis J-2 le moment venu ; plus jamais après l'accord ; jamais en standby ;
  - une tâche échue ne produit qu'un rappel par jour, alors que la fonction tourne toutes les heures ;
  - le premier passage du résumé échoue volontairement : le suivant l'envoie, une seule fois. Le résumé arrive vers 7 h 30, et pas à quelqu'un qui n'a rien.

**S5. Documents et Outlook (semaines 9 et 10)**, en trois étapes depuis le plan du 28 décembre 2026 (`docs/v2/sprint-5/README.md`) : documents, fichiers de Notion et répétition générale, mails
- **1re semaine** :
  - bucket privé et policies ;
  - dépôt en 3 temps depuis le téléphone (photo, PDF, HEIC), route de lecture, suppression par la route, photos dans le fil ;
  - script des fichiers de la reprise, puis **répétition générale** en fin de semaine.
- **2e semaine** :
  - extraction de `genererFichePdf` (R2 rejoué), archivage de la fiche, variante « mail » de la fiche (ou session d'envoi, selon le choix d'Alvin) ;
  - `lib/microsoft/graph.ts`, `POST /api/mails` et les 3 modèles ;
  - script de copie mensuelle du bucket (`scripts/sauvegarder-documents.ts`, écrit avec l'étape 2).
- **Recette** :
  - un PDF de 10 Mo déposé depuis un iPhone s'ouvre sur un autre poste ; le lien expire après 60 secondes ; l'adresse publique de l'objet ne fonctionne pas ;
  - la déco rejoint une opération et ne voit toujours pas la fiche de renseignements du client, ni en base ni dans le stockage ;
  - une coupure pendant l'envoi ne laisse aucun document visible, et la ligne est purgée sous 24 heures sans trace dans le fil ;
  - un mail avec une fiche réelle à 6 photos jointe arrive chez un client test. Il figure dans les éléments envoyés du chargé et dans le fil ;
  - un double clic n'envoie qu'un mail ; une boîte hors du groupe est refusée par Exchange ; une pièce d'un autre client est refusée ;
  - répétition générale : contrôles bloquants au vert, fichiers identiques en nombre et en empreintes.

**S6. Bascule (semaines 11 et 12)**
- **1re semaine** : dernières corrections, J-3, puis J0 le vendredi soir (section 10).
- **2e semaine** : prise en main le lundi, puis accompagnement toute la semaine. L'écran de modification des modèles est fait si le temps le permet.
- **Recette** :
  - contrôles bloquants au vert, relance annoncée à 0 changement, échantillon validé par Lucas ;
  - Notion en lecture seule ;
  - chaque membre, connecté sur son téléphone, a coché une tâche.

**Suivi après le sprint 6** (un mois, annoncé à l'équipe)
- À J+10, aucune saisie dans Notion.
- Pendant 4 semaines, mesure d'usage par personne : commentaires, tâches cochées, changements d'étape.
- Après un mois : revue de la checklist (une tâche jamais cochée sort du modèle) et décision sur le rappel des dossiers sans activité.

**En cas de glissement**, reporter dans cet ordre : l'écran de modification des modèles, les photos dans le fil, puis l'envoi Graph (les liens du bouton « Écrire » restent). Jamais la sécurité du sprint 1 ni les contrôles de la reprise.

## 12. Risques et parades

| Risque | Parade |
|---|---|
| Adoption, déjà ratée avec Notion | Notion en lecture seule dès la bascule (jamais deux outils) ; un seul geste obligatoire dans le suivi d'une opération ; résumé du matin ; écran Opérations utilisé par Lucas en réunion ; mesure d'usage pendant 4 semaines ; revue de la checklist après un mois. |
| Faille d'inscription existante | Domaine vérifié côté serveur, adresse vide comprise ; comptes inactifs à la création ; réactivation des 7 comptes dans la première migration, annulée si une adresse est fausse, avant toute donnée client. |
| Écritures refusées en silence | `ecritureVerifiee()` partout, existant compris (`deleteProject`, duplication) ; mode consultation ; tests RLS négatifs. |
| Notification qui fait échouer une écriture | Un seul point d'insertion, qui ne lève jamais et journalise ses échecs. |
| Pièces confidentielles lues par un collègue | Droit qu'on ne peut pas s'accorder soi-même (chargé, référent, admins) ; confidentialité imposée par la base ; déclassement réservé aux admins. |
| Mauvais rapprochement de clients | Fusion automatique seulement sur un mail ou une clé identique ; décisions rejouées, « distincts » par défaut ; fusion réversible ; revue de Lucas au sprint 4. |
| Sens incertain de données Notion (Archivé, montant négocié, date d'entrée) | Questions datées avant la reprise n°2 ; distribution des valeurs dans le rapport ; données brutes conservées. |
| Tempête de notifications le jour de l'import | Garde de reprise dans chaque trigger, sans effet depuis l'API ; tâches planifiées suspendues pendant l'import ; contrôle bloquant « zéro notification, zéro tâche, zéro mail ». |
| Bruit des notifications | Seulement l'actionnable ; groupage par personne ; 5 minutes avant le mail ; une notification par changement d'étape. |
| Historique effacé par erreur | Aucune suppression de client, d'opération ni de modèle, admins compris ; clés en `RESTRICT`, même depuis le dashboard ; fusion par une fonction d'administration. |
| Graph trop large, ou certificat volé | Aucun consentement Entra ; rôle Exchange limité au groupe ; certificat en production seulement ; expéditeur imposé par la base ; pièces jointes lues sous RLS ; mode simulé ailleurs. |
| Fiche PDF trop lourde pour Graph | Mesure au sprint 4 ; variante « mail » aux images réduites par défaut, vérifiée par un rendu réel. |
| Fuite de documents | Bucket privé ; liens de 60 secondes produits par une route qui revérifie les droits ; confidentialité jusque dans le stockage ; aucune suppression ni remplacement depuis le navigateur. |
| Perte de fichiers (le stockage n'est pas dans les sauvegardes Supabase) | Aucune suppression depuis le navigateur ; copie mensuelle du bucket vers SharePoint par Alvin. |
| Tâches planifiées en panne silencieuse | Routes dans les `publicPaths` ; passages horaires avec rattrapage ; `capsul-controle`, journal et bandeau rouge aux admins, indépendants des routes ; délai de 30 secondes pour `pg_net`. |
| Temps réel coupé sur téléphone | La table fait foi : relecture au premier plan, à la reconnexion et toutes les 5 minutes. |
| Previews branchées sur la production | Branche de recette pour les previews ; `EMAIL_MODE` et `GRAPH_MODE` simulés hors production ; jeton de contournement Vercel dans la Vault de la branche. |
| Données créées en production avant la bascule | Routes fermées par `proxy.ts` tant que le drapeau est éteint ; pré-contrôle « zéro client, zéro opération » à J0. |
| Régression de l'existant | Ajouts seulement ; R1 à R6 à chaque sprint ; écrans et routes fermés jusqu'à la bascule. |
| Développeur seul, logique en triggers | Fonctions courtes et commentées ; script SQL qui déroule une opération complète sur la recette ; test qui compare les codes SQL et TypeScript ; périmètre tenu (pas de glisser-déposer, pas de lecture des mails, pas de statistiques dédiées). |
| Glissement vers les Phases 2 et 3 | Seuls les crochets listés en section 8 sont posés. |
| Confusion entre projet, opération et fiche | Libellés fixes ; « Fiches » dans la navigation ; guide d'une page. |
| RGPD | Accès réservé aux comptes actifs ; minimisation à la reprise ; pièces confidentielles ; durées de conservation (section 13) ; région d'hébergement vérifiée le premier jour ; accords de traitement Supabase, Vercel, Resend et Microsoft ; procédure d'effacement écrite. |
| Coût de Supabase | Pro et branche de recette, environ 35 $ par mois ; PITR en option seulement. |
| NoteForms branché sur Notion | Décision prise avant J-3. |

## 13. Questions ouvertes

Chaque question a une réponse par défaut, appliquée si elle reste ouverte.

### Pour Lucas
**Répondu le 21 décembre 2026 : défauts gardés** pour toutes les questions encore ouvertes ci-dessous, et rapport de rapprochement des clients validé par Lucas.

**Avant le sprint 3** (reprise des opérations)
1. Que signifie « Archivé » dans Notion ? **Répondu : un projet qui n'a pas abouti, mis de côté.** Toujours `abandonnee`, motif `archive_notion` ; « Archivé » avec l'étape Terminé part en anomalie.
2. « Montant négocié » : prix obtenu ou remise ? **Répondu : la remise obtenue sur le prix d'achat** (par exemple −4 000 €). Voir la section 10.

**Avant le sprint 4** (tâches)

3. Validation des 46 modèles (titres, responsables, délais), et qui envoie la liste de matériaux aux artisans, la déco ou le chargé ? **Répondu : validés**, avec la déco pour la liste de matériaux.
4. Quels sont les « 5 points essentiels au compromis » ? **Proposition à préparer par Claude après recherche**, à valider par Alvin et Lucas avant le sprint 4.

**Pendant le sprint 4** : relecture du rapport de rapprochement des clients et des défauts appliqués (section 10).

**Vocabulaire**

5. Libellé du suivi : « Opérations » ou « Projets », comme dans Notion ? **Répondu : « Opérations ».** Dans Studio, « projet » désigne depuis un an la fiche d'analyse (adresse `/projets`, PDF « fiche projet », habitudes des chargés) : réutiliser le mot pour le suivi lui garderait deux sens pendant des mois. Si Lucas préfère « Projets », seul le libellé change.
6. Étape finale : « Terminé », comme dans Notion, ou « Terminée » ? **Répondu : « Terminée »**, accordé avec « opération ».
7. Opération arrêtée avec un motif : « Archivée », comme dans Notion, ou « Abandonnée » ? **Répondu : « Abandonnée »**, plus clair à côté des motifs.

**Fonctionnement**

8. Qui est le responsable travaux ? **Par défaut le référent de l'opération**, remplaçable par un intervenant « travaux ».
9. « Date d'entrée » = date de signature du contrat, et « Budget » = enveloppe totale ? **Par défaut oui pour les deux.**
10. Étape Finalisation entre Décoration et Terminée ? **Par défaut non** : ses tâches naissent au passage en Terminée.
11. Achats-reventes de Lucas : un client interne « Lucas Ulmann (marchand) », hors statistiques clients, sans étape Revente, sans questionnaire de satisfaction ni avis Google ? **Par défaut oui** (date et prix de revente, tâche « Mettre le bien en vente »).
12. Statuts clients : les 7 libellés de Notion, avec Sous offre et Sous projet déduits des opérations, et Standby affiché quand la seule opération active est en standby ? **Par défaut oui.**
13. Rappel au chargé quand un dossier n'a pas bougé depuis 14 jours en compromis ou 7 en travaux ? **Par défaut non** : seulement « sans activité depuis 21 jours » dans le résumé admin du lundi, à revoir après un mois.
14. Origine du client obligatoire à la création, et complétée pour les clients actifs la semaine de la bascule ? **Par défaut oui.**
15. Clients sans chargé à la reprise ? **Par défaut, chaque chargé reprend les siens le lundi de la bascule**, et Lucas attribue le reste dans la semaine.
16. Exploitation d'une opération : LLD (colocation comprise) et LCD, ou une valeur à part pour la colocation ? **Par défaut LLD et LCD.**
17. Une fiche dupliquée garde-t-elle son rattachement au client ? **Par défaut oui.**
18. Montants reçus par Capsul (rétro-commission de l'entreprise de rénovation, commission de VANETYS) saisis sur chaque opération dès la Phase 1, par la gestion ? **Par défaut oui**, pour la Phase 3.
19. Résumé du matin à 7 h 30 du lundi au vendredi, et mail rapide de 7 h à 20 h ? **Par défaut oui.**

**Données et conservation**

20. Reprendre les clients de l'ancienne base sans opération ? **Par défaut non** : ils restent dans l'export archivé.
21. Stocker les pièces d'identité dans Studio ? **Par défaut non** ; si oui, seulement en confidentiel.
22. NoteForms après la bascule ? **Par défaut une petite base Notion dédiée au formulaire, et le dépôt manuel du PDF**, puis un webhook en Phase 2.
23. Conservation : notifications lues 90 jours, documents des clients terminés conservés, clients OFF sans opération effacés après 3 ans ? **Par défaut oui**, à confirmer avec un juriste.

### Pour Alvin
1. Option de droits et les 10 points de la section 7 ? **Répondu : l'option 2 et les réponses par défaut**, Quentin chargé.
2. Lucas peut-il activer ou désactiver un compte, et changer ses fonctions, sans le dashboard, par une fonction réservée aux admins (`users` restant sans droit d'écriture depuis l'API) ? **Par défaut non**, avec une procédure écrite pour Alvin.
3. Contrôle du domaine par une exception dans `handle_new_user`, ou par le hook « Before User Created » ? **Par défaut l'exception**, plus simple à tester, avec la traduction du message générique dans `translateAuthError`.
4. Recette : branche persistante sur Pro, ou projet séparé gratuit ? **Par défaut la branche.** Vérifié le 3 décembre : l'historique commence en juillet 2026 (12 migrations) et ne contient pas la création de `projects`, `users`, `project_images` ni `config`. Le sprint 1 commence donc par un instantané du schéma actuel, posé comme migration de base, sinon une branche de recette naît sans ces tables.
5. Copier chaque migration de la v2 dans `supabase/migrations/` du dépôt, toujours appliquée par `apply_migration` ? **Par défaut oui**, pour la rejouer sur la recette et la relire.
6. Graph : permission d'application limitée par le rôle Exchange, certificat en production seulement ? **Par défaut oui.** La délégation par utilisateur est écartée : jetons à stocker, reconnexions imposées par la double authentification.
7. Envoi Graph au sprint 5, ou en Phase 2 si l'application n'est pas prête ? Et pour la fiche jointe, variante « mail » ou session d'envoi (qui demande la lecture des 7 boîtes) ? **Par défaut le sprint 5 et la variante « mail »**, sans jamais retarder la bascule.
8. Préférences de notification par personne ? **Par défaut aucune en Phase 1** ; une table à deux interrupteurs si quelqu'un le demande.
9. Restauration à un instant donné (PITR) la première année ? **Par défaut non** : 100 $ par mois, plus une instance plus grosse. On garde les sauvegardes quotidiennes de Pro, un `pg_dump` avant chaque migration sensible et la copie mensuelle du stockage.
10. Hébergement du projet dans l'Union européenne et accords de traitement en place ? **Vérifié le 3 décembre : région `eu-central-1` (Francfort).** Reste à signer l'accord de traitement de Supabase (DPA) et à l'inscrire au registre RGPD. Si la région est hors de l'Union, on la garde en Phase 1 à condition que l'accord de traitement et les clauses types de Supabase soient signés et inscrits au registre RGPD. Sinon, on recrée le projet dans l'Union avant la migration socle, seul moment où aucune donnée client n'a encore été reprise.
11. Fonctions des comptes : **Répondu : Alvin gestion ; Lucas direction et chargé ; Quentin chargé ; Eloïse, Florian et Jules chargés ; Enzo déco.** Constaté le 3 décembre : 7 comptes, dont 2 au nom d'Alvin (un admin, un chargé), aucun pour Enzo, Lucas pas encore admin. Avant la migration socle : créer le compte d'Enzo, passer Lucas admin, décider du second compte d'Alvin (la migration vérifie 7 comptes actifs et 2 admins).
12. Écran de modification des modèles au sprint 6, ou corrections par migration ? **Par défaut au sprint 6, si le temps le permet.**
