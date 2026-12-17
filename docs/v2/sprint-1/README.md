# Sprint 1 de la v2 : dossier de préparation

Pour Alvin, avant de valider le sprint 1 (spécification `docs/v2/phase-1.md`, sections 2, 7, 11 et 13). Rédigé le 3 décembre 2026, revu le 4 (annulations corrigées, inscriptions coupées, mesures refaites).

**Appliqué en production le 4 décembre 2026, vers 23 h 40 (heure de Paris).** Dans l'ordre, après les contrôles de la section 5 (tous conformes, 94 empreintes identiques) :
- bascule de l'historique : les 12 anciennes lignes archivées (`supabase_migrations.schema_migrations_archive_20261203`), la migration de base enregistrée seule, texte identique au fichier ;
- branche de recette `recette` (PostgreSQL 17.12, plus récent que la production) : socle refusé avec un seul admin sans rien changer, puis les quatre migrations et des essais en chargé (client créé pour un collègue, doublon signalé, origine « inconnue » refusée). Elle a révélé que les images récentes n'accordent plus par défaut les droits de lecture et d'écriture sur une nouvelle table : droits écrits explicitement dans le squelette et la migration des fonctions (sans effet en production) ;
- production : `v2_socle` (version `20261204224124`), fonctions posées pour les 8 comptes (Alvin back-office gestion, Lucas direction et chargé, les 5 comptes chargés, Enzo déco), `v2_squelette` (`20261204224414`), `v2_droits_clients` (`20261204224517`), `v2_rpc_clients` (`20261204224601`). Chaque texte enregistré est identique au fichier (même md5).

Après : schéma de production identique au banc (454 empreintes, même empreinte globale) ; fiches, photos, villes, comptes et fichiers inchangés (mêmes empreintes de données avant et après) ; 8 comptes actifs dont 2 admins ; lecture anonyme de Reims (PDF diagnostic) intacte ; un chargé lit ses fiches et l'annuaire, un admin toutes les fiches. Pas de `pg_dump` (aucun accès direct à la base depuis la session de travail) : les migrations n'ajoutent que des colonnes, des tables et des règles, et les empreintes de données le confirment. Fichiers renommés sous ces versions (`git mv`, migrations et annulations) ; banc rejoué : 444 tests, 81 vérifications, 0 échec.

Le reste du dossier décrit la préparation, telle qu'elle a été faite avant l'application.

Le reste du dossier :
- migrations : `supabase/migrations/` (la migration de base `20261203100000_schema_initial.sql`, puis les quatre du sprint 1) ;
- annulations : `supabase/retour_arriere/` et son `README.md` ;
- bascule de l'historique des migrations : `docs/v2/sprint-1/historique-migrations.md` ;
- tests : `test/rls/`.

## 1. En bref

### Ce qui est prêt
- Quatre migrations, dans cet ordre : socle, squelette, droits des clients, fonctions de l'écran « Nouveau client ». Chacune tient en une transaction et s'annule sans rien changer au moindre écart : un verrou trop long pour toutes, et pour le socle un nombre d'admins différent de 2, un compte hors du domaine ou une policy inconnue. Chacune a son script d'annulation, éprouvé.
- Le banc local : 444 tests, et 81 vérifications sur des données comme en production, tous au vert. Sur 67 mutations du code, 56 sont détectées par le banc ; les 11 autres n'ont aucun effet au sprint 1 (section 4).
- Les quatre scripts d'annulation, repris en cinq tours de corrections, chacun contre-vérifié (N2 à N9 résolus, ainsi que N1 dans l'en-tête du socle, section 8.3). Rejoués le 4 décembre, ils ramènent exactement le schéma de production, et le cycle complet de leur README (export, comptes inactifs bannis sans en supprimer aucun, rétablissement, levée des bannissements, réimport contrôlé) passe avec ses blocs de code tels quels (section 6.6). N10, le moment des relevés pris avant `annulation_socle`, est corrigé le 4 décembre : relevés pris après les bannissements, juste avant le contrôle (section 8.3).
- La bascule de l'historique des migrations : écrite et répétée, pas exécutée.

### Ce que ça change pour l'équipe
- Les 7 comptes existants sont activés par le socle : fiches, photos, villes et PDF ne changent pas.
- Un compte qui s'inscrit est inactif. Il ne voit rien tant qu'un admin ne l'a pas activé.
- La base refuse toute adresse hors de `@capsul-france.com`, à l'inscription comme au changement d'adresse, même par appel direct à l'API.
- Seul le propriétaire d'une fiche, ou un admin, dépose, remplace ou supprime ses photos. Aujourd'hui, n'importe quel compte connecté le peut.
- Tout membre actif lit l'annuaire de l'équipe : nom, adresse, téléphone, rôle et fonctions.
- Un compte qui quitte l'équipe se désactive et se bannit, il ne se supprime pas (spécification, « Principes », point 12). S'il a supprimé une fiche, la base refuse d'ailleurs de le supprimer.
- Les tables des clients existent, sans écran tant que le drapeau `SUIVI_ACTIF` est éteint.
- Le soir de la mise en production, une page, un enregistrement, une connexion ou un envoi de photo peut échouer une fois : il suffit de recommencer.

### À faire par Alvin avant toute application, dans l'ordre
1. Questions de la section 8.2 : répondues le 4 décembre (réponses en tête de 8.2). N1 à N10 sont résolus (8.3).
2. Sans migration (question 2) : inscriptions coupées dans le dashboard le 3 décembre, et connexions anonymes désactivées (confirmé par Alvin le 4 décembre). L'équipe est au complet : aucune nouvelle inscription n'est prévue.
3. Activer l'offre Pro (branche de recette) et signer l'accord de traitement de Supabase (spécification, section 13, Alvin n°10).
4. Décider du second compte d'Alvin : le socle l'active comme les autres. Le désactiver ensuite s'il ne sert pas.
5. Passer Lucas admin depuis le dashboard. Le socle s'annule s'il n'y a pas exactement 2 admins, Alvin et Lucas (1 aujourd'hui).
6. Livrer le code marqué « avant la migration » (section 7).
7. Donner l'accord écrit pour la bascule de l'historique, puis dérouler la section 6.

## 2. Les migrations, une par une

| Ordre | Fichier (`supabase/migrations/`) | Nom `apply_migration` | Annulation : fichier de même nom dans `supabase/retour_arriere/`, appliqué sous ce nom |
|---|---|---|---|
| 1 | `20261204224124_v2_socle.sql` | `v2_socle` | `annulation_socle`, en dernier |
| 2 | `20261204224414_v2_squelette.sql` | `v2_squelette` | `annulation_squelette` |
| 3 | `20261204224517_v2_droits_clients.sql` | `v2_droits_clients` | `annulation_droits_clients` |
| 4 | `20261204224601_v2_rpc_clients.sql` | `v2_rpc_clients` | `annulation_rpc_clients`, en premier |

Règles communes :
- chaque fichier commence par `set local lock_timeout = '5s';` et `set local transaction_timeout = '6s';`. Au-delà de 5 s d'attente d'un verrou, ou de 6 s en tout, la migration s'annule sans rien changer, avant les 8 s au bout desquelles une page de l'application échoue. Une requête anonyme (PDF diagnostic) échoue, elle, au bout de 3 s : d'où l'heure creuse. Le banc vérifie ces deux lignes ;
- le socle et la migration des droits finissent par un contrôle qui annule tout si une fonction de `private` reste exécutable par `public` ou `anon` ; celle des fonctions vérifie de même `creer_client` et `clients_similaires` ;
- `query` = le contenu du fichier, à l'identique. Une fois appliqué en production, un fichier ne se modifie plus : une correction est une nouvelle migration ;
- durée sans attente, en rôle `postgres`, sur des données comme en production : de 62 à 105, de 102 à 152, de 23 à 29 et de 7 à 11 ms dans la transaction, selon la charge de la machine (12 essais le 4 décembre), et de 0,1 à 0,27 s de bout en bout, lancement de psql compris (une fois 0,51 s) ;
- les annulations se jouent dans l'ordre inverse, par `apply_migration` sous le nom du tableau, puis se copient dans `supabase/migrations/` sous la version donnée par la production, jamais sous le nom d'origine (la copie écraserait la migration). Chaque script porte le nom de fichier de sa migration, se renomme avec elle (6.4, étape 5) et se trouve par ce nom (`*_v2_socle.sql`, par exemple) dans les commandes de son mode d'emploi : `supabase/retour_arriere/README.md`.

### 2.1 Socle
**But.** Poser les comptes actifs et la règle du domaine, et durcir l'existant, avant toute donnée client.

**Contenu.**
- Extensions `pg_trgm` et `unaccent` (schéma `extensions`).
- `users.actif` (faux par défaut) et `users.fonctions` (6 codes). Tous les comptes existants sont activés, puis un contrôle annule tout si un compte est hors du domaine (dans `public.users` ou dans `auth.users`) ou s'il n'y a pas exactement 2 admins. Le message dit quoi corriger.
- Douze fonctions dans `private` : compte actif, date de Paris, reprise, normalisation, horodatage, règle du domaine, gardes des fiches. `private.is_admin()` exige désormais un compte actif.
- `handle_new_user` refuse une adresse hors du domaine (`domaine_non_autorise`). Le trigger `on_auth_user_email_change` sur `auth.users` refuse un changement d'adresse hors du domaine et recopie la nouvelle adresse dans `users.email`.
- Les 16 policies relevées le 3 décembre (`projects`, `project_images`, `users`, `villes`, `storage.objects`) sont remplacées par 19 policies, avec une clause `to` explicite et un compte actif exigé (sauf la lecture anonyme des 5 colonnes de `villes` et la lecture de sa propre ligne de `users`). La migration s'annule si une autre policy existe sur ces tables.
- L'identifiant d'une fiche est figé depuis l'API (`b_projects_avant`). Le dernier propriétaire de chaque fiche supprimée est gardé dans `private.fiches_supprimees` (`c_fiche_supprimee`), pour qu'il puisse vider le dossier de photos.
- Annuaire : tout membre actif lit tous les comptes, et chacun lit sa propre ligne, même inactif.

**Effet sur l'application en service.** Aucun changement visible pour les 7 comptes. Un compte inscrit ensuite est inactif : l'écran d'attente doit être en ligne avant toute inscription (section 7). Une inscription hors du domaine reçoit « Database error saving new user », à traduire. Pendant les quelques dixièmes de seconde de l'application, pages, enregistrements, connexions et envois de photos attendent, et l'un d'eux peut échouer une fois (section 6). Un envoi de photo tient en deux requêtes : si c'est l'ajout de la ligne `project_images` qui est annulé, le fichier déjà déposé reste dans le dossier de la fiche, invisible dans l'application, jusqu'à la suppression de la fiche, tant que `uploadPhoto` n'est pas corrigé (section 7, point 5). Le nouvel essai passe, sous un autre nom de fichier.

