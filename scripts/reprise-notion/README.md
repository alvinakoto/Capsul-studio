# Reprise Notion : scripts

Scripts de la reprise des données Notion dans Capsul Studio (spécification `docs/v2/phase-1.md`, section 10). Au sprint 1 : **lecture par l'API officielle** et **inventaire des colonnes**. Au sprint 2 : **rapprochement** et **import des clients** (reprise à blanc n°1). Au sprint 3 : **import des opérations** (reprise à blanc n°2). Les fichiers et la bascule viendront aux sprints suivants, dans ce même dossier.

Ils se lancent en local, depuis la racine du dépôt, avec `npx tsx`. Ils ne modifient jamais Notion.

## Fichiers

| Fichier | Rôle |
|---|---|
| `bases.ts` | Les 5 bases lues (identifiants Notion, effectif repère) et la destination de chaque colonne dans Studio, ou le motif de son écart. |
| `notion.ts` | Client de l'API Notion (version `2025-09-03`) : 3 requêtes par seconde au plus, nouvel essai sur 429 et sur erreur serveur, pagination. |
| `pages.ts` | Une page Notion devient une ligne de `reprise.notion_brut` : propriétés relues en entier si Notion les tronque, fichiers listés à part, texte des blocs et des sous-pages, empreinte sha256. |
| `lire.ts` | Lit les bases, écrit un instantané local, puis l'enregistre dans `reprise.notion_brut` si `DATABASE_URL` est posée. |
| `base-postgres.ts` | Enregistrement en une transaction, rejouable ; pages disparues et colonnes changées en anomalies. |
| `inventaire.ts` | Inventaire des colonnes de chaque base, en Markdown et en CSV. |
| `regles.ts` | Règles partagées par l'inventaire, le rapprochement et l'import : personnes d'un nom, adresses d'un champ mail et leur répartition entre les personnes, clé de nom, niveaux de rapprochement (même nom, probable, à valider), société détectée. Importer, ne jamais recopier. |
| `rapprochement.ts` | Rapprochement des clients (section 10) : regroupe en dossiers les pages qui désignent un même client, applique les décisions et les choix par défaut, contrôle chaque page. Sans accès à la base. |
| `rapprocher.ts` | Lance le rapprochement sur une lecture et écrit le rapport, le résultat pour l'import et les décisions à remplir. |
| `membres.ts` | Lit `membres.json` : chaque personne Notion reliée au compte Studio de la base visée, ou marquée ancien collaborateur. |
| `import-clients.ts` | Des dossiers du rapprochement aux lignes de `clients`, `contacts` et `client_villes` (section 10), sans base. |
| `import-operations.ts` | Des pages d'opérations aux lignes de `operations` et `operation_membres`, et aux événements « Repris de Notion » (opérations, interactions client), sans base. |
| `importer.ts` | Écrit ces lignes en une transaction, en mode reprise : simulation par défaut, contrôles chiffrés, rejouable, conflits jamais écrasés. Rapport dans le dossier de la lecture. |
| `retirer-import.ts` | Retire l'import des clients d'une base de recette (jamais de la production), pour recommencer une reprise à blanc. |
| `donnees/` | Instantanés des lectures. **Ignoré par git** : noms, mails et téléphones de clients. |

## Une fois : l'intégration Notion

1. Dans Notion : **Paramètres**, **Connexions**, **Développer ou gérer des intégrations**, **Nouvelle intégration**. Type **Interne**, espace de travail Capsul, nom « Capsul Studio, reprise ».
2. Capacités : **Lire le contenu** seulement (ni insérer, ni modifier, ni commenter) ; informations des utilisateurs **sans les adresses mail** (les noms suffisent pour relier les personnes aux comptes).
3. Copier le **jeton secret** de l'intégration.
4. Donner accès aux 5 bases : sur la page de chaque base, menu `...`, **Connexions**, ajouter « Capsul Studio, reprise ». Bases : « Suivi Projets Client - Capsul », « Clients Recherche Capsul », « Clients Capsul », « Interactions client », « Liste Clients - Assurance de prêt / Fiscalité ».

## Variables : `.env.local` à la racine (jamais versionné)

