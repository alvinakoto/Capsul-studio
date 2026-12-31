# Sprint 3 de la v2 : dossier

Pour Alvin (spécification `docs/v2/phase-1.md`, sections 2.5, 2.6, 4, 6, 7 et 11, sprint 3 ; plan validé le 22 décembre 2026, avec les choix par défaut). Écrit le 22 décembre 2026.

Le sprint 3 apporte le fil (commentaires, mentions), les notifications (cloche, page, mails rapides) et les tâches planifiées de la base qui envoient les mails et surveillent les pannes.

| Étape | État |
|---|---|
| Migration `v2_fil_notifications` (commentaires, mentions, notifications, temps réel) | éprouvée sur le banc (section 3) ; **appliquée sur la recette le 22 décembre 2026** (version `20261222152109`, section 4.1) ; pas en production |
| Migration `v2_planification` (pg_cron, pg_net, tâches planifiées, état pour les admins) | éprouvée sur le banc et avec un vrai pg_cron (section 3) ; **appliquée sur la recette le 22 décembre 2026** (version `20261222152620`) ; pas en production |
| Écrans du fil et des notifications, route des mails rapides, derrière `SUIVI_ACTIF` | écrits ; vérifiés dans un navigateur sur une pile locale (section 3) |
| Secrets (Vercel et Vault) | **posés par Alvin le 22 décembre 2026**, preview redéployée (section 4.3) |
| Recette d'Alvin sur la preview | **faite le 23 décembre 2026** : critères 1 à 6, 8 et 9 validés, le 7 au sprint 4 (section 5) |
| Écarts par rapport à la spécification | **les 10 validés par Alvin le 23 décembre 2026** (section 1) |

Hors du sprint 3, comme convenu : « En faire une tâche », l'écran Aujourd'hui, les rappels et le résumé du matin (sprint 4) ; les photos du point chantier, les documents et Outlook (sprint 5).

## 1. Les migrations

### `v2_fil_notifications`
Fichier : `supabase/migrations/20261222160000_v2_fil_notifications.sql` (la version changera pour celle que lui donnera la production). Annulation : `supabase/retour_arriere/`, même nom de fichier, sous le nom `annulation_fil_notifications` (README de ce dossier, section 14).

**Effet sur l'application en service : aucun.** Le fil et les notifications ne servent qu'aux écrans du suivi, derrière `SUIVI_ACTIF`, et les tables du suivi sont vides en production.

