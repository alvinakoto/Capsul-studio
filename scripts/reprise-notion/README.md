# Reprise Notion : scripts

Scripts de la reprise des données Notion dans Capsul Studio (spécification `docs/v2/phase-1.md`, section 10). Au sprint 1 : **lecture par l'API officielle** et **inventaire des colonnes**. Au sprint 2 : **rapprochement** et **import des clients** (reprise à blanc n°1). Au sprint 3 : **import des opérations** (reprise à blanc n°2). Au sprint 5 : **fichiers de Notion** et **copie vers la production**, documents compris. Le déroulé du jour J : `docs/v2/bascule.md`.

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
| `fusion.ts` | Fusion à trois, colonne par colonne (la recette fait foi) : valeur importée la dernière fois, valeur de Studio, valeur de Notion. Sans base. |
| `import-fichiers.ts` | Des fichiers listés par les pages aux lignes de `documents` : dossier, type, format lu dans le contenu, nom, doublons, sans base ni réseau. |
| `importer.ts` | Écrit ces lignes en une transaction, en mode reprise : simulation par défaut, contrôles chiffrés, rejouable, corrections de Studio jamais écrasées. Rapports dans le dossier de la lecture. |
| `retirer-import.ts` | Retire l'import des clients d'une base de recette (jamais de la production), pour recommencer une reprise à blanc ; refusé dès que Studio a fait quelque chose sur les lignes reprises. |
| `fichiers.ts` | Télécharge les fichiers de Notion, les range dans le stockage privé de la recette et écrit leurs lignes. Simulation par défaut, rejouable ; `--retirer` pour recommencer. |
| `copier-vers-production.ts` | Le jour de la bascule : copie la recette vers la production vide, documents et fichiers compris (comptes retrouvés par nom complet et rôle, villes par slug). |
| `retirer-copie.ts` | Défait cette copie, pour la refaire : retire exactement ce qu'elle a mis en production, et seulement si personne n'y a touché depuis. |
| `../stockage.ts` | Lire et déposer un fichier du stockage privé avec la clé de service, reprises et relecture comprises. Partagé avec `../sauvegarder-documents.ts`, la sauvegarde mensuelle. |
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
# Pour les fichiers : clé secrète de la recette (dashboard Supabase, branche recette, Settings, API Keys). Collée par Alvin.
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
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
npx tsx scripts/reprise-notion/rapprocher.ts                                  # dernière lecture, décisions déjà prises
npx tsx scripts/reprise-notion/rapprocher.ts --decisions ~/chemin/decisions.csv
npx tsx scripts/reprise-notion/rapprocher.ts --sans-decisions                 # choix par défaut seulement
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

**Les décisions suivent d'une lecture à l'autre** : elles visent des pages de Notion. Une nouvelle lecture n'a pas de `decisions.csv` ; `rapprocher.ts` et `importer.ts` prennent alors celui de la lecture la plus récente qui en a un, le disent, et l'import le copie dans le dossier de la nouvelle lecture. Sans aucun fichier, l'import refuse de partir (`--sans-decisions` pour une toute première lecture) : il déferait ce qui a été tranché.

## Importer les clients et les opérations (reprises à blanc n°1 et n°2)

Depuis le poste qui joint la base (une session cloud ne joint aucune base Postgres) : la lecture doit être enregistrée dans `reprise.notion_brut` (`lire.ts` avec `DATABASE_URL`), puis

```bash
npx tsx scripts/reprise-notion/importer.ts <dossier de la lecture> --cible recette              # simulation
npx tsx scripts/reprise-notion/importer.ts <dossier de la lecture> --cible recette --appliquer  # pour de vrai
npx tsx scripts/reprise-notion/importer.ts ... --clients-seuls                                 # sans les opérations (n°1)
npx tsx scripts/reprise-notion/importer.ts ... --lectures-precedentes <lecture>[,<lecture>]     # valeurs de départ
npx tsx scripts/reprise-notion/retirer-import.ts --cible recette [--appliquer]                  # recommencer
```