**Annuler.** `annulation_socle`, après les trois autres. Elle refuse tant qu'un compte est inactif, et recompte ces comptes une fois `users` verrouillée. Bannir alors tous les comptes inactifs, sans en supprimer aucun : la spécification exclut de supprimer un compte (« Principes », point 12). Un compte ne se supprime que sur décision explicite d'Alvin, s'il n'a ni fiche, ni fiche supprimée, et ne figure pas dans la liste des comptes cités par l'export des tables du suivi (`comptes_cites.csv`). Puis rejouer la version sans réglage, qui doit nommer exactement les comptes bannis (sinon un compte a changé d'état depuis leur liste : la liste et les relevés le suivent, puis on refait ce contrôle), et appliquer la version forcée ; si Alvin a fait supprimer tous les comptes inactifs, la version sans réglage passe, et c'est elle qu'on copie. Elle efface sans refus les fonctions des comptes et `private.fiches_supprimees` : les relever juste avant. Les bannissements survivent à un rétablissement du socle : lever ensuite celui des comptes qui doivent se reconnecter. Elle rouvre les failles de la section 3 : c'est le dernier recours.

### 2.2 Squelette
**But.** Créer d'un coup toutes les tables du suivi, vides et fermées. Les sprints 2 à 5 n'auront plus qu'à les ouvrir.