- **Commentaires.** Chacun commente ce qu'il voit. L'auteur et l'heure sont posés par la base (jamais l'heure du téléphone) ; un commentaire vide est refusé. Seul l'auteur modifie son texte (« modifié », heure posée par la base) ou le retire : le texte et les mentions sont alors effacés en base, l'écran affiche « Message supprimé », et le commentaire ne se modifie plus. Les autres colonnes ne s'écrivent pas depuis l'application (droits de colonnes).
- **Mentions.** Dans le texte, un jeton `<@identifiant>` ; la base en relève les comptes actifs autres que l'auteur. L'écran affiche « @Prénom » avec le nom actuel (le nom complet si deux personnes de l'équipe ont le même prénom).
- **Notifications écrites par la base** (`private.notifier`, seul point d'écriture, qui ne fait jamais échouer le commentaire ou le changement qui l'a produite) :

  | Événement | Qui est prévenu | Mail rapide |
  |---|---|---|
  | Mention | la personne mentionnée ; en modifiant un commentaire, seulement la nouvelle personne | oui |
  | Commentaire sur une opération | ses intervenants, sauf l'auteur et les mentionnés | non |
  | Commentaire sur le client lui-même | son chargé, s'il en a un | non |
  | Étape ou statut changé par un autre | le référent et la déco | non |
  | Quelqu'un rejoint l'opération (ou y est ajouté par un autre) | le référent | non |

  Jamais pour ses propres actions, jamais vers un compte inactif, rien pendant la reprise ni pendant la copie vers la production.
- **Lecture.** Chacun ne lit que ses notifications, et ne fait que les marquer lues, à l'heure de la base. Depuis le 31 décembre 2026, une notification lue se remet aussi en non lue (section 7).
- **Temps réel.** Les tables `activites` et `notifications` rejoignent la publication `supabase_realtime` : un commentaire ou une notification arrive sans recharger, sous la RLS de celui qui reçoit.
- **Mails rapides.** `reserver_notifications_email` (clé de service seulement) réserve pour 10 minutes ce qu'attendent les personnes dont une notification rapide n'est pas lue depuis 5 minutes ; `marquer_notifications_email` note l'envoi ou l'échec (5 essais au plus).

### `v2_planification`
Fichier : `supabase/migrations/20261222170000_v2_planification.sql`. Annulation : `annulation_planification` (README de `supabase/retour_arriere/`, section 15), qui passe avant celle du fil.

**Effet sur l'application en service : aucun.** Les tâches n'appellent que les routes du suivi, et seulement quand un mail attend ; le ménage ne supprime rien tant que les tables sont vides.

- Extensions `pg_net` (déjà là sur la recette) et `pg_cron`, créées seulement si elles manquent.
- Trois tâches planifiées (heures en UTC) :
  - `capsul-notifications`, toutes les 5 minutes : appelle `/api/cron/notifications` seulement s'il y a un mail rapide en attente, de 7 h à 20 h à Paris ;
  - `capsul-controle`, chaque heure à la 20e minute : note dans `private.journal_cron` les appels qui n'ont pas répondu 200 (avec la route et le début de la réponse), ceux restés sans réponse et les tâches en échec ;
  - `capsul-menage`, chaque nuit à 2 h 15 UTC : notifications lues depuis plus de 90 jours, journaux de plus de 90 jours, historique de pg_cron de plus de 30 jours.
- Adresse et secret lus dans Vault (`studio_url`, `cron_secret`, et `vercel_bypass` sur la recette) : rien dans le dépôt. Tant qu'un secret manque, rien n'est appelé et l'incident « secret absent » s'affiche aux admins.
- `etat_planification()` (admins) : incidents des 7 derniers jours, plus les tâches absentes, désactivées ou arrêtées. Studio affiche un bandeau rouge aux admins pour un incident de moins de 24 heures.

### Écarts et précisions par rapport à la spécification (validés par Alvin le 23 décembre 2026, tous les 10)
1. **Un commentaire retiré efface ses notifications encore non lues** (ajout) : aucun mail ne part pour un message supprimé. Une notification déjà lue reste.
2. **L'auteur d'un commentaire est posé par la base** (la spécification le fait seulement vérifier par la policy) : un auteur forgé est remplacé par le compte connecté.
3. **`a_client`** (le client d'une ligne est celui de son opération) est posé dès maintenant sur `activites` ; la même fonction servira aux tâches, documents et mails des sprints 4 et 5.
4. **Une seule notification « étape » par enregistrement**, même quand l'étape et le statut changent ensemble (passage en Terminée).
5. **« Rejoint » aussi quand un autre ajoute l'intervenant** (« Lucas a ajouté Quentin à l'opération (Travaux) ») ; jamais pour la déco ajoutée d'office à la création.
6. **`reserver_notifications_email(p_limite)`** : `p_limite` compte des personnes (20 par défaut), pas des notifications ; toutes les notifications en attente d'une personne partent dans le même mail, même les plus récentes. **`marquer_notifications_email`** est ajoutée pour noter le résultat.
7. **Hors de la production, l'envoi est simulé et noté comme un envoi** : la notification affiche « Mail simulé (recette) », et le journal de la fonction Vercel en garde l'objet. Ainsi « une preview n'envoie aucun vrai mail » et « non lue après 5 minutes, la mention part une seule fois » se vérifient sur la recette.
8. **Bouton « Point chantier » à partir de l'étape Travaux** (Travaux, Décoration, Terminée) ; avant, il ne servirait pas.
9. **Lien des notifications de commentaire** : `/operations/<id>?activite=<id>` (ou `/clients/...`) ; la page ouvre l'onglet Fil sur téléphone et met le commentaire en valeur.
10. **pg_cron dans `pg_catalog`, sans droits accordés par la migration** : la plateforme les pose déjà ; les accorder en plus empêchait l'extension de se réinstaller (constaté à l'essai, section 3).

## 2. Les écrans (derrière `SUIVI_ACTIF`)

