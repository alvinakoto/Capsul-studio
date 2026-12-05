# Reprise Notion : scripts

Scripts de la reprise des données Notion dans Capsul Studio (spécification `docs/v2/phase-1.md`, section 10). Au sprint 1 : **lecture par l'API officielle** et **inventaire des colonnes**. Le rapprochement, l'import, les fichiers et les contrôles viendront aux sprints 2 à 5, dans ce même dossier.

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