Il prend `decisions.csv` dans le dossier de la lecture, sinon dans la lecture la plus récente qui en a un (ou `--decisions`), et `donnees/membres.json` (ou `--membres`). `--cible` doit correspondre à `DATABASE_URL` ; la production est toujours refusée : elle est remplie par la copie de la recette (plus bas). `--lectures-precedentes` : voir « Correspondances d'avant la fusion à trois ».

**Ce qu'il écrit** : un client par dossier du rapprochement, ses personnes et ses villes recherchées ; chaque opération, ses intervenants, et un événement « Repris de Notion » par opération (daté de sa création dans Notion) et par interaction client (daté de l'interaction, avec son texte). Pour chaque page Notion, sa correspondance (`reprise.correspondances` : la page vers son client, la page principale vers chaque personne par rang, l'opération et son événement). Ni fichier (`fichiers.ts`), ni partenaire (Notion n'en relie aucun aux opérations : les cinq partenaires se créent dans l'application), ni autre événement, tâche, notification ou mail : le mode reprise les coupe, et un contrôle le vérifie.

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

**Rejouable, et la recette fait foi** (décision d'Alvin du 22 décembre 2026, après l'entretien avec Lucas : Lucas corrige la recette au fur et à mesure, Notion n'est pas tenu rigoureusement). Un second passage sur les mêmes données annonce 0 changement. Pour une ligne déjà importée, `fusion.ts` compare chaque colonne à trois valeurs : celle que Notion donnait au dernier import (`reprise.correspondances.valeurs`, migration `v2_reprise_valeurs`), celle de Studio, celle de Notion aujourd'hui.

- Studio n'y a pas touché : la colonne suit Notion. Studio l'a corrigée : la correction reste ; si Notion l'a changée aussi, la ligne est à vérifier (anomalie `conflit`, qui nomme les colonnes).
- Villes recherchées et intervenants comptent chacun pour une colonne. Vont ensemble, parce que la base les lie : étape, statut et motif d'une opération ; ville du catalogue et ville libre ; prénom et nom d'une personne. Une opération en cours garde le référent de Studio si Notion n'en a plus.
- Ce que Studio a retiré (personne, ville recherchée, intervenant) reste retiré ; un client fusionné dans Studio le reste (seules les colonnes du dossier de sa page principale suivent Notion).
- Un client ou une opération créés dans Studio ne sont jamais modifiés : une page de Notion au même mail (sinon au même nom, sans mail contraire) se relie au client au lieu d'en créer un autre ; une page d'opération se relie à l'opération du même client à la même adresse. Une personne nouvelle dans Notion est d'abord cherchée parmi celles du client (mail, puis nom).
- Une page qui n'est plus dans Notion (corbeille, page écartée par une décision) retire sa ligne si personne n'y a touché dans Studio et que rien n'y est rattaché (fil, partenaire, fiche, document, personne ajoutée...) ; sinon la ligne reste, à vérifier (`client_hors_notion_garde`, `operation_hors_notion_gardee`), et le rapport dit ce qui la retient. Une page qui quitte le dossier d'un client toujours repris est simplement détachée.
- Seul cas encore bloquant : un dossier dont les pages désignent plusieurs clients de Studio (fusion décidée dans Notion) : fusionner ces clients dans Studio, ou garder deux dossiers par une décision « distincts ».

**Rapport des corrections** (`corrections.md`, à chaque passage, simulation comprise) : les colonnes où Studio garde une autre valeur que Notion, avec la valeur de chaque côté et le dernier auteur connu (le fil pour le statut, le chargé, l'étape, le référent, les intervenants et les autres colonnes d'une opération ; sinon la dernière modification de la ligne ; aucun pour les personnes). Il sert aussi à repérer les essais faits sur des données réelles. La console n'en donne que les nombres.

**Correspondances d'avant la fusion à trois** (écrites sans valeurs, jusqu'à la reprise n°3) : l'import retrouve leurs valeurs de départ. Ligne inchangée dans Studio depuis l'import : celles de Studio. Ligne modifiée depuis : celles d'une lecture précédente dont l'empreinte est la bonne, donnée par `--lectures-precedentes <dossier>[,<dossier>]` (les dossiers des lectures des imports précédents, avec leur `decisions.csv`). Introuvables : Studio est gardé pour toute colonne différente de Notion. Le premier import avec la fusion à trois complète toutes les correspondances.

**Lecture importée avec le `decisions.csv` d'un autre dossier** : l'import le copie dans le sien, sinon elle ne pourrait pas servir de lecture précédente (elle serait planifiée sans les décisions, et ses valeurs ne seraient pas retrouvées). Pour la lecture du 21 décembre 2026 (import n°3), copié à la main le 22 décembre, avant l'import n°4.

**Retrait** (`retirer-import.ts`) : refusé, sans rien changer, dès que Studio a fait quelque chose sur les lignes reprises (correction, personne retirée ou ajoutée, ligne de Studio reliée, commentaire ou événement du fil, document) : le retrait le perdrait. Les documents repris de Notion se retirent d'abord : `fichiers.ts --retirer`.

**Contrôles**, qui annulent tout en cas d'écart : pages de chaque base reliées à un client, nombre de clients, une personne principale par client, aucun événement, tâche, notification ni mail créés. Le rapport (`import.md`, noms compris) liste aussi les clients sans chargé, les clients « à compléter », le tableau Étape × statut et le nombre de fichiers listés.

## Reprendre les fichiers de Notion

Après l'import des clients et des opérations. Depuis le poste qui joint la base, avec `NOTION_TOKEN`, `DATABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` de la recette :

```bash
npx tsx scripts/reprise-notion/fichiers.ts --cible recette               # simulation : tout est téléchargé et vérifié
npx tsx scripts/reprise-notion/fichiers.ts --cible recette --appliquer   # range les fichiers et écrit leurs lignes
npx tsx scripts/reprise-notion/fichiers.ts --cible recette --sauf <n°>   # laisse un fichier de côté (numéro du rapport)
npx tsx scripts/reprise-notion/fichiers.ts --cible recette --retirer     # recommencer (simulation sans --appliquer)
```

**Mesuré le 29 décembre 2026** dans Notion : 300 fichiers (481 Mo, le plus gros 41 Mo), 294 PDF et 6 images ; « Devis validés » 234, « Fiche projet » 35, « Fiche de renseignements » 31 ; 5 paires du même fichier sur la même page. Donc 295 documents attendus.

**Déroulé.** Chaque page reprise qui a des fichiers est relue dans Notion, car ses liens valent une heure ; les fichiers encore inconnus sont téléchargés aussitôt dans `donnees/fichiers/` ; leur format est lu dans leur contenu. Un fichier impossible à reprendre (téléchargement, format, plus de 50 Mo), une colonne de fichiers que l'inventaire ne connaît pas ou une base que l'intégration ne lit plus arrêtent tout avant la moindre écriture, et le rapport dit lesquels. Ensuite seulement, chaque fichier est rangé au stockage, relu et comparé à son empreinte, puis les lignes s'écrivent en une transaction, avec les contrôles. Tant que sa ligne n'existe pas, personne ne voit un fichier.

**Les règles**
- « Devis validés » sert aussi aux factures et aux plans : quand le nom du fichier le dit, il l'emporte (`devinerCategorie`, comme à l'écran). « Fiche projet » et « Fiche de renseignements » gardent leur type ; la seconde est confidentielle et rangée au niveau du client. Un nom de pièce confidentielle (offre de prêt, avis d'imposition…) l'emporte dans toutes les colonnes. Du texte d'une page de client, un fichier que son nom ne range pas est confidentiel.
- Le nom reste celui de Notion. S'il ne dit rien (« scan0012.pdf »), il prend celui du type ; deux fichiers différents d'un même dossier ne portent jamais le même nom (« Devis (2).pdf »).
- Date : celle de la page dans Notion ; aucun auteur ; aucun événement dans le fil, aucune notification.
- Le même contenu deux fois sur une page ou au même dossier, ou déjà ajouté à la main dans Studio : un seul document. Une copie ajoutée à la main puis mise à la corbeille ne compte pas.
- Une pièce d'identité, d'après son nom, n'est pas reprise.

**Rejouable, et la recette fait foi.** Un fichier est reconnu par son contenu, jamais par son rang ni son nom (`reprise.correspondances`, table `documents`). Un document renommé, rangé ailleurs, supprimé ou effacé dans Studio le reste ; un fichier ou une page retirés de Notion gardent leurs documents. Une coupure en plein rangement ne laisse aucune ligne ; la relance reprend les fichiers déjà téléchargés et déjà rangés.

**Rapport** : `donnees/fichiers-<horodatage>.md` (noms de clients) : types lus dans le nom des fichiers, noms changés, fichiers laissés de côté, pages à vérifier. L'écran n'affiche que des nombres. Les copies locales sont effacées une fois les documents rangés ; après une simulation, elles attendent la suite.

## Jour de la bascule : copier la recette vers la production

La production n'est jamais remplie depuis Notion. Une fois l'import final et les fichiers faits dans la recette, les rapports relus et la recette figée (`docs/v2/bascule.md`) :

```bash
npx tsx scripts/reprise-notion/copier-vers-production.ts               # simulation : rien ne reste en production
npx tsx scripts/reprise-notion/copier-vers-production.ts --appliquer   # pour de vrai
npx tsx scripts/reprise-notion/copier-vers-production.ts --repetition <référence du projet jetable> [--appliquer]
```

`.env.local` : `DATABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (la recette), `DATABASE_URL_PRODUCTION` et `SUPABASE_SERVICE_ROLE_KEY_PRODUCTION`, qu'Alvin ajoute lui-même ce jour-là et retire ensuite. Chacune doit viser son projet. Pour une répétition, les deux dernières s'appellent `DATABASE_URL_REPETITION` et `SUPABASE_SERVICE_ROLE_KEY_REPETITION` ; celles de la production ne sont pas lues.

**Ce qu'elle copie**, en mode reprise : partenaires, clients, personnes, villes recherchées, opérations, intervenants, partenaires d'opération, fil (commentaires et événements), documents (lignes et fichiers, corbeille comprise), tâches, modèles de mails et signatures de chacun, et schéma `reprise` (pages lues, correspondances, anomalies). Pas les notifications, ni les mails simulés de la recette, avec leurs événements et les fiches parties avec eux, ni un envoi de document jamais terminé. Les identifiants des lignes sont gardés ; ceux des comptes (nom complet et rôle) et des villes (slug) sont remplacés partout, y compris dans les données des événements, les mentions et les valeurs importées (empreintes recalculées). Les dates de création et les auteurs sont gardés ; « modifié le » prend la date de la copie.

**En trois temps.** Toutes les lignes sont d'abord écrites puis annulées : refus et contrôles se voient avant de toucher à quoi que ce soit. Puis chaque fichier est lu dans la recette, comparé à son empreinte, rangé en production et relu. Enfin les lignes s'écrivent, en une transaction ; la recette est relue juste avant, puis juste avant de valider : si elle a changé, tout est annulé. Une copie interrompue se relance : les fichiers déjà rangés ne repartent pas. Coupée net pendant l'écriture (réseau, ordinateur en veille), elle tient encore la base 30 secondes : le message dit d'attendre. Relancée après avoir abouti, elle dit qu'elle est déjà faite.

**Refus avant d'écrire** : production non vide, colonnes différentes d'une base à l'autre, compte ou ville sans équivalent unique en production, fiche liée sur la recette, correspondance sans valeurs importées, document dont le fichier manque ou a changé (nommé dans `donnees/copie-<horodatage>-documents-a-remplacer.csv` ; à la corbeille, il est seulement laissé de côté), stockage privé absent en production, connexion ou clé d'un autre projet, connexion « Transaction pooler ». **Contrôles** après l'écriture, qui annulent tout : lignes par table, sommes des montants, octets des documents, chaque document avec son fichier et son empreinte, aucune pièce confidentielle visible de tous, correspondances qui désignent bien une ligne, empreintes, référent intervenant « charge », aucun identifiant de la recette resté, les tâches de la recette et aucune autre, aucune notification ni aucun mail créés. Les modèles de tâches changés ou ajoutés par un admin sur la recette remplacent ceux de la production. Bilan (nombres et identifiants) dans `donnees/copie-<horodatage>.json`. Un compte cité mais inactif en production est signalé : l'activer avant d'ouvrir le suivi.

**Ce qu'elle laisse de côté, elle le dit** : ville ajoutée ou modifiée sur la recette, fiche d'analyse créée sur la recette, fonction d'un compte différente, corbeille de plus de 30 jours, fichier au stockage de la production sans document (identifiants dans le bilan).

**Photo.** Une copie qui aboutit range `donnees/copie-<horodatage>-production.json` : toutes les lignes du suivi telles qu'elle les a mises en production. C'est une sauvegarde complète (données de clients, à garder dans SharePoint), et ce dont `retirer-copie.ts` a besoin.

**Défaire une copie** (erreur vue à la vérification du soir, bascule reportée), avec les mêmes variables et l'accord d'Alvin :

```bash
npx tsx scripts/reprise-notion/retirer-copie.ts               # simulation ; --appliquer pour retirer
npx tsx scripts/reprise-notion/retirer-copie.ts --repetition <référence du projet jetable> [--appliquer]
```

Chaque ligne du suivi est comparée à la photo : une seule ajoutée, modifiée ou supprimée depuis, et rien n'est retiré. Les rappels des tâches planifiées partent avec ; les fiches d'analyse, les comptes, les villes et les modèles de tâches restent.

**Fiches d'analyse.** Elles vivent en production et ne sont jamais reliées d'office. La copie écrit `donnees/copie-<horodatage>-fiches-a-rattacher.csv` : les fiches à la même adresse qu'une opération ouverte, par auteur.

## Ce que garantit la lecture

- **Rejouable** : une seconde lecture sans changement dans Notion annonce 0 page nouvelle ou modifiée. L'empreinte ne tient compte ni des liens signés des fichiers (ils changent à chaque lecture et expirent au bout d'une heure : ils ne sont jamais enregistrés), ni des avatars.
- **Une page disparue** de Notion garde sa ligne et devient une anomalie `page_absente`, à vérifier.
- **Une colonne** ajoutée, retirée ou changée de type depuis l'inventaire (`bases.ts`) est signalée à l'écran et en anomalie (`colonne_non_inventoriee` à vérifier ; `colonne_absente` et `colonne_type_change` bloquantes, à corriger dans `bases.ts` avant l'import).
- **Tout ou rien** : l'enregistrement se fait en une transaction ; une erreur n'écrit rien.
- Les fichiers ne sont pas téléchargés à ce stade : seulement listés (propriété, rang, nom, type). `fichiers.ts` relit leurs liens au moment du téléchargement.

## Tests

```bash
npx tsx test/reprise-notion.ts
# avec l'enregistrement, sur une base du banc (jamais une base Supabase) :
bash test/rls/lancer.sh --db capsul_reprise_script --migrations-seules
REPRISE_PG_TEST=postgres://postgres:postgres@$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' capsul-pg):5432/capsul_reprise_script npx tsx test/reprise-notion.ts
# avec la copie vers la production, sur une seconde base du banc :
bash test/rls/lancer.sh --db capsul_reprise_cible --migrations-seules
REPRISE_PG_TEST=... REPRISE_PG_TEST_CIBLE=postgres://postgres:postgres@<même adresse>:5432/capsul_reprise_cible npx tsx test/reprise-notion.ts
# les fichiers et la sauvegarde mensuelle, sur une troisième base du banc :
bash test/rls/lancer.sh --db capsul_reprise_fichiers --migrations-seules
REPRISE_PG_TEST=postgres://postgres:postgres@<même adresse>:5432/capsul_reprise_fichiers npx tsx test/reprise-fichiers.ts
```