- **Fil d'une opération et d'un client** (`components/operations/FilActivite.tsx`) : zone de saisie en tête (`CompositeurCommentaire.tsx`) avec « Mentionner », « Point chantier » (Avancement, Observations, Avis du client), liste des personnes dès « @ » (ouverte au-dessus du champ, à cause du clavier du téléphone), Ctrl ou ⌘ + Entrée pour publier, brouillon gardé sur l'appareil et effacé seulement une fois le commentaire enregistré. Liens cliquables (`rel="noopener noreferrer"`), aucun HTML. « Modifier » et « Supprimer » (avec confirmation) sur ses propres commentaires. Filtre Tout, Commentaires, Événements. Temps réel, et relecture à l'abonnement, au retour au premier plan et au retour du réseau. Sur la fiche client, un commentaire va sur le client lui-même (notes d'appel).
- **Présentation reprise le 23 décembre 2026** (`docs/v2/interface/README.md`) : événements sur une ligne grise, commentaires avec initiales, dates « il y a 20 min », mentions non lues en tête de la page Notifications et filtre « Toutes / Non lues ».
- **Notifications** (depuis le lot 3 de la reprise de l'interface, la pastille est sur « Aujourd'hui », et la page s'ouvre de là ou du panneau du compte) : « Notifications » en tête de la barre latérale, avec le nombre de non lues ; sur téléphone, pastille sur l'onglet Compte et « Notifications » en première ligne de son panneau (en attendant l'onglet Aujourd'hui). Page `/notifications` : la plus récente en premier, non lues en gras, début du commentaire, « Envoyé par mail » ou « Mail simulé (recette) », « Tout marquer comme lu ». Message bref en bas de l'écran pour une mention. Compteur relu à l'ouverture, à l'abonnement, au retour au premier plan, au retour du réseau et toutes les 5 minutes.
- **Admins** : bandeau rouge en haut de l'écran pour un incident des tâches planifiées de moins de 24 heures ; détail des 7 jours en bas de la page Notifications.
- **Route `/api/cron/notifications`** (`app/api/cron/notifications/route.ts`, logique dans `lib/serveur/mailsRapides.ts`) : secret comparé à temps constant (401 sinon, 500 si `CRON_SECRET` manque), plage de 7 h à 20 h à Paris, un mail par personne, clé d'idempotence par lot, envoi par Resend en production seulement, 502 si un envoi échoue (le contrôle horaire le note). Ajoutée aux chemins publics de `proxy.ts` (elle vérifie son propre secret).
- Textes : `lib/data/notifications.ts` (notifications et mails), `lib/data/mentions.ts` (mentions, liens, point chantier), `lib/data/fil.ts` (ordre et fusion du fil). Importer, ne jamais recopier.

## 3. Les vérifications

```bash
bash test/rls/lancer.sh          # banc complet : 710 tests, 0 échec (15_fil_notifications : 83, 16_fil_api : 7, 17_planification : 24)
bash test/rls/essai_sur_existant.sh   # 81 vérifications, 0 échec
npx tsx test/fil.ts              # 46 vérifications : mentions, liens, fusion du fil, cohérence avec les migrations
npx tsx test/notifications.ts    # 32 vérifications : textes, mails, route (secret, plage horaire, regroupement, échecs)
```

- **Annulations** (scripts d'essai hors du dépôt) : 19 vérifications pour chacune ; empreintes identiques à la base sans la migration, publication comprise.
- **pg_cron réel** : dans un conteneur jetable de l'image de production, base `postgres` : trois tâches créées, appel HTTP réel vers un faux Studio (secret et en-tête de contournement reçus), réponse 401 notée par le contrôle, tâche en échec notée une fois, alerte quand une tâche ne tourne plus ou est désactivée, chargé refusé. Deux défauts trouvés ainsi et corrigés avant livraison : `nullif` préfixé (refusé par PostgreSQL) et droits sur `cron` qui empêchaient de rejouer l'installation.
- **Navigateur** (Chromium, ordinateur et téléphone 375 px), sur une pile locale : base du banc avec les migrations et le jeu de test, vrai PostgREST, fausse connexion. 28 constats, 0 échec : mention choisie dans la liste et jeton en base, lien cliquable, modification qui ne prévient que la nouvelle personne, brouillon repris au rechargement, filtre, pastille sur Compte, page Notifications, arrivée sur le commentaire (onglet Fil), mail simulé une seule fois (pas pour la notification déjà lue), « Tout marquer comme lu », retrait, note sur le client, bandeau rouge des admins (pas pour un chargé). Deux défauts trouvés ainsi et corrigés : compteur lu seulement à l'abonnement temps réel (il est maintenant lu dès l'ouverture), curseur au début du texte en modification.
- **Pas vérifiable en local** : le temps réel (aucun serveur Realtime dans la pile locale) et les vrais mails. À vérifier sur la recette (section 5) et, pour les mails, en production.
- Non-régression : `npx tsx lib/calculs/test.ts` (Créteil et immeuble inchangés), `next build` sans erreur, lint sans nouvelle erreur.

## 4. Mise en place sur la recette

### 4.1 Les deux migrations (faites le 22 décembre 2026, avec l'accord d'Alvin)
Appliquées sur la branche `recette` par `apply_migration` : `v2_fil_notifications` (version `20261222152109`), puis `v2_planification` (version `20261222152620`). Texte enregistré identique aux fichiers du dépôt (mêmes empreintes md5). Les fichiers gardent leur version locale jusqu'à la production, comme `v2_reprise_valeurs`. Rien en production.

Constaté sur la recette juste après :
- policies, triggers, publication temps réel (`activites`, `notifications`) et droits d'exécution en place ; clients, opérations et fil inchangés (168, 154, 185 lignes) ;
- essai annulé (rien gardé, recompté ensuite) : un admin commente une opération en mentionnant un collègue. Auteur, heure et mention posés par la base ; une notification de mention (mail rapide) et une pour l'intervenant de l'opération ; aucune pour l'auteur ; aucune erreur notée ; au retrait, texte, mentions et notifications non lues effacés ;
- pg_cron 1.6.4 installé (schéma `pg_catalog`, pg_net 0.20.4 déjà là) ; trois tâches actives ; Vault encore vide.

### 4.2 Les secrets (toi seul, jamais dans le chat ni dans le dépôt)
1. **Secret des tâches planifiées.** Dans le Terminal du Mac : `openssl rand -hex 32`. Garde la valeur pour les étapes 2 et 5.
2. **Vercel**, projet capsul-studio, Settings, Environment Variables, environnement Preview limité à la branche `verdict-aligne-simulateur-66b5xd` : `CRON_SECRET` = la valeur de l'étape 1.
3. **Vercel**, même endroit : `SUPABASE_SERVICE_ROLE_KEY` = la clé « service_role » (ou « secret ») de la **branche recette** (Supabase, branche recette, Project Settings, API Keys). Variable serveur : jamais de préfixe `NEXT_PUBLIC`.
4. **Vercel**, Settings, Deployment Protection, « Protection Bypass for Automation » : créer le secret, le copier.
5. **Supabase, branche recette, SQL Editor** :
   ```sql
   select vault.create_secret('https://capsul-studio-git-verdict-aligne-simulateu-cadfc0-capsul-studio.vercel.app', 'studio_url');
   select vault.create_secret('<valeur de l’étape 1>', 'cron_secret');
   select vault.create_secret('<secret de l’étape 4>', 'vercel_bypass');
   ```
   L'adresse est l'alias stable de la branche (jamais l'adresse d'un déploiement).
6. **Redéployer la preview** (les variables Vercel sont prises au déploiement), ou pousser le commit du sprint 3, qui la redéploie.

Pas de clé Resend sur la recette : aucun vrai mail n'en part.

### 4.3 Mise en place constatée (22 décembre 2026)
- Les trois secrets de Vault sont présents ; l'adresse est exacte, aucun espace en trop (seuls les noms et les longueurs ont été lus).
- Preview redéployée après les variables Vercel. Appel d'essai depuis la base : 200, une mention en attente envoyée en mail simulé, une seule fois.
- Deux incidents de la mise en place, attendus : « secret absent » (Vault encore vide) et un 500 « CRON_SECRET absent du serveur » (preview pas encore redéployée).
- Tâches planifiées : `capsul-notifications`, `capsul-controle` et `capsul-menage` ont tourné sans échec.

## 5. Recette (critères de la spécification, section 11)

| Critère | Comment le vérifier |
|---|---|
| Une mention apparaît en moins de 3 secondes sur un autre appareil, sans recharger | deux comptes, deux appareils : mention depuis l'un, la pastille et le message bref arrivent sur l'autre |
| Après 10 minutes de veille, le compteur est exact au retour au premier plan | téléphone en veille, mention depuis l'ordinateur, réveil : la pastille est à jour |
| Non lue après 5 minutes, la mention part par mail une seule fois ; lue avant, aucun mail | sur la recette : « Mail simulé (recette) » apparaît sur la notification non lue après 5 à 10 minutes, une seule fois ; rien sur celle lue avant |
| Ajouter une mention en modifiant un commentaire ne prévient que la nouvelle personne | modifier un commentaire en ajoutant « @Lucas » : seul Lucas reçoit une notification |
| Un commentaire sur un client sans chargé est enregistré, sans erreur ni notification | fiche d'un client « à attribuer », fil, publier |
| Le texte d'un commentaire retiré n'est plus en base | je le vérifie par une requête après ta suppression |
| « En faire une tâche » écrit « tâche créée » dans le fil | sprint 4 (choix par défaut n°1) |
| Une preview n'envoie aucun vrai mail | pas de clé Resend sur la preview ; « Mail simulé (recette) » |
| Les appels des tâches planifiées répondent 200 ; une route qui répond 401 fait apparaître le bandeau rouge dans l'heure | je vérifie les réponses (`net._http_response`) ; pour le 401, on change un instant `cron_secret` dans Vault, puis on le remet |

### 5.1 Résultat de la recette (23 décembre 2026)
| Critère | Résultat |
|---|---|
| Mention en moins de 3 secondes sur un autre appareil | validé par Alvin (ordinateur et téléphone) |
| Compteur exact après 10 minutes de veille | validé par Alvin |
| Mail une seule fois si non lue, aucun si lue | validé, et vérifié en base : mentions non lues envoyées en mail simulé une fois ; mentions lues avant 5 minutes, aucun mail |
| Mention ajoutée en modifiant : seule la nouvelle personne | validé, et vérifié en base (une seule notification nouvelle, pour la personne ajoutée) |
| Commentaire sur un client sans chargé | validé, et vérifié en base (commentaire sur le client, aucune notification, aucune erreur notée) |
| Texte d'un commentaire retiré absent de la base | vérifié en base (texte et mentions vides) ; sa mention, déjà envoyée par mail, reste dans les notifications, comme prévu |
| « En faire une tâche » | sprint 4 |
| Aucun vrai mail depuis une preview | validé (« Mail simulé (recette) ») |
| Appels en 200 ; un 401 fait apparaître le bandeau rouge | appels de la tâche en 200 ; essai du 401 (secret faussé puis rétabli dans la même transaction, jamais affiché) noté par le contrôle et vu par Alvin dans le bandeau. L'outil SQL a rejoué l'essai une seconde fois : ce second appel a fini sur une erreur réseau (« HTTP2 framing layer »), notée elle aussi ; secret vérifié identique ensuite, appel suivant en 200 |

## 6. Production, quand tu le décides
Même ordre (`v2_fil_notifications`, puis `v2_planification`) ; secrets de Vault `studio_url` (`https://studio.capsul-france.com`) et `cron_secret` (pas de `vercel_bypass`) ; variables Vercel de production `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` (production) et `RESEND_API_KEY` (clé d'envoi de Resend, domaine `capsul-france.com` déjà vérifié pour les mails de connexion). Les mails partent de `Capsul Studio <studio@capsul-france.com>`.

## 7. Des alertes qui disent tout, et « Marquer comme non lue » (31 décembre 2026)

Demande d'Alvin : une personne qui reçoit une alerte doit savoir ce qui arrive sans l'ouvrir ni chercher ailleurs, pour toutes les alertes ; et elle doit pouvoir la remettre en non lue, même déjà ouverte.

| Étape | État |
|---|---|
| Migration `v2_alertes` | éprouvée sur le banc ; **appliquée sur la recette le 31 décembre 2026** (version `20261231160135`, texte identique au fichier, essai annulé concluant, données inchangées) ; pas en production |
| Textes, page Notifications, message à l'écran, mail rapide | écrits et vérifiés dans un navigateur sur une pile locale |

### 7.1 Ce que dit chaque alerte

| Alerte | Avant | Maintenant |
|---|---|---|
| Échéance | « Acte prévu le 4 janvier 2027 » | « Acte prévu le lundi 4 janvier, dans 4 jours ». Une fois passée : « signé depuis », « accord saisi depuis », « nouvelle date : vendredi 22 janvier », « opération abandonnée depuis ». Dossier d'un collègue (admins, déco, travaux) : « Suivi par … » |
| Tâches d'une étape, ou reçues d'un autre référent | « 3 tâches vous attendent » | « 3 nouvelles tâches à faire (étape Compromis) », puis chaque tâche et sa date |
| Tâches du jour | « 3 tâches à faire aujourd'hui, dont 1 en retard » | la même phrase, puis les cinq plus pressées, avec leur dossier et leur date. Lue un autre jour, elle dit lequel (« le mercredi 30 décembre ») |
| Tâche confiée | son titre | son titre et « À faire pour le vendredi 8 janvier, dans 8 jours » ; puis « Faite depuis », « Confiée à … depuis » |
| Étape changée | « … a passé l'opération en Compromis » | « … a passé l'opération d'Offre validée à Compromis » |
| Mention, commentaire | 140 premiers caractères | 280, coupés entre deux mots |
| Message à l'écran | « Eloïse vous a mentionné » | avec le dossier et le début du message, la date de la tâche ou la liste des tâches ; 10 secondes, et tant que la souris est dessus |
| Mail rapide | le titre et le dossier | avec la date de la tâche, la liste des tâches ou le référent. Des dates seulement, jamais « demain » : un mail se lit parfois le lendemain |

Les titres, les dates et les noms sont lus au moment de l'affichage (`completer`, `lib/supabase/notifications.ts`) : une tâche faite, renommée ou décalée depuis se voit telle qu'elle est. Textes : `lib/data/notifications.ts` (`contenuNotification`), importer, ne jamais recopier.

### 7.2 Lue, non lue

- Chaque ligne de la page Notifications a son bouton, « Marquer comme non lue » ou « Marquer comme lue », qui n'ouvre rien. Le reste de la ligne ouvre le dossier et marque la notification lue, comme avant.
- Remise en non lue, elle compte de nouveau dans la pastille. Une mention revient dans « On vous attend », ici et sur « Aujourd'hui ».
- Elle ne fait partir aucun mail rapide : la personne l'a déjà vue.
- Elle suit ensuite la vie des autres : un rappel qui n'est plus vrai (date passée ou déplacée, tâches d'hier) disparaît, comme avant, et le rappel du jour prend sa place.

### 7.3 La base : `v2_alertes`

Fichier : `supabase/migrations/20261231170000_v2_alertes.sql`. Annulation : `annulation_alertes` (README de `supabase/retour_arriere/`, section 22), avant `annulation_rappels`.

Quatre fonctions complétées ; aucune table, aucun droit, aucune policy. `private.notifications_avant` laisse `lue_le` revenir à vide depuis l'application. Les notifications de tâches portent les identifiants de leurs tâches (`donnees.taches`, 20 au plus, les plus pressées d'abord) : ceux d'un lot sont retenus par `private.taches_apres` le temps de la transaction, puis rangés par personne par `private.notifier_taches` ; `private.rappeler` y met celles du jour.

**Effet sur l'application en service : aucun.** Sur une base sans la migration, l'écran donne le nombre des tâches sans leur liste, et « Marquer comme non lue » dit que ce n'est pas passé.

### 7.4 Vérifications

- Banc : 1 207 tests, 0 échec (`24_alertes.sql` : 38) ; 81 vérifications sur des données comme en production.
- Annulation : même schéma, à la ligne près, que la base sans la migration ; refus hors de l'ordre, sur une fonction inattendue et la seconde fois ; réapplication à l'identique ; les onze annulations dans l'ordre.
- `npx tsx test/notifications.ts` : 64 vérifications (textes, dates, ce qui s'est passé depuis, mail, route).
- Navigateur (ordinateur et téléphone, vrai PostgREST, faux temps réel) : 46 constats, 0 échec, à la souris, au clavier et au doigt ; cinq clics de suite laissent l'écran et la base d'accord ; un mail rapide part pour les autres alertes et pas pour celle remise en non lue.

### 7.5 Choix par défaut, à dire si quelque chose ne va pas

1. **Le mail ne montre toujours pas le texte d'un message** : il peut contenir des informations sur un client, et la spécification l'exclut. Le message à l'écran et la page le montrent.
2. Le message à l'écran s'affiche toujours pour les mentions et les tâches confiées seulement ; les autres alertes attendent dans la liste.
3. Cinq tâches au plus par alerte, puis « Et 3 autres tâches ».