```bash
NOTION_TOKEN=<jeton secret de l'intégration>
# Facultative : pour enregistrer la lecture dans reprise.notion_brut. Supavisor en mode session (port 5432),
# celui de la branche de recette tant que la reprise se répète (dashboard Supabase, branche, « Connect »).
DATABASE_URL=postgresql://postgres.<ref>:<mot de passe>@aws-0-<région>.pooler.supabase.com:5432/postgres?sslmode=require
```

La migration `v2_reprise` (schéma `reprise`) doit être appliquée sur la base visée. Le schéma n'est jamais ouvert à l'API : seule une connexion Postgres y écrit.

## Lire, puis inventorier

```bash
npx tsx scripts/reprise-notion/lire.ts                 # toutes les bases, texte des pages compris (quelques minutes)
npx tsx scripts/reprise-notion/lire.ts --sans-contenu  # propriétés seulement
npx tsx scripts/reprise-notion/lire.ts --base interactions --sans-base   # une base, sans enregistrement
npx tsx scripts/reprise-notion/inventaire.ts           # inventaire de la dernière lecture
npx tsx scripts/reprise-notion/inventaire.ts --public docs/v2/sprint-1/inventaire-notion.md
```

Dans un conteneur cloud de Claude Code, préfixer par `NODE_USE_ENV_PROXY=1` (le `fetch` de Node ignore sinon le proxy).

Chaque lecture crée `donnees/lectures/<horodatage>/` :
- `pages.jsonl` : une ligne par page, telle qu'enregistrée dans `reprise.notion_brut` ;
- `schemas.json` : la structure de chaque base au moment de la lecture ;
- `lecture.json` : bilan (pages par base et repère de la spécification, appels, durée, écarts de structure, enregistrement) ;
- `inventaire.md` et `inventaire.csv`, après `inventaire.ts`.

`--public` écrit en plus une version de l'inventaire sans aucune donnée de personne (ni valeur de client, ni nom de personne Notion), qui peut être versionnée.

## Rapprocher les clients (reprise à blanc n°1)

```bash
npx tsx scripts/reprise-notion/rapprocher.ts                                  # dernière lecture, choix par défaut
npx tsx scripts/reprise-notion/rapprocher.ts --decisions ~/chemin/decisions.csv
npx tsx scripts/reprise-notion/rapprocher.ts --public docs/v2/sprint-2/rapprochement.md
```

Aucune écriture en base. Écrit dans le dossier de la lecture :
- `rapprochement.md` : bilan, contrôle, cas douteux, doublons, clients « à compléter », pages écartées et clients à créer ;
- `rapprochement.json` : les dossiers, que suivra l'import ;
- `decisions-a-remplir.csv` : une ligne par cas douteux et par doublon, décision vide.

`--public` écrit en plus un résumé chiffré, sans aucun nom, qui peut être versionné. Le code de sortie vaut 1 si un contrôle bloque : une page ni rattachée ni écartée (par exemple une opération dont la colonne Client est vide), ou un mail invalide.

**Les règles** (spécification, section 10) :
- chaque page de Clients Recherche ouvre un dossier ;
- une fiche de Clients Capsul le rejoint sur un mail ou une clé de nom identique, sinon ouvre le sien, gardé seulement si une opération y mène ;
- une opération rejoint le dossier de même clé de nom, sinon un client « à compléter » est créé depuis son texte (un par nom), même quand un rapprochement probable ou à valider existe ;
- une ligne de la campagne partenaires rejoint un dossier gardé sur un mail ou une clé identique ;
- les interactions client viennent au passage n°2.

**decisions.csv** (rempli par Lucas et Alvin ; il contient des noms de clients, il se range dans SharePoint, jamais dans le dépôt). On part de `decisions-a-remplir.csv` et l'on remplit la colonne `decision` :

| decision | Effet |
|---|---|
| `fusionner_avec` | la page rejoint le client de la page `cible` (cas douteux, doublon). Sur une opération, elle vaut pour toutes les opérations du même nom. |
| `distincts` | refuse une fusion automatique entre la page et la page `cible` (même nom mais autre personne). |
| `garder` | garde une fiche de l'ancienne base qui n'a aucune opération. |
| `ignorer` | écarte la page, avec ce motif dans le rapport. |
| `valeur` | réservée aux montants des opérations (passage n°2). |

