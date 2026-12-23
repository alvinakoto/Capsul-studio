# Sprint 4 de la v2 : les tâches

Pour Alvin. Écrit le 23 décembre 2026, sur la spécification (`docs/v2/phase-1.md`, sections 2.4, 2.6, 2.7, 3, 6, 7, 9 et 11) et les trois lots de la reprise de l'interface. **Plan validé par Alvin le 23 décembre 2026, avec les quatre réponses proposées** (section 2). Rien en base sur la recette ni en production sans son accord.

La première moitié du sprint est faite : « Aujourd'hui » en version légère, la recherche et les derniers dossiers (`docs/v2/interface/lot-3-aujourdhui.md`). Reste le cœur : les tâches, leurs rappels et le mail du matin.

## 1. Ce qui est déjà validé

- Les 46 tâches types, leurs responsables et leurs délais (Lucas), les « 5 points essentiels au compromis » (Alvin).
- Le mail du matin à 7 h 30, du lundi au vendredi ; les mails rapides de 7 h à 20 h ; aucune préférence par personne en Phase 1.
- Le responsable travaux est le référent, sauf intervenant « travaux » ; la gestion, c'est Alvin.
- Les droits de l'option 2 : tout le monde lit ; une tâche se modifie par son responsable, son auteur, les intervenants du client et les admins.

## 2. Les quatre choix (réponses proposées, validées)

| | Réponse proposée | Pourquoi | L'autre possibilité |
|---|---|---|---|
| **Dossiers déjà ouverts** | Rien ne se crée tout seul. Chaque référent ouvre ses dossiers à la suite et coche ce qui est déjà fait ; Studio suit le reste. Une échéance déjà passée devient « dans 7 jours » | 33 opérations ouvertes sur la recette : tout créer ferait environ 235 tâches, presque toutes en retard dès le premier jour | Tout créer le même jour |
| **Dossier « en retard »** | Une de ses dates est dépassée, rien d'autre. Une tâche en retard se voit chez son responsable | Avec 8 tâches par étape, la plupart des dossiers finiraient en rouge, et le filtre « En retard » ne dirait plus rien | Une tâche en retard met aussi le dossier en retard (écrit ainsi au départ) |
| **Pastille du menu** | Mentions non lues, mes tâches en retard ou du jour, mes dossiers en retard | Ce qui attend maintenant ; elle peut revenir à zéro en fin de journée | Mentions et dossiers seulement, comme aujourd'hui |
| **Place sur la fiche** | Les tâches de l'étape au-dessus du fil ; premier onglet sur téléphone | On ouvre un dossier pour avancer. Seule l'étape en cours est dépliée : le fil reste dessous, visible | Le fil d'abord |

Calcul des 235 : 3 dossiers en Sous offre (2 tâches chacun), 6 en Offre validée (11), 9 en Compromis (8), 2 en Acte (4), 8 en Travaux (6), 5 en Décoration (7), pour des opérations locatives financées.

## 3. Ce que l'équipe verra

- **Fiche d'une opération** : « À faire », avec les tâches ouvertes de l'étape, les plus pressées d'abord. Une case à cocher (44 px au doigt), annulable cinq secondes. Les faites et les étapes passées sont repliées, avec ce qui y reste. « + Tâche » pour une tâche libre.
- **Une tâche** : un appui sur son nom ouvre son aide, la personne, la date (Aujourd'hui, Demain, Lundi, une date), « Sans objet » et « Marquer comme faite ». Une tâche issue de la liste ne se supprime pas ; une tâche libre, si, par son auteur.
- **Quatre tâches proposent un partenaire** une fois cochées (courtier, assurance, gestion locative, expert-comptable). Facultatif.
- **« Aujourd'hui »** : « À faire » (en retard, aujourd'hui, cette semaine, le reste replié), puis un seul bloc « Échéances » (dépassées, dans les 15 jours), puis les dates à compléter.
- **Vue de l'équipe** : une ligne par personne, avec ses tâches en retard, du jour et de la semaine, et « À attribuer ».
- **Fil** : « En faire une tâche » sur un commentaire, pour la personne mentionnée. Le fil note « Tâche créée depuis un commentaire ».
- **Fiche d'un client** : ses tâches propres (documents à récupérer, première sélection), et sur chaque opération le nombre qui reste.
- **Notifications** : une seule par personne et par changement d'étape (« 4 tâches vous attendent »), une quand quelqu'un vous confie une tâche.

Clients déjà créés : aucune tâche ajoutée après coup.

## 4. La base

Deux migrations, chacune avec son annulation et ses tests. Les tables `modeles_taches` et `taches` existent déjà, vides et fermées.