**Contenu.** Les 13 tables de la spécification (2.2 à 2.5, dans l'ordre des conventions), les journaux `private.journal_erreurs`, `journal_cron` et `resumes_envoyes`, `projects.client_id` avec `unique (id, client_id)`, et `private.rang_etape()`. RLS activée sans aucune policy, aucun droit pour `anon`, aucun trigger : personne ne lit ni n'écrit, admins compris.

**Effet.** Aucun : `client_id` reste vide, et le code écrit des listes de colonnes explicites.

**Annuler.** `annulation_squelette`. Elle refuse s'il y a une ligne dans ces tables ou une fiche rattachée à un client, comptées une fois ces tables, `projects`, `villes` et `users` verrouillées. Un réglage la force, après un export (les 16 tables, les rattachements des fiches, les derniers identifiants, les comptes cités) et un dernier contrôle : rejouée sans réglage juste avant, elle doit trouver exactement les nombres de lignes de l'export.

### 2.3 Droits des clients
**But.** Ouvrir clients, personnes, villes recherchées et partenaires selon l'option 2 décidée le 3 décembre.

**Contenu.**
- Fonctions de droits de la section 7 : `peut_voir_client` (tout membre actif), `peut_modifier_client` (le chargé, les intervenants d'une opération, les admins, ou tout membre actif tant que le client n'a pas de chargé actif), `est_intervenant_client`, `peut_voir_confidentiel`, `peut_modifier_operation`.
- 14 policies. Aucune suppression de client ni de partenaire, admins compris.
- Triggers de garde : `b_audit` (clients, partenaires), `b_clients_avant` (chargé actif, changement de chargé par la personne en place ou par un admin), `b_figer_reprise` (colonnes de la reprise Notion), `b_dates` (dates des personnes posées par la base).
- Droits de `service_role` sur cinq fonctions de `private`, pour les futurs traitements serveur.

**Effet.** Aucun : aucun écran ne lit ces tables. Comme le socle, elle verrouille un instant les tables d'auth et de storage.

**Annuler.** `annulation_droits_clients`. Aucune donnée perdue, mais plus personne ne lit ces tables par l'API.

### 2.4 Fonctions de l'écran « Nouveau client »
**But.** Créer un client complet en un appel, et signaler les doublons pendant la saisie.

**Contenu.**
- `creer_client(p_client, p_contacts, p_villes)` : client, personnes et villes recherchées en une transaction, chargé posé en dernier, avec les droits de l'appelant. Un chargé peut ainsi créer un client pour un collègue. Toute clé inconnue est refusée (`champ_non_autorise`).
- `clients_similaires(p_nom, p_emails, p_telephones)` : au plus 5 clients proches (adresse, téléphone, ou nom sans accents ni casse), par l'index trigramme.
- Un compte inactif reçoit `acces_refuse` (42501) avant toute autre vérification.

**Effet.** Aucun tant que l'écran n'existe pas.

**Annuler.** `annulation_rpc_clients`. Aucune donnée perdue.

## 3. Failles corrigées dans l'existant

Ces défauts sont en production aujourd'hui. La migration de base les reproduit fidèlement (94 empreintes identiques).

| Aujourd'hui | Cause | Après le socle |
|---|---|---|
| Tout compte connecté liste, dépose, remplace et supprime n'importe quel fichier du bucket `project-images`, photos des collègues comprises | policies « chargés upload et suppression » : `to public`, avec `auth.role() = 'authenticated'` | dépôt, remplacement et suppression dans le dossier d'une fiche qu'on possède (ou admin) ; dans le dossier d'une fiche supprimée, suppression par l'auteur du fichier, le dernier propriétaire de la fiche ou un admin ; liste et copie par l'équipe active |
| Tout compte connecté ajoute et modifie les villes, dont les textes vont dans les PDF des clients | `villes_insert`, `villes_update` : `auth.uid() is not null` | compte actif exigé ; suppression par un admin, comme avant |
| Le domaine n'est vérifié que dans la page `app/inscription/page.tsx` | aucun contrôle en base | `handle_new_user` refuse toute création hors du domaine ; tout nouveau compte est inactif |
| Policies « to public » | 5 policies (photos et bucket) | `to authenticated` ou `to anon` partout ; la migration s'annule si une autre policy existe |
| Un admin désactivé resterait admin | `private.is_admin()` ne lit que le rôle | `is_admin()` exige un compte actif |
| Un changement d'adresse de connexion sort du domaine sans contrôle, et `users.email` garde l'ancienne | rien sur la mise à jour de `auth.users` | `on_auth_user_email_change` refuse dès la demande et recopie la nouvelle adresse |

La revue a trouvé deux trous de plus, fermés aussi par le socle : changer l'identifiant d'une fiche, ou recréer une fiche sous l'identifiant d'un dossier de photos encore plein, donnait la main sur les fichiers d'un collègue.

**Pourquoi c'est urgent.** Les trois premières lignes se combinent. La clé anonyme est dans le code de la page : tant que les inscriptions étaient ouvertes, n'importe qui pouvait créer un compte par l'API avec sa propre adresse, le confirmer, puis effacer ou remplacer les 697 photos des fiches, déposer des fichiers dans un bucket public et réécrire les pages « La ville » des dossiers clients. Le relevé du 3 décembre ne montre aucun compte étranger (7 comptes, tous du domaine). Depuis que les inscriptions sont coupées (ci-dessous), un inconnu ne peut plus créer de compte par l'inscription. Mais les failles du tableau restent ouvertes jusqu'à l'application du socle : pour les comptes existants (photos des collègues, villes, changement d'adresse hors du domaine), et pour les sessions anonymes si « Allow anonymous sign-ins » est activé (à vérifier). Le socle reste donc urgent.

**Mesure immédiate, sans migration.** Les inscriptions sont coupées. Le 3 décembre, Alvin a désactivé « Allow new users to sign up » dans le dashboard, Authentication, réglages des inscriptions (« C'est fait, j'ai coupé les inscriptions »). Elles restent coupées jusqu'à l'application du socle et de l'écran d'attente. Les connexions anonymes sont à vérifier : « Allow anonymous sign-ins » doit être désactivé, car un compte anonyme a le rôle `authenticated`, donc les mêmes droits sur le bucket (le socle refuse ensuite tout compte sans adresse). Le relevé du 3 décembre ne montre aucun compte anonyme, ce qui ne dit rien de ce réglage. Ces réglages n'ont pas été essayés sur le banc.

**Le socle peut partir seul, avant le reste de la v2.** Il lui faut :
1. Lucas admin, aucun compte hors du domaine, aucune policy ajoutée depuis le 3 décembre (contrôles de la section 5) ;
2. la bascule de l'historique avant lui : son script exige exactement les 12 anciennes versions et refuserait après une migration de la v2 ;
3. si possible une répétition sur la branche de recette (offre Pro) : le banc couvre le socle, pas `apply_migration` lui-même ;
4. côté code, rien d'obligatoire pour les 7 comptes (la correction d'`uploadPhoto`, section 7, point 5, évite seulement un fichier invisible si un envoi de photo est interrompu pendant l'application). Avant de rouvrir les inscriptions : l'écran d'attente et la traduction dans `translateAuthError` (section 7) ;
5. en cas de problème, `annulation_socle` seule.

Squelette, droits et fonctions suivent quand l'écran « Nouveau client » est prêt. Recommandation : les inscriptions étant coupées depuis le 3 décembre, appliquer les quatre migrations ensemble à la fin du sprint, sans repousser cette échéance, puisque les failles restent ouvertes pour les comptes existants ; vérifier d'ici là les connexions anonymes. Si les inscriptions doivent rouvrir avant, ou si les connexions anonymes doivent rester activées, appliquer le socle seul dès la bascule faite.

## 4. Les tests

### Les lancer
Prérequis : Docker. Le conteneur `capsul-pg` et sa base modèle se créent au premier lancement.

```bash
test/rls/lancer.sh --db capsul_moi                # base vide, migrations, puis tous les tests
test/rls/lancer.sh --db capsul_moi --empreintes   # migration de base comparée aux empreintes de production
test/rls/essai_sur_existant.sh --db capsul_moi    # répétition sur des données comme en production
```

Résultats remesurés le 4 décembre, sur les fichiers de ce dossier : 444 tests, 0 échec (de 3 à 5 s selon la charge de la machine) ; migration de base identique à la production (94 empreintes) ; répétition : 81 vérifications, 0 échec (de 26 à 34 s).

| Fichier | Ce qu'il vérifie | Tests |
|---|---|---|
| `01_comptes.sql` | un compte inactif ne lit ni n'écrit rien, sauf sa ligne de `users` ; annuaire ; admin désactivé ; `users` en lecture seule ; domaine à l'inscription et au changement d'adresse (deux arobases, espace, sous-domaine, partie locale vide) ; compte qui ne se supprime plus ; codes des fonctions | 103 |
| `02_existant.sql` | fiches, photos et bucket `project-images` aux chemins exacts du code ; dossier d'une fiche supprimée ; capture d'un dossier refusée ; upsert du propriétaire ; villes et bucket `villes` ; lecture anonyme des 5 colonnes du PDF diagnostic | 92 |
| `03_clients.sql` | option 2 : lecture commune, modification par le chargé, les intervenants et les admins ; aucune suppression ; personnes et villes recherchées, déplacements refusés ; contraintes ; audit et reprise posés par la base ; changement de chargé | 88 |
| `04_partenaires.sql` | équipe active, aucune suppression, nom unique sans casse ni accents, contraintes | 23 |
| `05_rpc.sql` | `clients_similaires` (index trigramme, 5 au plus, motifs) et `creer_client` (couple à deux téléphones, client pour un collègue, clés refusées, tout ou rien, compte inactif) | 39 |
| `06_squelette.sql` | tables du suivi fermées à tous, admins compris, aucun droit pour `anon` | 59 |
| `07_hygiene.sql` | conventions : `search_path`, droits d'exécution, index des clés étrangères, pas d'ENUM, RLS, `anon`, aucun trigger dépendant d'une colonne d'auth ou de storage | 17 |
| `08_session_api.sql` | joué comme PostgREST (rôle de connexion `authenticator`) : réglage de reprise sans effet depuis l'API ; écritures de `service_role` | 13 |
| `lancer.sh` | les deux bornes de verrouillage en tête de chaque migration | 4 |

Les tests tournent sur le banc local, pas en production ni sur la branche : leurs données fictives (8 comptes, 4 fiches, 4 clients) se chargent en superutilisateur.

### Répétition sur des données comme en production
`essai_sur_existant.sh` part de la migration de base chargée de données comme celles de la production (7 comptes, fiches, photos, fichiers des deux buckets) et applique les migrations comme `apply_migration`. Scénarios : (1) Lucas admin, tout passe, 52 vérifications dont chaque propriétaire qui garde ses fiches et ses photos ; (2) Lucas pas encore admin ; (3) compte gmail ; (4) trois admins ; (5) adresse gmail dans `auth.users` seulement ; (6, 7) policy posée à la main sur `storage.objects` puis sur `projects` : le socle s'annule chaque fois en nommant la cause, base identique (100 empreintes, contenu compris, 101 avec la policy posée à la main) ; (8) verrou tenu plus de 5 s ; (9) attentes cumulées au-delà de 6 s : annulé, et la page qui attendait répond avant 8 s ; (10) interblocage : la page échoue une fois, le socle passe, la page rechargée lit ses fiches.

### Tests de mutation
On modifie une règle (une condition retirée, un droit en trop) et on vérifie qu'un test échoue. Sur 67 mutations de la campagne d'origine :
- 40 détectées par le banc de départ (un test en échec, ou pour m28b, m29, x25 et x38 le contrôle intégré à une migration) ;
- 14 survivantes, toutes tuées ensuite par des tests ajoutés : règle du domaine (m06), garde de la reprise depuis l'API (m17), contrôles d'activation (m27b, m27c) et des policies inconnues (m28, m28f), déplacement d'une personne ou d'une ville recherchée (x02, x03, x03b), colonnes d'audit (x04), règles de `creer_client` et des personnes (x06 à x09) ;
- 2 variantes de m28 (même contrôle retiré), non rejouées : le contrôle est désormais exercé par les scénarios 6 et 7 ;
- 11 équivalentes au sprint 1, sans effet tant qu'aucune policy ne s'en sert. Elles cessent de l'être au sprint 2 (écritures sur une fiche rattachée d'un collègue : m07b, m10b, m21, x17 ; `peut_modifier_operation` : x12), au sprint 3 (droits de `notifications` : m35, x10) et au sprint 5 (`peut_voir_confidentiel` : x11). Ces sprints doivent ajouter les tests correspondants. m37 le reste tant que toute lecture des fiches exige un compte actif ; x01 et x19 le restent par les chemins de l'API (PostgREST refuse un UPDATE sans WHERE).

Les correcteurs ont muté chacune de leurs corrections : 8 mutations au premier tour, 11 au deuxième, 1 au troisième, toutes tuées. Les contre-vérifications en ont ajouté 7 puis 1, tuées aussi, et ont recréé de leur côté les précédentes, plus 5 de la campagne d'origine : chaque fois un test en échec, jamais une migration en erreur.

### Ce que les revues et les contre-vérifications ont rejoué
- Les parcours de l'application avec les requêtes réelles de PostgREST et de Storage (code source de l'API Storage lu) : tableau de bord, création, envoi et suppression de photo, duplication avec copie des photos, suppression d'une fiche, PDF d'un admin sur la fiche d'un collègue, écran Villes, lecture anonyme du PDF diagnostic.
- 36 opérations du service Auth (inscription, confirmation, connexion, rafraîchissement, mot de passe, changement d'adresse, bannissement, suppression douce) sur une table `auth.users` au format de production.
- Les verrous, relevés à la milliseconde, et les interblocages dans les deux sens.
- 75 essais d'un compte inactif pour deviner si un dossier est occupé : 75 refus 42501. Détournements par upsert, course à la capture d'un dossier, inscription gmail pendant le socle : refusés.
- La bascule de l'historique (vérification, retour arrière, gardes, variante sans psql) et les quatre annulations, avec l'export, les comptes inactifs bannis et la levée de leurs bannissements au rétablissement, le réimport et ses issues, les écritures validées pendant une annulation, les garde-fous et les interblocages avec l'application (section 6.6).

Revue de départ : 24 constats, 20 corrigés et 4 reportés : questions 5 et 8 (8.2), écart E9, ordre de livraison du code (section 7). Les contre-vérifications qui ont suivi chaque tour de corrections ont trouvé 6 problèmes, puis 2, puis 1 (N1, en-tête du socle), tous corrigés (8.3).

**Non couvert par le banc** : `apply_migration` lui-même (à vérifier sur la branche, section 6.3), le dashboard, l'API d'administration d'Auth, la charge réelle, le traitement de « .. » dans un chemin de fichier par le service Storage. En production, supautils verrouille 24 tables d'auth, de storage et de realtime, contre 6 tables présentes sur le banc. Le scénario 9 suppose l'ordre de verrouillage de supautils 3.4.0 : s'il échoue par « lock timeout » après une mise à jour de l'image, relire cet ordre.

## 5. Ce qui a été vérifié en production, en lecture seule

Le 3 décembre 2026, sans aucune écriture :
- **Schéma** : 94 empreintes (`test/rls/empreintes.sql`) identiques à la migration de base, le matin puis dans la journée. Région `eu-central-1` (Francfort). Historique : 12 migrations, dont aucune ne crée `projects`, `users`, `project_images` ni `config`.
- **Rôle `postgres`** : il lit `auth.users`, a `rolbypassrls`, hérite d'`authenticated` et de `pg_read_all_data`. Il a le droit TRIGGER sur `auth.users` (propriétaire `supabase_auth_admin`) et tous les droits sur `storage.objects` (propriétaire `supabase_storage_admin`).
- **Plateforme** : seul trigger sur `auth.users`, `on_auth_user_created` ; `supautils.policy_grants` et `drop_trigger_grants` listent les mêmes 24 tables que sur le banc ; délais des rôles identiques au banc (`authenticated` 8 s, `anon` 3 s, `authenticator` 8 s) ; PostgreSQL 17.6 ; `pg_trgm` et `unaccent` absentes ; `pg_graphql` et `pg_cron` absentes.
- **Comptes** : 7, tous en `@capsul-france.com`, même adresse dans `auth.users` et `public.users`, aucun compte Auth sans ligne `users`, aucun non confirmé, aucun anonyme. 1 seul admin : le socle s'annulerait aujourd'hui, comme prévu.
- **Photos** : 697 fichiers dans `project-images`, tous avec un auteur et tous dans le dossier d'une fiche existante, l'auteur étant toujours le chargé de la fiche. 697 lignes `project_images`, exactement un fichier par ligne et une ligne par fichier. Aucun fichier ne deviendra impossible à supprimer pour son propriétaire.
- **Villes et fiches** : 9 villes, 23 fichiers dans le bucket `villes` (tous avec un auteur), 130 fiches.

### À relancer le jour même, juste avant (SQL Editor ou `execute_sql`)
```sql
-- 1. Droits de postgres. Attendu : t | t | t | t (sinon le socle s'annule, ou la création de fiche échoue).
select has_table_privilege('postgres', 'auth.users', 'TRIGGER'), has_table_privilege('postgres', 'auth.users', 'SELECT'),
       has_table_privilege('postgres', 'storage.objects', 'SELECT'), (select rolbypassrls from pg_roles where rolname = 'postgres');
-- 2. supautils. Attendu : auth.users et storage.objects dans les deux listes.
select name, setting from pg_settings where name in ('supautils.policy_grants', 'supautils.drop_trigger_grants');
-- 3. Triggers de auth.users. Attendu : on_auth_user_created seul.
select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal;
-- 4. Comptes. Attendu : 2 admins (après la promotion de Lucas), tous t, aucun compte Auth sans ligne users.
select u.id, u.role, u.email = a.email as meme_adresse, u.email ~* '^[^@\s]+@capsul-france\.com$' as domaine,
       a.confirmed_at is not null as confirme
  from public.users u left join auth.users a on a.id = u.id order by u.role, u.id;
select count(*) filter (where role = 'admin') as admins,
       (select count(*) from auth.users a where not exists (select 1 from public.users u where u.id = a.id)) as auth_seul
  from public.users;
-- 5. Policies. Attendu : les 16 de la migration de base, aucune autre.
select schemaname, tablename, policyname from pg_policies
 where (schemaname = 'public' and tablename in ('projects', 'project_images', 'villes', 'users'))
    or (schemaname = 'storage' and tablename = 'objects') order by 1, 2, 3;
-- 6. Extensions. Attendu : aucune ligne.
select extname, extnamespace::regnamespace from pg_extension where extname in ('pg_trgm', 'unaccent');
-- 7. Photos. Attendu : hors_fiche = 0.
select count(*) as fichiers, count(*) filter (where not exists (select 1 from public.projects p
         where p.id::text = (storage.foldername(o.name))[1])) as hors_fiche
  from storage.objects o where o.bucket_id = 'project-images';
-- 8. Délais des rôles. Attendu : anon 3s, authenticated 8s, authenticator 8s.
select rolname, rolconfig from pg_roles where rolname in ('anon', 'authenticated', 'authenticator');
-- 9. Juste avant chaque migration : transactions longues, puis verrous tenus par d'autres sessions.
-- Attendu : aucune ligne pour la première ; pour la seconde, aucune ligne qui reste d'un relevé à l'autre.
select pid, usename, state, xact_start, left(query, 80) from pg_stat_activity
 where xact_start < now() - interval '30 seconds' and pid <> pg_backend_pid();
select a.pid, a.usename, a.xact_start, n.nspname || '.' || c.relname as verrou, l.mode
  from pg_locks l join pg_class c on c.oid = l.relation join pg_namespace n on n.oid = c.relnamespace
  join pg_stat_activity a on a.pid = l.pid
 where n.nspname in ('public', 'auth', 'storage', 'realtime') and a.pid <> pg_backend_pid();
```
Puis les empreintes : `test/rls/empreintes.sql` en production, comparé à `test/rls/empreintes_production.tsv` (commande en 6.5). Ces requêtes ont été essayées sur le banc, sur une copie au niveau de la production.

## 6. Mise en production pas à pas

### 6.1 Prérequis
1. Réponses de la section 8. Code « avant la migration » en service (section 7). Banc au vert sur le commit à appliquer (section 4).
2. Offre Pro active, accord de traitement signé.
3. Lucas admin : dashboard, Table Editor, `public.users`, sa ligne, `role` = `admin`.
4. Décision prise sur le second compte d'Alvin.
5. Le jour même : accord écrit d'Alvin, sauvegarde quotidienne présente, `pg_dump` juste avant (spécification, section 13, Alvin n°9).

### 6.2 Bascule de l'historique
Suivre `docs/v2/sprint-1/historique-migrations.md`, section 4 : par psql depuis la racine du dépôt, jamais par `apply_migration`, juste avant de créer la branche. Elle exige des empreintes de production identiques et une migration de base au md5 `755f50fab5465e16bf0b824af7737d15`. Elle ne touche pas au schéma, et son retour arrière reste possible tant qu'aucune autre migration n'est enregistrée.

### 6.3 Branche de recette
1. Créer la branche persistante (même document, section 5). Vérifier que son historique ne contient que `20261203100000` et que ses empreintes sont celles de la production, extensions de la plateforme mises à part.
2. Régler son Auth (confirmation d'email, SMTP, modèles, URL du site et de redirection) et sa Vault. La peupler avec le script de peuplement (comptes en `.test@capsul-france.com`, villes, fiches), avec un seul admin.
3. Appliquer `v2_socle` : il doit s'annuler (« 1 compte(s) admin au lieu de 2 ») sans rien changer (mêmes empreintes avant et après : ni `users.actif`, ni `pg_trgm`, ni `unaccent`) et sans ligne dans `list_migrations`. C'est la preuve, sur la plateforme, qu'`apply_migration` joue le fichier en une seule transaction, ce que le banc ne peut pas montrer.
4. Passer un second compte admin, puis appliquer les quatre migrations dans l'ordre, avec les contrôles de 6.5 après chacune.
5. Recette S1 (spécification, section 11) : une adresse gmail refusée par l'API avec le message en français ; un compte inactif sur l'écran d'attente ; les comptes gardent leurs fiches, R4 passe ; un couple à deux téléphones créé en moins d'une minute, un deuxième contact principal et un mail invalide refusés ; Quentin crée un client pour Eloïse ; « Kevin De Testeville » propose « Kévin de Testeville », et « Paul et Mathilde » propose « Mathilde et Paul » ; une écriture refusée affiche « Échec » ; `/clients` répond 404 drapeau éteint.

**Recette des écrans, 5 décembre 2026.** Application construite sur la base de recette, `SUIVI_ACTIF` allumé, navigateur piloté par Playwright : 45 vérifications, toutes réussies.
- Quentin crée « Kevin De Testeville » pour Eloïse : la fiche s'ouvre sur « Client créé » et Quentin la voit en lecture seule. Eloïse la modifie et sa note s'enregistre seule ; un autre chargé la lit sans pouvoir la modifier ; l'admin la modifie.
- Doublons : « Kévin Detesteville » propose « Kevin De Testeville » (nom proche, puis même téléphone) ; « Paul et Mathilde Recette » propose « Mathilde et Paul Recette ».
- Un couple à deux téléphones est créé, numéros enregistrés au format E.164.
- Refus de la base, provoqués en modifiant la requête au passage : mail en double dans un client et deuxième contact principal (23505), mail et téléphone invalides (23514), origine « inconnue », chargé inexistant. Chaque fois, message en français, saisie conservée, aucun client à moitié créé. Partenaire en double refusé (23505) depuis l'écran lui-même.
- Écriture refusée : la fiche confiée à Florian pendant qu'Eloïse écrit une note affiche « Échec », et la note n'est pas écrite.
- Téléphone (375 px) : bouton « Créer le client » visible sans défiler, aucun défilement horizontal.
- `/clients` répond 404 « Page introuvable » sur une preview construite drapeau éteint.
- Corrigé pendant la recette : le choix du chargé proposait tous les comptes actifs, donc deux fois le même nom en production (le compte admin du back-office et le compte chargé d'Alvin) et le compte déco. Seuls les comptes actifs avec la fonction `charge` sont proposés (`peutEtreCharge()`) ; un compte sans cette fonction crée le client « Sans chargé » par défaut.
- Ajoutés ensuite le même jour (21 vérifications, toutes réussies) : l'écran d'attente d'un compte inactif, essayé sur un compte de test désactivé le temps de l'essai puis réactivé ; le pays du numéro, demandé par Alvin pour les clients à l'étranger. France par défaut, liste de tous les pays avec drapeau et indicatif : « 079 123 45 67 » en Suisse est enregistré +41791234567, affiché « +41 79 123 45 67 » et retrouvé par la recherche ; un numéro tapé avec son indicatif fait passer le pays sur le sien. Aucune migration : la base acceptait déjà tout numéro au format E.164.
- Pas couverts ici : l'adresse hors domaine refusée par l'API, R4.

**Previews de la branche `verdict-aligne-simulateur-66b5xd`** : trois variables Vercel limitées à cette branche (`NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` de la recette, `SUIVI_ACTIF=true`). La production et les autres previews gardent la base de production, drapeau éteint. Comptes de connexion sur la recette : `alvin.test` (admin), `alvin.charge.test`, `quentin.test` et `eloise.test` ; mots de passe transmis à Alvin hors du dépôt. Un compte créé par SQL doit avoir `instance_id` à `00000000-0000-0000-0000-000000000000`, des jetons à `''` (jamais NULL) et une identité `email`, sinon la connexion répond « Invalid login credentials ».

**Contrôles restants du sprint 1, 5 décembre 2026.**
- Adresse hors du domaine : l'API d'inscription de la recette, appelée directement avec une adresse `example.com` (domaine réservé, aucun mail ne peut partir), refuse le compte (`domaine_non_autorise`) avec son explication en français dans la réponse (« Seules les adresses @capsul-france.com peuvent créer un compte Capsul Studio. ») ; aucun compte créé. L'écran d'inscription afficherait « Une erreur est survenue (domaine_non_autorise) » : laissé tel quel, les inscriptions étant coupées (décision du 3 décembre, CLAUDE.md). À traduire dans `translateAuthError` si elles rouvrent.
- R1 : Créteil et l'immeuble de Troyes (404 342 €, 244 €/mois) inchangés.
- R2 : mêmes nombres de pages que `main` pour les 5 variantes de la fiche (6, 6, 6, 4, 6) et le diagnostic (9).
- R3, sur la recette dans le navigateur : description modifiée par le wizard et relue ; loyer du simulateur enregistré automatiquement et relu ; fiche (5 pages) et rapport (3 pages) téléchargés ; champ d'une ville enregistré et relu. Données remises en l'état.
- R4 : `/api/diagnostic-pdf` répond 401 sans clé et avec une mauvaise clé, 200 avec la clé (PDF de 9 pages) ; `chargerMarketData('Reims')` avec la clé anonyme de la recette reconnaît Reims.
- R5 : navigation visible et aucun défilement horizontal à 375, 768 et 1 280 px, sur Fiches, Clients et Villes.
- R6 : banc à 477 tests, 0 échec ; essai sur des données comme en production : 81 sur 81.

**Reprise, sprint 1 (spécification, section 10).** Migration `v2_reprise` (schéma `reprise` : `notion_brut`, `correspondances`, `anomalies`, jamais exposé par l'API), avec son annulation (refusée tant que le schéma contient des lignes, sauf version forcée), éprouvée au banc ; appliquée sur la recette le 5 décembre (version `20261205013841`), puis **en production le 5 décembre** avec le feu vert d'Alvin (version `20261205020329`, nom du fichier dans le dépôt ; texte identique au fichier sur les deux bases). Aucun effet sur l'application : 133 fiches, 8 comptes et 9 villes avant et après, avertissements de sécurité inchangés en dehors des trois tables du schéma (« RLS sans policy », niveau INFO, voulu). Scripts `scripts/reprise-notion/` (mode d'emploi dans son README) : lecture par l'API officielle, instantané local hors du dépôt, enregistrement dans `reprise.notion_brut`, inventaire des colonnes avec la destination de chacune d'après la section 10. Structure des 5 bases relevée le 5 décembre : 20 colonnes au suivi des projets, 14 dans Clients Recherche, 12 dans Clients Capsul, 12 dans la campagne partenaires, 5 dans les interactions. Points relevés : l'étiquette « Projet Immo » et le statut général « État » de la campagne partenaires, tranchés par Alvin le 9 décembre (« Projet Immo » = clé en main type Capsul, donc `locatif` ; « État » gardé, clé `statut`) ; Clients Capsul n'a pas de colonne « Fiche de renseignements », contrairement à ce que la section 10 suppose. **Lecture réelle et inventaire faits le 9 décembre 2026** : 419 pages des 5 bases, texte compris, sans écart de structure ; version publique dans `inventaire-notion.md`. Les 19 champs mail à plusieurs adresses sont répartis entre les personnes (décision d'Alvin du même jour, `scripts/reprise-notion/regles.ts`) ; la dernière adresse invalide a été corrigée dans Notion le même jour.

### 6.4 Production
Hors des heures de travail. Prévenir l'équipe la veille, puis juste avant, par exemple : « Ce soir vers 21 h, Studio est mis à jour pendant quelques minutes. Si une page, un enregistrement, une connexion ou un envoi de photo échoue, recommencez : ça passera. »

1. Contrôles de la section 5, puis `pg_dump` (schéma et données).
2. `apply_migration`, `name` = `v2_socle`, `query` = le fichier à l'identique.
   - Refus avec un message (« activation annulée... », « durcissement annulé... ») : rien n'a changé. Corriger la cause, relancer.
   - « canceling statement due to lock timeout » (55P03), « deadlock detected » (40P01) ou « terminating connection due to transaction timeout » : rien n'a changé. Relancer tel quel, au besoin après le contrôle 9.
3. Juste après le socle, les fonctions des comptes (SQL ci-dessous).
4. `v2_squelette`, `v2_droits_clients`, `v2_rpc_clients`, de la même façon, avec les contrôles de 6.5 après chacune.
5. Relever les versions données par la production et renommer les fichiers (`git mv`, `historique-migrations.md`, section 6) : chaque migration et son script d'annulation, sous la même version. Les quatre dans un seul commit, après les quatre applications : le socle renommé seul passerait après le squelette dans l'ordre des noms, et le banc échouerait. Si le socle part seul (question 3), renommer en même temps les trois autres, et leurs annulations, avec une version provisoire postérieure à la sienne. Rien d'autre à changer : les scripts d'annulation citent les migrations par leur nom, et les commandes du README des annulations comme `test/rls/essai_sur_existant.sh` trouvent leurs fichiers par ce nom, en vérifiant qu'un seul convient (point N5, section 8.3). Relancer le banc : 438 tests et 81 vérifications attendus (rejoué le 4 décembre sur une copie renommée).
6. Livrer le code « après la migration » (section 7), rouvrir les inscriptions (coupées depuis le 3 décembre), laisser Enzo s'inscrire, puis l'activer.

```sql
-- Identifiants des comptes (lecture seule).
select id, full_name, role, actif, fonctions from public.users order by full_name;
-- Fonctions, juste après le socle. Attendu : 1, 1 et 4 lignes.
update public.users set fonctions = '{gestion}'          where id = '<uuid du compte admin Alvin>';
update public.users set fonctions = '{direction,charge}' where id = '<uuid du compte Lucas>';
update public.users set fonctions = '{charge}' where id in ('<uuid Quentin>', '<uuid Eloïse>', '<uuid Florian>', '<uuid Jules>');
-- Second compte d'Alvin, s'il ne sert pas. Avant une éventuelle annulation du socle, le bannir comme tout compte
-- inactif ; le supprimer seulement sur décision explicite d'Alvin, s'il n'a ni fiche ni fiche supprimée et ne figure
-- pas dans comptes_cites.csv (section 6 du README des annulations).
update public.users set actif = false where id = '<uuid du second compte Alvin>';
-- Enzo, après son inscription et la mise en ligne de l'écran d'attente. Attendu : 1 ligne.
-- 0 ligne : adresse non confirmée, hors du domaine, ou différente de celle de users.
update public.users u set actif = true, fonctions = '{deco}'
  from auth.users a
 where u.id = '<uuid du compte Enzo>' and a.id = u.id and a.email = u.email
   and private.adresse_autorisee(a.email) and a.confirmed_at is not null;
```

### 6.5 Contrôles après chaque étape
- `list_migrations` montre la nouvelle ligne, et `select version, name, md5(statements[1]) from supabase_migrations.schema_migrations order by version desc limit 5;` donne le même md5 que `md5sum` sur le fichier.
- Nombre de lignes de `test/rls/empreintes.sql` : 123 après le socle, 425 après le squelette, 452 après les droits, 454 après les fonctions (sur la branche, une extension de la plateforme peut en ajouter une). Après les quatre, comparaison ligne à ligne avec le banc :
  ```bash
  test/rls/lancer.sh --db capsul_ref --migrations-seules
  docker exec -i capsul-pg psql -X -q -U postgres -h localhost -d capsul_ref -At -F $'\t' \
    < test/rls/empreintes.sql | grep -v '^SET$' | sort > /tmp/empreintes-banc.tsv
  psql "<chaîne de connexion de production>" -X -q -At -F $'\t' -f test/rls/empreintes.sql \
    | grep -v '^SET$' | sort > /tmp/empreintes-prod.tsv
  diff /tmp/empreintes-banc.tsv /tmp/empreintes-prod.tsv && echo identiques
  ```
  Avant toute migration, la sortie de production comparée à `test/rls/empreintes_production.tsv` (`diff <(sort test/rls/empreintes_production.tsv) /tmp/empreintes-prod.tsv`) doit être identique : 94 lignes.
- `get_advisors` (sécurité et performance) : aucun `function_search_path_mutable` ni `unindexed_foreign_keys`.
- PDF diagnostic (R4) : `/api/diagnostic-pdf` répond 200 avec la clé et 401 sans. La lecture anonyme des villes répond toujours :
  ```bash
  curl -s "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/villes?select=nom,prix_m2_min,prix_m2_max,rendement_moyen_pct&slug=eq.reims" \
    -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY"      # attendu : une ligne, Reims
  ```
- Une connexion par rôle. Alvin et Lucas (admins) lisent toutes les fiches et téléchargent le PDF d'une fiche d'un collègue. Un chargé lit ses fiches, envoie puis supprime une photo, duplique une fiche avec ses photos et modifie une ville. Une fois l'écran livré, un compte de test inscrit voit l'écran d'attente.

### 6.6 Si quelque chose échoue
- Migration refusée : rien n'a changé, puisqu'elle tient en une transaction. Son message dit pourquoi.
- Problème après application : d'abord une migration corrective, sous un nouveau nom. Sinon, les annulations dans l'ordre inverse, par `apply_migration` sous leur nom, en suivant `supabase/retour_arriere/README.md`. Chaque commande de ce README trouve le script par le nom de sa migration (`*_v2_rpc_clients.sql`, par exemple) et vérifie qu'un seul fichier convient ; le texte appliqué se copie ensuite dans `supabase/migrations/` sous la version donnée par la production. En résumé :
  - redéployer d'abord un code qui ne lit plus ce qu'on retire (sans `users.actif` avant `annulation_socle`, sinon toute lecture de `users` échoue) ;
  - avant d'annuler, chercher les fonctions d'autres schémas qui citent un objet du sprint 1 (requête de la section 8 du README, dont la liste de mots couvre tout ce que suppriment les quatre annulations ; sur le banc, elle ne rend que les deux aides de test `tests.uid` et `tests.id`) : les garde-fous des scripts ne les voient pas. Ils laissent aussi passer une vue (non matérialisée) qui reprend la ligne entière de `projects` ou de `users` (pour `annulation_socle`, hors de `public` et `private`, où toute vue inconnue est refusée) : elle ne stocke rien, et rend ensuite ses lignes sans la colonne supprimée. Une colonne qui stocke cette ligne, elle, est refusée et nommée, quel que soit le chemin (type de ligne d'une table, d'une vue, d'une vue matérialisée ou d'une table étrangère, tableau, domaine, type composite, plage ou multiplage : N8) ;
  - avant `annulation_squelette`, si les tables du suivi ont des lignes ou si une fiche est rattachée à un client : arrêter ce qui écrit dans ces tables, puis exporter (README, section 2, étape 5), en une seule transaction, un fichier CSV par table, les rattachements des fiches (`rattachements.csv`), le dernier identifiant de chaque colonne identity (`identifiants.csv`), les comptes cités, mentions des commentaires comprises (`comptes_cites.csv`), et les nombres de lignes (`lignes_exportees.txt`). Juste avant la version forcée, rejouer la version sans réglage : son refus doit donner exactement les nombres de `lignes_exportees.txt`, sinon refaire l'export (README, section 4) ;
  - avant `annulation_socle`, une fois les trois autres faites, bannir tous les comptes inactifs, admins compris (README, section 6), par l'API d'administration d'Auth, et attendre l'expiration de leurs jetons (une heure par défaut), sinon l'annulation leur rendrait les droits d'avant la v2 ; retirer aussi son rôle à un admin désactivé, qui redeviendrait admin. Aucun compte ne se supprime (spécification, « Principes », point 12 : « On ne supprime pas : on désactive »), sauf sur décision explicite d'Alvin pour un compte sans fiche, sans fiche supprimée et absent de `comptes_cites.csv` si un export a été fait. Ensuite seulement, juste avant le contrôle, relever comptes, fonctions et `private.fiches_supprimees`, qu'elle efface sans refus (README, section 2, étape 4). La version sans réglage doit alors nommer exactement les comptes bannis de la liste gardée, et les comptes inactifs des relevés doivent être les mêmes. Sinon un compte a changé d'état : désactivé, le bannir, attendre l'expiration de ses jetons et l'ajouter à la liste ; réactivé par un admin, le retirer de la liste et lever son bannissement ; puis refaire les relevés et ce contrôle (README, section 4). Enchaîner relevés, contrôle et version forcée, en demandant à l'équipe de ne supprimer aucune fiche et aux admins de ne toucher à aucun compte pendant ces minutes : un tel changement serait perdu sans refus (README, section 4). Si Alvin a fait supprimer tous les comptes inactifs, la version sans réglage passe, et c'est elle qu'on copie ;
  - les deux garde-fous de données comptent, ou recomptent, une fois les tables verrouillées : une écriture validée pendant une annulation jouée sans réglage (ligne du suivi, rattachement d'une fiche, désactivation d'un compte) est vue et la fait refuser, au lieu d'être perdue. La version forcée, elle, efface ce qu'elle trouve, d'où le contrôle qui la précède ;
  - une requête en cours peut se retrouver en interblocage avec une annulation : une connexion pendant celles des droits et du socle, un envoi de photo pendant celle du socle (c'est alors le dépôt du fichier qui échoue, sans laisser de fichier, ou l'annulation), une suppression de ville par un admin pendant celles du squelette et du socle, un traitement qui lit les tables de l'application dans l'ordre inverse des verrous pendant celle du squelette. L'une des deux échoue une fois, sans rien changer : la requête, à refaire, ou l'annulation, à relancer à l'identique. Laquelle dépend du moment : PostgreSQL annule la première des deux qui constate l'interblocage, une seconde après le début de sa propre attente (N6) ;
  - après `annulation_socle`, garder les inscriptions coupées (les couper de nouveau si elles ont été rouvertes) tant que le socle n'est pas rétabli.
- Rétablir (README, section 9) : la migration corrigée, sous un nouveau nom, dans l'ordre socle, squelette, droits, RPC. Juste après le socle, reposer comptes inactifs, fonctions et `private.fiches_supprimees` d'après les relevés. Les bannissements, eux, restent : une fois les comptes redésactivés, jamais avant, lever par l'API d'administration d'Auth (`ban_duration: 'none'`) celui des comptes qui doivent se reconnecter, un inscrit en attente tout de suite, un compte qu'un admin réactive au moment de l'activer ; garder banni un compte qui a quitté l'équipe, et tout compte déjà banni avant les bannissements de la section 6 du README. Sans cela, le compte reste banni une fois activé, et Auth refuse sa connexion sans que rien ne l'explique. Juste après le squelette, réimporter l'export, en une transaction et en deux temps : chargement dans des tables temporaires, puis contrôle. Une ligne qui cite un compte, une fiche ou une ville disparus arrête tout, sans rien importer, et le message nomme chaque cas avec la clé de ses lignes, mentions des commentaires comprises. Le README donne une issue par cas, à coller dans le script avant de le relancer : fiche ou ville absente (seul le lien vers elle est perdu), compte absent (ses lignes et ses mentions passent au compte choisi par Alvin, ses notifications et ses résumés du matin sont retirés), commentaire à retirer avec ce qui le cite. Chaque fiche garde la date de modification qu'elle a au moment du réimport ; un avis nomme les fiches rattachées modifiées depuis l'export.
- Plus tard, si les connexions échouent après une mise à jour du service Auth : regarder d'abord les triggers de `auth.users` (`on_auth_user_created`, `on_auth_user_email_change`). Si Auth a renommé ou supprimé `email` ou `email_change`, supprimer `on_auth_user_email_change` (étape 2 de l'annulation du socle), puis l'adapter.
- Éprouvé sur le banc, rejoué le 4 décembre sur les fichiers de ce dossier : les quatre annulations ramènent exactement les 94 empreintes de production (bloc de la section 10 du README), refusent une seconde exécution, un ordre faux (en nommant les annulations à faire d'abord) ou un objet inconnu (14 refus, schéma inchangé après chacun), et les migrations se rejouent ensuite (446 tests, 0 échec). Au sprint 1, tables du suivi vides et comptes tous actifs, elles passent sans réglage. Le cycle complet du README, blocs de code joués tels quels sur des données comme en production avec un usage de la v2 (export, versions forcées et contrôles qui les précèdent, comptes inactifs, rétablissement, réimport), rend tout identique à l'avant-annulation, sauf le bannissement des deux comptes inactifs, le second compte d'Alvin et Florian, aucun compte n'étant supprimé ; activés ensuite comme le dit l'en-tête du socle, leur bannissement levé en les activant, ils sont actifs et non bannis (29 vérifications, 0 échec). Avec un compte cité supprimé, une fiche rattachée supprimée et une ville retirée après l'export, le contrôle nomme les 11 cas sans rien importer, puis les issues mènent à un import complet (44 vérifications, 0 échec). Les variantes passent aussi, sans échec : fiche rattachée modifiée après l'export, rattachée de nouveau avec la date de cette modification et nommée par l'avis (28 vérifications) ; commentaire du compte supprimé retiré au lieu d'être réattribué (43) ; second compte d'Alvin, inactif, sans fiche et absent de `comptes_cites.csv`, supprimé sur décision d'Alvin, les seules différences ensuite étant ce compte supprimé et Florian banni (26) ; compte désactivé après la liste des bannis, que le contrôle de la section 4 du README fait voir, banni et ajouté à la liste, inactif après le rétablissement (27) ; compte réactivé après son bannissement, retiré de la liste et débanni, actif et non banni après le rétablissement (27) ; inscrite en attente, bannie puis débannie au rétablissement, identique à l'avant-annulation et activable (28). Ces nombres sont ceux du script des corrections du tour 5, rejoué pour ce dossier, et ceux du README des annulations (essais (h) et (i)) ; la dernière contre-vérification, avec une copie de ce script, a obtenu les mêmes. Vérifications indépendantes : la première a trouvé 5 problèmes, corrigés ; la seconde 4 (N2 à N5), corrigés depuis avec N1. Chaque tour de corrections a ensuite été contre-vérifié : 8 constats distincts après le premier, puis 4 après le deuxième, tous corrigés, puis 3 après le troisième (N6 à N8), corrigés au quatrième avec N9, relevé par la vérification du dossier. Les deux contre-vérifications du quatrième tour ont trouvé 4 constats mineurs, dont deux sur le même manque (la levée des bannissements au rétablissement), corrigés au cinquième ; celle du cinquième en a trouvé 1, mineur (8.3, N10), corrigé le 4 décembre dans le texte du README. Le troisième tour de corrections a été interrompu avant sa relecture finale et son rapport ; ce rapport a été reconstitué d'après son journal, et la contre-vérification qui a suivi a rejoué toutes ses preuves (cycles, garde-fous, interblocages, banc, répétition, empreintes). Non couvert par le banc pour les annulations : `apply_migration` lui-même (affichage des avis, forme du message de refus à coller dans `refus.txt`, sur une seule ligne et avec ses accents), l'API d'administration d'Auth (bannissement, levée d'un bannissement, suppression : le bannissement est simulé sur le banc par la colonne `auth.users.banned_until`, absente de l'image locale et ajoutée pour les essais, sans l'attente de l'expiration des jetons), les services Auth et Storage eux-mêmes (le délai réel qui décide quelle transaction échoue en interblocage), la charge réelle.

## 7. Code de l'application à prévoir au sprint 1

Ordre de livraison : Lucas admin, puis les migrations (le socle au moins, s'il part seul), puis seulement le code qui lit `users.actif`, puis `lib/supabase/clients.ts` (après la migration des fonctions), enfin l'inscription et l'activation d'Enzo. Livré avant le socle, un code qui lit `users.actif` casse la lecture de `users` pour toute l'équipe (42703), sauf s'il tolère l'absence de la colonne.

**Avant la migration** (indépendant du schéma, utile dès maintenant)
1. `lib/supabase/authErrors.ts` : `translateAuthError` traduit « Database error saving new user » par « Inscription réservée aux adresses @capsul-france.com. ».
2. `app/inscription/page.tsx` : la même règle que la base, après passage en minuscules et retrait des espaces autour (une arobase, aucun espace, domaine exact). Aujourd'hui, `endsWith('@capsul-france.com')` refuse une adresse en majuscules que la base accepte, et laisse passer une adresse à deux arobases que la base refuse.
3. `lib/supabase/projects.ts` : `ecritureVerifiee()` sur les `update*` et sur `deleteProject` (spécification 2.8). Une écriture refusée par la RLS (0 ligne, sans erreur) doit afficher « Échec », jamais « Enregistré ».
4. Vérifier la longueur rendue par `remove()`, car un refus de la RLS rend une liste vide sans erreur : `deletePhoto` (`lib/supabase/storage.ts`), `deleteProject` (`lib/supabase/projects.ts`), `envoyerImageVille`, `retirerImageVille`, `supprimerVille` (`lib/supabase/villes.ts`).
5. `uploadPhoto` (`lib/supabase/storage.ts`) : correction à prévoir, pas encore écrite. Aujourd'hui, la fonction dépose le fichier dans le bucket `project-images`, sous `<id de la fiche>/<type>-<n>-<horodatage>.<extension>` (`upsert: false`), puis ajoute la ligne `project_images` ; si cet ajout échoue, elle lève l'erreur (`if (dbError) throw dbError`) sans retirer le fichier. À écrire : retirer le fichier déposé (`remove([storagePath])` sur le même bucket) avant de lever l'erreur, comme le font déjà `copierPhotosProjet`, dans le même fichier, et `envoyerImageVille` (`lib/supabase/villes.ts`). Pourquoi : quand l'ajout de la ligne est annulé par un interblocage pendant les migrations (section 2.1), ou refusé (compte désactivé ou fiche supprimée entre les deux requêtes, par exemple), le fichier reste dans le dossier de la fiche sans ligne `project_images`, invisible dans l'application, jusqu'à la suppression de la fiche (`deleteProject` liste le dossier et le vide). Le nouvel essai passe, sous un autre nom de fichier. L'en-tête du socle renvoie à ce point (« section 7, correction à livrer avant cette migration ») : garder ce numéro de section, ou adapter l'en-tête avant toute application (point N1).
6. `supprimerVille` : message de l'erreur 23503, « Des fiches, des opérations ou des clients utilisent cette ville. » (exact dès le squelette).
7. Script R4 (spécification, section 7) : `chargerMarketData('Reims')` avec la clé anonyme, en échec si `villeConnue` est faux.

**Avec la migration**
8. Script de peuplement de la recette : comptes en `.test@capsul-france.com`, villes, échantillon de fiches. Il active les comptes créés après le socle, sinon ils restent inactifs.

**Après la migration**
9. Écran « Compte en attente d'activation » : `useUtilisateur` (`components/layout/navigation.ts`) lit `actif`, et `components/layout/AppLayout.tsx` affiche l'écran d'attente, sauf sur les pages d'authentification (`/api/diagnostic-pdf` ne passe pas par ce composant). Un compte n'est inactif que si `actif` vaut false. Une erreur de lecture de `users` est un statut inconnu, sans écran d'attente. En ligne avant toute nouvelle inscription.
10. `estAdministrateur` (`lib/supabase/charge.ts`, appelé par `app/villes/[id]/page.tsx`) et le libellé « Admin » (`LIBELLES_ROLE`, `navigation.ts`) : admin seulement si le compte est actif, comme `private.is_admin()`.
11. `lib/supabase/clients.ts` : appels de `creer_client` (clés autorisées, en-tête de la migration des RPC) et de `clients_similaires`, traduction des erreurs (`acces_refuse`, `compte_inactif`, `reattribution_reservee`, `champ_non_autorise`, `client_invalide`, `personnes_invalides`, `nom_obligatoire`, `ecriture_refusee`, 23505 pour un deuxième contact principal, 23514 pour une adresse ou un téléphone invalide). Avec `lib/utils/telephone.ts` (format E.164 exigé par la base), `lib/data/suivi.ts` (étapes, comparées à `private.rang_etape()` par un test) et les écrans Clients, Client et Nouveau client derrière `SUIVI_ACTIF`.
12. Inscription d'Enzo, puis son activation (SQL de 6.4).

Le reste du code du sprint 1 (`lib/data/typesBien.ts`, `lib/hooks/enregistrementAuto.ts`, nouvelle navigation et nouveaux libellés derrière `SUIVI_ACTIF`) suit la spécification, section 11, sans lien avec l'ordre des migrations.

Pour plus tard : si l'application propose un jour de changer d'adresse, traduire l'erreur du service Auth quand l'adresse est hors du domaine. Aucun code n'utilise `service_role` aujourd'hui.

## 8. Écarts avec la spécification et décisions à valider

### 8.1 Écarts assumés
- **E1.** Activation de tous les comptes existants, sans liste d'adresses dans le fichier (aucune donnée personnelle dans le dépôt) ni le contrôle des 7 comptes actifs de la spécification. Le contrôle annule tout si un compte est hors du domaine, dans `public.users` ou dans `auth.users`, ou s'il n'y a pas exactement 2 admins, avec un message distinct pour « moins » et « plus ». Les fonctions restent vides et se posent après (6.4). Enzo s'inscrit après le socle (décision du 3 décembre ; la section 13 le prévoyait avant).
- **E2.** Règle du domaine `private.adresse_autorisee` : une arobase, aucun espace, domaine exact (sous-domaines refusés), une seule définition pour l'inscription, le changement d'adresse et l'activation. La règle de la spécification (`split_part(..., '@', 2)`) accepte `x@capsul-france.com@gmail.com` (vérifié).
- **E3.** `alter default privileges in schema private revoke execute ... from public` est sans effet dans PostgreSQL (vérifié). Il est remplacé par des révocations explicites et des contrôles en fin de fichier.
- **E4.** Exécutables par `authenticated`, en plus de la liste de la spécification : `en_reprise()` (appelée par des triggers avec les droits de l'appelant), `fiche_existe()` et `dernier_proprietaire()` (lues par la policy de suppression des photos).
- **E5.** Suppression dans le dossier d'une fiche supprimée : par l'auteur du fichier, par le dernier propriétaire de la fiche (nouvelle table `private.fiches_supprimees`, trigger `c_fiche_supprimee`) ou par un admin. Ainsi `deleteProject` vide tout le dossier sans changement de code. Conséquence : un compte qui a supprimé une fiche ne se supprime plus (clé RESTRICT), il se bannit.
- **E6.** Nouveau trigger `b_projects_avant` : identifiant d'une fiche figé depuis l'API (`identifiant_fige`), et aucune fiche créée sous l'identifiant d'un dossier de photos encore occupé (`dossier_occupe`). Exceptions : le propriétaire ou un admin qui enregistre sa fiche par un upsert, et un compte inactif, qui reçoit toujours le refus 42501 de la RLS.
- **E7.** `project_images` : une policy par commande, avec la propriété de la fiche vérifiée explicitement pour l'écriture.
- **E8.** Le socle supprime les 16 policies relevées le 3 décembre et s'annule si une autre existe, au lieu d'un relevé manuel le jour même.
- **E9.** L'annuaire (`users_select`) est posé par le socle, pas par la migration des droits : le socle supprime l'ancienne policy et doit en poser une, sinon personne ne lirait plus sa propre ligne entre les deux migrations.
- **E10.** Nouveau trigger `on_auth_user_email_change` sur `auth.users`, sans liste de colonnes : une liste créerait une dépendance qui bloquerait les migrations du service Auth.
- **E11.** Index complets sur toutes les clés étrangères (`created_by` et `updated_by` compris), index composites pour les clés composites, contraintes CHECK nommées. `private.resumes_envoyes.user_id` en RESTRICT : la spécification écrit cascade, contre sa propre convention.
- **E12.** Triggers de garde dès le sprint 1 (le calendrier 2.9 les plaçait au sprint 2) : `b_audit`, `b_clients_avant`, `b_figer_reprise`. Et `b_dates` sur les personnes, que la spécification ne prévoit pas (nommé autrement que `b_horodatage` de 2.6, qui pose aussi un auteur) : la date de création est posée par la base, puis figée. Cela tranche la question déjà ouverte sur `contacts.created_at`.
- **E13.** Contrat de `creer_client` : clés inconnues refusées, seules les clés présentes insérées, adresses en minuscules et sans espaces, texte vide en null, villes en double ignorées, erreurs nommées, `acces_refuse` en premier pour un compte inactif. `b_clients_avant` ne vérifie rien pour un compte connecté inactif (la RLS le refuse ensuite) : il n'apprend pas quels comptes sont actifs.
- **E14.** `clients_similaires` : compte inactif refusé (42501), meilleur motif par client, nom d'au moins 2 caractères, 5 résultats au plus, opérateur `%` pour passer par l'index trigramme.
- **E15.** Bornes `lock_timeout` (5 s) et `transaction_timeout` (6 s) en tête de chaque migration et de chaque annulation : supautils 3.4.0 verrouille les tables d'auth et de storage à chaque policy créée ou supprimée.
- **E16.** `service_role` reçoit l'usage de `private` et l'exécution de cinq fonctions (`en_reprise`, `est_membre_actif`, `compte_actif`, `is_admin`, `normaliser`). Sans eux, les traitements serveur prévus ne pourraient écrire ni client, ni partenaire, ni personne.
- **E17.** Les tests RLS tournent sur le banc local (même image), pas sur la branche de recette comme l'écrit la section 7. Sur la branche : empreintes et recette à la main.

### 8.2 Questions pour Alvin
**Réponses d'Alvin, 4 décembre 2026.** 1 oui. 2 fait : inscriptions coupées, connexions anonymes désactivées, l'équipe est au complet. 3 les quatre migrations ensemble. 4 les deux comptes d'Alvin restent actifs : son compte de chargé reste chargé, son compte back-office reste admin (avec Lucas, les 2 admins qu'exige le socle). 5 refusée par la base : appliqué dans `b_clients_avant` (erreur `origine_obligatoire`, tests 03 ajoutés, 444 tests). 6 oui, aucun compte ne se supprime. 7 à 14, 16 et 17 : les défauts. 15 : pas de passage en production pour l'instant ; d'abord la répétition sur la branche de recette (offre Pro), puis une soirée choisie avec Alvin, l'équipe prévenue. N10 : corrigé selon l'option (a).

Chaque question donne ce qui était appliqué avant ces réponses.
1. Écarts E1 à E17 acceptés, et la spécification mise à jour en conséquence (2.1 à 2.7, 2.9, section 7) ? Défaut : oui.
2. Couper les inscriptions dès aujourd'hui et vérifier les connexions anonymes (section 3) ? Recommandé : oui. Fait en partie : Alvin a coupé les inscriptions dans le dashboard le 3 décembre (« C'est fait, j'ai coupé les inscriptions »). L'état de « Allow anonymous sign-ins » n'est pas encore confirmé : à vérifier.
3. Les quatre migrations ensemble en fin de sprint, ou le socle seul dès la bascule ? Défaut : ensemble si les inscriptions sont coupées (elles le sont depuis le 3 décembre), sinon le socle d'abord.
4. Second compte d'Alvin : activé par le socle, ou désactivé juste après ? Défaut : activé.
5. Origine « inconnue » à la création d'un client hors reprise. Appliqué avant le 4 décembre : acceptée ; depuis : refusée. Recommandé : refusée par la base (`b_clients_avant`, erreur `origine_obligatoire`), avant l'écran « Nouveau client » : dans la migration des droits si elle n'est pas encore appliquée, sinon par une migration corrective (tests 01, 03, 05 et 08 à adapter).
6. Garder la clé RESTRICT de `private.fiches_supprimees` (désactiver puis bannir un compte, ne jamais le supprimer, sauf décision explicite d'Alvin pour un compte sans fiche, sans fiche supprimée et absent de la liste des comptes cités par l'export des tables du suivi : README des annulations, section 6) ? Défaut : oui. L'autre choix, cascade ou pas de clé, serait un écart à la convention.
7. Droits de `service_role` (E16), plutôt que des triggers en SECURITY DEFINER ? Défaut : les droits.
8. La lecture des clients et des personnes évalue `peut_voir_client` ligne par ligne (environ 50 µs par ligne d'après la revue : 15 ms pour 300 lignes, 150 ms pour 3 000). Garder le schéma unique de la section 7 ? Défaut : oui, remesurer au sprint 3.
9. `stade` et `a_completer` restent modifiables par l'API pour qui peut modifier le client (`creer_client` les refuse) ? Défaut : oui ; un trigger pourra les figer au sprint 2.
10. `anon` garde, hérités de la production, tous les droits de table sur `projects`, `project_images` et `config`, que la RLS ferme ? De même, `authenticated` reçoit par défaut TRUNCATE, REFERENCES et TRIGGER sur les tables du suivi, hors de la RLS mais hors de portée de l'API. Défaut : inchangé, à resserrer par une migration à part.
11. `public.update_updated_at()` reste exécutable par `public` et `anon` (fonction de trigger, appel direct refusé) ? Défaut : inchangé.
12. `clients_similaires` en SECURITY DEFINER ? Défaut : oui ; elle ne rend que ce que l'option 2 laisse déjà lire.
13. Avant l'allumage de `SUIVI_ACTIF`, un membre actif atteint déjà clients, personnes, partenaires et `creer_client` par l'API ? Défaut : accepté (l'équipe seulement).
14. Un compte inscrit mais non confirmé serait activé par le socle (aucun aujourd'hui) ? Défaut : accepté, avec le contrôle 4 de la section 5 le jour même.
15. Passage en production : second `apply_migration` puis renommage du fichier, fusion de la branche, ou CLI (`historique-migrations.md`, section 6) ? Défaut : second `apply_migration`.
16. Demander à Supabase la mise à jour de supautils (la version 3.4.4 ne verrouille plus auth et storage à chaque policy) ? Défaut : non, les bornes suffisent.
17. Sprint 2 : découper `projects_owner` par commande avant d'ajouter `projects_lire_rattachees`, et tester les écritures sur une fiche rattachée d'un collègue (mutations équivalentes, section 4) ? Défaut : oui.

Réponses par défaut de la spécification appliquées telles quelles (section 13, Alvin n°2 à 5 et 9) : activation depuis le dashboard avec une procédure écrite (6.4), domaine contrôlé par exception dans `handle_new_user`, branche persistante, chaque migration copiée dans le dépôt, `pg_dump` avant chaque migration sensible.

### 8.3 Points des contre-vérifications : N1 à N10 résolus
État au 4 décembre. N1 à N10 sont résolus. Seule autre modification du SQL des migrations, hors de ces points : la réponse d'Alvin à la question 5 de 8.2 (origine « inconnue » refusée dans `b_clients_avant`, migration des droits). Dans les migrations, les corrections ne touchent que des commentaires : l'en-tête du socle, et les prérequis du squelette et de la migration des droits, qui citent désormais les migrations précédentes par leur nom, sans version (N5). Les md5 de ces trois fichiers changent, sans conséquence avant application ; celui de la migration des fonctions et celui de la migration de base ne changent pas. Les corrections de N6 à N9, puis des quatre constats des contre-vérifications qui ont suivi, touchent de nouveau l'en-tête du socle, en commentaires seulement (étape 0 de l'annulation, et levée d'un bannissement à l'activation d'un compte) : son md5 change encore, sans conséquence avant application. Le reste est dans les scripts d'annulation, leur README, `test/rls/essai_sur_existant.sh` (qui trouve le socle par son nom) et `historique-migrations.md` (section 6). Chaque preuve ci-dessous a été rejouée le 4 décembre sur les fichiers de ce dossier, trois fois pour les essais qui dépendent du moment. La dernière contre-vérification a trouvé un point mineur, N10, corrigé depuis.

- **N1. En-tête du socle, envoi de photo (mineur) : résolu.** L'en-tête décrit maintenant le fichier qui reste, invisible, dans le dossier de la fiche quand l'ajout de la ligne `project_images` est annulé (jusqu'à la suppression de la fiche avec `uploadPhoto` tel qu'il est le 3 décembre ; seulement si son retrait échoue aussi, une fois `uploadPhoto` corrigé, section 7, point 5), sans toucher au début de la phrase que vérifie le scénario 10. Preuve : 3 essais sur 3, le fichier est déposé, l'ajout de la ligne échoue (« deadlock detected »), le socle passe et le fichier reste sans ligne ; la répétition passe, constat de l'en-tête compris (81 vérifications, 0 échec). Reste à livrer la correction d'`uploadPhoto`.
- **N2. Annulation, réimport (important) : résolu.** L'export garde la liste des comptes cités (`comptes_cites.csv`, mentions des commentaires comprises), qu'on bannit au lieu de les supprimer (section 6 du README), et le réimport contrôle tout dans des tables temporaires avant d'importer : il s'arrête sans rien importer en nommant chaque ligne en cause, et le README donne une issue par cas (fiche, ville, compte, commentaire). Preuve, blocs du README joués tels quels : avec un compte cité supprimé, une fiche rattachée supprimée et une ville retirée après l'export, « réimport arrêté, rien n'est importé » nomme les 11 cas, puis les trois issues collées mènent à un import complet (23 vérifications, 0 échec) ; sans incident, tout est identique à l'avant-annulation (21 vérifications, 0 échec). Ces deux nombres sont ceux du script de la contre-vérification d'alors ; rejouées pour ce dossier avec le script du tour 5, qui vérifie davantage de points, les mêmes preuves donnent 44 et 29 vérifications, 0 échec, les comptes inactifs restant bannis après le rétablissement (section 6.6).
- **N3. Annulation, course (mineur) : résolu.** Les deux scripts comptent leurs données une fois les tables verrouillées, `annulation_socle` en recomptant les comptes inactifs juste après avoir verrouillé `users`. Preuve, 3 essais par cas : une notification validée pendant `annulation_squelette` jouée sans réglage la fait refuser (« public.notifications : 1 ») et reste en place ; une désactivation validée pendant `annulation_socle` la fait refuser en nommant le compte. Le nouvel ordre des verrous d'`annulation_squelette` ouvre d'autres interblocages avec un traitement, documentés (section 6.6), sans aucun traitement de ce genre au sprint 1. Deux descriptions restaient inexactes (N6, N7, résolus depuis).
- **N4. Annulation, index (mineur) : résolu.** Les deux scripts refusent aussi, en les nommant, ce que PostgreSQL emporterait sans rien dire avec une colonne supprimée (index sur la colonne, une expression ou une condition, statistique étendue, contrainte, séquence liée), et ce qui reprend la ligne de `projects` ou de `users` (table héritière, colonne de ce type, directement ou par un tableau, un domaine, un type composite, plage ou multiplage). Preuve, version forcée : un index sur `users.actif`, `users.fonctions` ou `projects.client_id`, une statistique étendue sur `users.actif` ou `projects.client_id`, et une colonne de type `projects`, sont refusés en étant nommés et restent en place. Un angle mort restait (N8, résolu depuis).
- **N5. Annulation, renommage (mineur) : résolu.** Les scripts citent les migrations par leur nom, et les commandes du README comme `test/rls/essai_sur_existant.sh` trouvent leurs fichiers par ce nom : au renommage, seuls les noms de fichiers changent (6.4, étape 5). Preuve, sur une copie où migrations et annulations ont pris des versions fictives : banc 438 tests, 0 échec (bornes vérifiées sur les fichiers renommés), répétition 81 vérifications, 0 échec, bloc de la section 10 du README : 94 empreintes identiques à la production.
- **N6. Interblocage d'un traitement pendant `annulation_squelette`, description (suite de N3, mineur) : résolu.** Corrigé selon l'option (a) : l'en-tête du script et le README des annulations (sections 3 et 10) rangent maintenant ces traitements avec la suppression de ville, parmi les interblocages où l'une ou l'autre transaction échoue selon le moment, PostgreSQL annulant la première qui constate l'interblocage, une seconde après le début de sa propre attente ; la consigne, refaire celle qui a échoué, ne change pas. Preuve, avec une sonde qui relève dans `pg_locks` le début de l'attente de chaque transaction, trois séries de 3 essais par cas et par délai : un traitement qui lit `users` puis `notifications`, `villes` puis `operations` ou `projects` puis `clients`, 1,2 s plus tard, demande sa seconde table de 0,66 à 0,70 s après que l'annulation a commencé d'attendre, et c'est l'annulation qui échoue (27 fois sur 27) ; 2,5 s plus tard, de 1,95 à 2,02 s après, et c'est le traitement qui échoue, l'annulation passant (27 fois sur 27).
- **N7. Version sans réglage d'`annulation_socle` qui passe, description (suite de N3, mineur) : résolu.** La section 4 du README des annulations dit maintenant que l'annulation est alors faite « sans perte de ce que la version forcée aurait effacé en plus », et que les fonctions des comptes et les lignes de `private.fiches_supprimees` sont effacées comme toujours, sans refus, d'où les relevés de la section 2 ; « En bref », la section 6 et l'en-tête du script disent de même. Preuve : le seul compte inactif supprimé sur décision d'Alvin, la version sans réglage passe avec l'avis « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees », la version forcée refuse ensuite (« le socle n'est pas en place (migration v2_socle jamais appliquée, ou déjà annulée) ») et les empreintes sont celles de la production (94).
- **N8. Colonne du type de ligne d'une vue (suite de N4, mineur) : résolu.** Corrigé selon l'option (a) : `annulation_squelette` et `annulation_socle` suivent maintenant le type de ligne des vues, des tables, des vues matérialisées et des tables étrangères, en plus des types créés par `create type`. Une colonne qui stocke ainsi la ligne de `projects` ou de `users` (directement, en tableau, par un domaine, un type composite, plage ou multiplage) est refusée et nommée ; une vue seule passe toujours, sans rien stocker (README, « Ce qu'ils ne voient pas », qui n'écrit plus « rien n'est donc perdu ») ; les quatre scripts nomment une règle avec sa table, et l'avis des extensions gardées nomme une vue par son nom (constat de la contre-vérification suivante). Preuve, version forcée, comparée aux scripts de HEAD (commit cfa2a9c) : la colonne `extensions.t_vue.x` du type de la vue `select p from public.projects p` est refusée (« des tables reprennent les colonnes de projects (colonne extensions.t_vue.x (type v_fiches)) »), valeur intacte, quand HEAD passait et rendait `client_id` illisible (« column "client_id" not found in data type projects ») ; de même en tableau, par un domaine, et pour `users` avec `annulation_socle` ; la règle est nommée « rule r_client on table projects » (HEAD : « table projects »), la vue qui se sert d'`unaccent` « view v_sans_accent » (HEAD : « rule _RETURN on view v_sans_accent »).
- **N9. Suppression de comptes dans la procédure d'annulation (relevé par la vérification du dossier, mineur) : résolu.** La procédure faisait supprimer, avant `annulation_socle`, un compte inactif sans fiche, sans fiche supprimée et absent de `comptes_cites.csv`, alors que la spécification (« Principes », point 12 : « On ne supprime pas : on désactive (comptes, partenaires, modèles de tâches) ») et la question 6 de la section 8.2 l'excluent. Règle retenue, conforme à la réponse par défaut de cette question : par défaut, tous les comptes inactifs sont bannis et aucun n'est supprimé, puis la version forcée passe juste après le contrôle de la section 4 du README ; un compte ne se supprime que sur décision explicite d'Alvin, s'il n'a ni fiche, ni fiche supprimée, et ne figure pas dans `comptes_cites.csv` (README des annulations, « En bref » et sections 2, 4, 6 et 9 ; en-tête et messages de refus d'`annulation_socle` ; étape 0 de l'annulation dans l'en-tête du socle). Les contre-vérifications suivantes y ont ajouté deux compléments, faits depuis : la section 9 dit de lever, une fois les comptes redésactivés, le bannissement de ceux qui doivent se reconnecter (inscrit en attente, compte réactivé), et la section 4 dit comment la liste des bannis et les relevés suivent un compte désactivé ou réactivé après cette liste. Preuve, cycle complet du README, blocs de code tels quels : les deux comptes inactifs sont bannis, aucun n'est supprimé, le contrôle de la section 4 nomme exactement ces deux comptes, et après le rétablissement il ne reste que leur bannissement (29 vérifications, 0 échec) ; quand Alvin décide de supprimer son second compte, les seules différences sont ce compte et le bannissement de Florian (26, 0 échec) ; un compte désactivé ou réactivé après la liste, et une inscrite en attente, retrouvent leur état (27, 27 et 28, 0 échec).
- **N10. Moment des relevés pris avant `annulation_socle` (suite de N9, mineur) : résolu le 4 décembre, option (a).** Les relevés se prenaient avant les bannissements et l'heure d'attente : un compte désactivé ou réactivé, une fiche supprimée ou des fonctions changées entre-temps auraient été perdus au rétablissement (constat rejoué : Jules « actif=true banni=true », Florian « actif=false banni=false », fiche absente de `private.fiches_supprimees`). Le README des annulations (section 2, étapes 4 et 6 ; section 4) les fait maintenant prendre après les bannissements et l'attente, juste avant le contrôle, qui vérifie aussi que leurs comptes inactifs sont ceux de la liste des bannis, et dit le risque qui reste entre le contrôle et la version forcée, avec sa parade. Seuls des textes changent ; relevés pris à ce moment, les trois scénarios se rétablissaient sans perte (24, 24 et 25 vérifications, 0 échec).