Une ligne sans décision garde le défaut. Une décision mal écrite arrête la lecture du fichier.

## Importer les clients et les opérations (reprises à blanc n°1 et n°2)

Depuis le poste qui joint la base (une session cloud ne joint aucune base Postgres) : la lecture doit être enregistrée dans `reprise.notion_brut` (`lire.ts` avec `DATABASE_URL`), puis

```bash
npx tsx scripts/reprise-notion/importer.ts <dossier de la lecture> --cible recette              # simulation
npx tsx scripts/reprise-notion/importer.ts <dossier de la lecture> --cible recette --appliquer  # pour de vrai
npx tsx scripts/reprise-notion/importer.ts ... --clients-seuls                                 # sans les opérations (n°1)
npx tsx scripts/reprise-notion/retirer-import.ts --cible recette [--appliquer]                  # recommencer
```

Il prend `decisions.csv` dans le dossier de la lecture (ou `--decisions`) et `donnees/membres.json` (ou `--membres`). `--cible` doit correspondre à `DATABASE_URL` ; la production est refusée tant que la bascule n'est pas préparée.

**Ce qu'il écrit** : un client par dossier du rapprochement, ses personnes et ses villes recherchées ; chaque opération, ses intervenants, et un événement « Repris de Notion » par opération (daté de sa création dans Notion) et par interaction client (daté de l'interaction, avec son texte). Pour chaque page Notion, sa correspondance (`reprise.correspondances` : la page vers son client, la page principale vers chaque personne par rang, l'opération et son événement). Ni fichier (répétition générale), ni partenaire (Notion n'en relie aucun aux opérations : les cinq partenaires se créent dans l'application), ni autre événement, tâche, notification ou mail : le mode reprise les coupe, et un contrôle le vérifie.

**Les règles** (spécification, section 10), en plus de celles du rapprochement :
- la page principale fait foi (Clients Recherche, sinon l'ancienne base, sinon le texte de l'opération pour un client « à compléter ») ; les autres pages du dossier complètent les champs vides, une valeur différente passe dans les notes ;
- personnes découpées dans le nom ; dans chacune, les mots en majuscules sont le nom de famille, sinon le premier mot est le prénom. Un mot seul reste un prénom sans nom de famille (à vérifier) : rien n'est inventé. La première personne est la principale, avec le téléphone (format international, sinon dans les notes) ;
- statut : celui de Clients Recherche (Sous offre et Sous projet donnent Libre) ; pour l'ancienne base et les clients « à compléter », Terminé si toutes leurs opérations le sont, sinon Libre ;
- chargé : premier chargé actif de « Attribution » (celle de l'ancienne base si elle est vide). Pour un client « à compléter » : le premier chargé actif de son opération la plus récente, la direction en dernier (`--charge-a-completer aucun` pour n'en mettre aucun). Sinon, aucun chargé : liste « à attribuer » ;
- villes : catalogue de la base visée (nom, slug ou variantes de `villesDiagnostic.ts`), « Peu importe » donne ville indifférente, le reste va hors catalogue ; origine « inconnue », date d'entrée en date de signature, date de création de la page Notion.

**Les règles des opérations** (section 10, choix d'Alvin du 14 décembre 2026) :
- étape et statut par la table Étape × État ; Standby, et Archivé avec l'étape Terminé (la base refuse une étape terminée pour une opération abandonnée), prennent l'étape de la dernière date remplie ;
- référent : premier chargé actif de « Personne assignées », la direction en dernier ; une opération en cours sans chargé actif reçoit la direction, à réattribuer. Le référent est ajouté en « chargé » par la base ; la déco devient intervenante « déco », les autres comptes « suivi », les anciens collaborateurs restent du texte (`intervenants_historiques`) ;
- chargé historique : premier nom de la colonne qui n'est pas la déco, anciens collaborateurs compris (« Ancien collaborateur » sans nom) ;
- dates : offre validée, compromis, limite du prêt ; acte passé en date réelle, à venir en date prévue ; aucune date de clôture ;
- montants : prix affiché, prix obtenu = prix moins la remise (« Montant négocié »), vide sans remise renseignée ou si la remise atteint la moitié du prix (une décision `valeur` le donne) ; budgets et honoraires tels quels (vide et 0 distincts) ;
- type de bien, nature (Projet Marchand, sinon locatif ; Projet supp.), ville du catalogue, Albi en texte, « Autre » cherchée dans l'adresse ;
- la fiche d'analyse liée est reportée à la répétition générale.

**Contrôles des opérations** : opérations et pages reliées, tableau Étape × statut conforme aux effectifs attendus, sommes des montants par année égales à l'euro près (colonnes Studio et valeurs brutes de `import_notion`), aucune opération en cours sans référent actif, chaque opération sur le client de son dossier, aucun intervenant hors de la colonne Notion, un événement repris par opération et par interaction.

**membres.json** (dans `donnees/`, ignoré par git, et dans SharePoint : il porte des adresses de l'équipe). Chaque personne Notion vue dans les colonnes de personnes : son compte par base, `"aucun"` pour une base où elle n'en a pas, ou `"ancien": true`. Une personne absente du fichier, un compte non renseigné pour la base visée ou introuvable arrêtent l'import (voir l'en-tête de `membres.ts`).

**Rejouable** : un second passage sur les mêmes données annonce 0 changement. Une page modifiée dans Notion met son client ou son opération à jour (intervenants compris). Un client, une personne ou une opération modifiés dans Studio depuis l'import précédent ne sont jamais écrasés (anomalie `conflit`, à vérifier). Un changement de dossier après un import (fusion ou page écartée décidée depuis) arrête l'import : retirer l'import, puis le relancer. Le retrait est refusé, sans rien changer, tant qu'un commentaire ou un événement écrit dans Studio vise un client ou une opération repris.

**Page mise à la corbeille dans Notion après un import** (reprise n°3, 21 décembre 2026) : elle arrête la relance (`page_importee_hors_dossier`). Si le retrait complet est refusé parce qu'une action faite dans Studio vise une opération reprise, retirer seulement les opérations de ces pages, en mode reprise : leur événement repris, leurs intervenants, l'opération, puis les correspondances de la page. Une opération dont l'équipe a changé dans Studio passe en conflit et ne prend plus les changements de Notion.

**Contrôles**, qui annulent tout en cas d'écart : pages de chaque base reliées à un client, nombre de clients, une personne principale par client, aucun événement, tâche, notification ni mail créés. Le rapport (`import.md`, noms compris) liste aussi les clients sans chargé, les clients « à compléter », le tableau Étape × statut et les fichiers laissés à la répétition générale.

## Ce que garantit la lecture

- **Rejouable** : une seconde lecture sans changement dans Notion annonce 0 page nouvelle ou modifiée. L'empreinte ne tient compte ni des liens signés des fichiers (ils changent à chaque lecture et expirent au bout d'une heure : ils ne sont jamais enregistrés), ni des avatars.
- **Une page disparue** de Notion garde sa ligne et devient une anomalie `page_absente`, à vérifier.
- **Une colonne** ajoutée, retirée ou changée de type depuis l'inventaire (`bases.ts`) est signalée à l'écran et en anomalie (`colonne_non_inventoriee` à vérifier ; `colonne_absente` et `colonne_type_change` bloquantes, à corriger dans `bases.ts` avant l'import).
- **Tout ou rien** : l'enregistrement se fait en une transaction ; une erreur n'écrit rien.
- Les fichiers ne sont pas téléchargés à ce stade : seulement listés (propriété, rang, nom, type). Le script des fichiers (sprint 5) relira leurs liens au moment du téléchargement.

## Tests

```bash
npx tsx test/reprise-notion.ts
# avec l'enregistrement, sur une base du banc (jamais une base Supabase) :
bash test/rls/lancer.sh --db capsul_reprise_script --migrations-seules
REPRISE_PG_TEST=postgres://postgres:postgres@$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' capsul-pg):5432/capsul_reprise_script npx tsx test/reprise-notion.ts
```