### `v2_taches`
- **Les 46 modèles**, avec des identifiants fixes : les mêmes sur la recette et en production, ce qui rend la copie de bascule simple.
- **Création** : `private.generer_taches()` à la création d'une opération et à chaque avancée, étapes sautées comprises ; rien en reculant, rien pendant la reprise, jamais de doublon (index uniques). Filtres par nature, achat comptant et client interne.
- **Échéances** calculées d'après la date de l'étape ou une date de référence, puis recalculées quand cette date bouge, sauf si quelqu'un l'a changée.
- **Dossiers déjà ouverts** : `public.modeles_etape(p_op)` montre la liste avant de la créer (même sélection que la création), `public.preparer_taches_etape(p_op, p_faites)` l'enregistre. Possible une fois par étape, tant que l'étape en cours n'a aucune tâche : un import de Notion peut avoir fait avancer le dossier.
- **Droits** : policies de `taches` (section 7 de la spécification), lecture des modèles par l'équipe, modification par les admins.
- **Triggers** : gardes de `taches`, notification d'attribution, événement `tache_creee`, étapes 5 à 7 de `c_operations_apres` (création, « sans objet » à l'abandon, recalcul), tâches de l'étape `client` dans `c_clients_apres`.
- **Temps réel** sur `taches`.

### `v2_rappels`
- `private.generer_rappels()` : tâches du jour (une notification par jour), condition de prêt à 21, 7 et 2 jours, acte à 14, début des travaux à 2, livraison à 7. Des seuils franchis, pas des dates exactes : un passage manqué se rattrape.
- Mail du matin : `private.resumes_envoyes`, fonctions réservées à la clé de service, route `/api/cron/resume`.
- Tâches planifiées `capsul-rappels` et `capsul-resume`, surveillées par `capsul-controle` comme les autres.

### Bascule
- `copier-vers-production.ts` refuse aujourd'hui une recette qui contient des tâches. Il apprendra à les copier, après le fil : ce que l'équipe prépare sur la recette partira avec les dossiers.
- L'import de Notion garde déjà un dossier qui a des tâches (`importer.ts`), et n'en crée aucune.

## 5. Les écrans, côté code

- Règles sans écran : `lib/data/taches.ts` (groupes, textes des dates, pastille), testées. Lectures et écritures : `lib/supabase/taches.ts`.
- Composants : `components/taches/` (ligne, panneau, saisie, préparation d'un dossier, listes de l'opération, du jour et de l'équipe). Mêmes fenêtres et feuilles que la modification rapide.
- `listeOperations.ts` et `prochaineEcheance()` : l'échéance d'une opération ne regarde plus les tâches (choix n°2).
- « Nouvelle tâche » dans le menu « Nouveau » : le dossier se choisit par la recherche du lot 3.

## 6. Écarts à la spécification

1. Le bouton « Générer les tâches de l'étape en cours » devient la feuille « Cochez ce qui est déjà fait » (`preparer_taches_etape` au lieu de `generer_taches_etape`), et se propose pour chaque étape sans tâche, pas une seule fois par opération.
2. « En retard » d'une opération : ses dates seulement (choix n°2).
3. Le menu et l'appui long d'une tâche deviennent un panneau, ouvert par un appui sur son nom : un geste caché de moins.
4. Notifications non lues : elles restent derrière le lien d'« Aujourd'hui », la page ne montre que les mentions.

## 7. Dans l'ordre

1. **La base** : `v2_taches`, écrite et éprouvée sur le banc (tests, annulation, essai sur des données comme en production). Accord d'Alvin, puis recette.
2. **Les écrans**, vérifiés sur la copie locale (droits réels, ordinateur et téléphone, accessibilité, drapeau éteint identique).
3. **Les rappels** : `v2_rappels`, même chemin ; mail simulé sur la recette.
4. **La recette d'Alvin**, ci-dessous.

Rien en production avant sa décision.

## 8. Recette (spécification, section 11)

1. Passer une opération locative financée en Compromis crée 8 tâches, 6 en achat comptant, bien attribuées, avec une notification par personne.
2. Compromis vers Travaux crée aussi les tâches de l'Acte ; reculer ne crée rien ; revenir ensuite n'ajoute rien.
3. Saisir l'accord de prêt fixe la date de « Collecter les 2 devis signés » ; la déplacer la décale, sauf si elle a été changée à la main.
4. Un achat-revente n'a aucune tâche d'ameublement et reçoit « Mettre le bien en vente ».
5. Une limite de prêt saisie à 5 jours prévient tout de suite, puis à 2 jours, et plus jamais après l'accord.
6. Une tâche échue ne prévient qu'une fois par jour.
7. Le mail du matin arrive vers 7 h 30 une seule fois, même si le premier passage a échoué, et pas à quelqu'un qui n'a rien.
8. « En faire une tâche » sur un commentaire écrit « Tâche créée » dans le fil.
