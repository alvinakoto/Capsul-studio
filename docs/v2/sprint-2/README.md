# Sprint 2 de la v2 : dossier

Pour Alvin (spécification `docs/v2/phase-1.md`, sections 2.3 à 2.7, 7 et 11, sprint 2). Commencé le 5 décembre 2026.

Le sprint 2 donne vie aux opérations : la base (droits, règles, fil d'activité, vues, fusion de clients), puis les écrans, puis la première reprise à blanc. Ce dossier suit l'avancement ; il sera complété à chaque étape.

| Étape | État |
|---|---|
| Migration `v2_operations` (base des opérations) | **en production depuis le 5 décembre 2026, 10 h 08** (section 3), après la recette du même jour |
| Écrans des opérations, derrière `SUIVI_ACTIF` | à faire |
| Reprise à blanc n°1 (clients, personnes, villes recherchées) | bloquée : jeton de l'intégration Notion, à créer par le propriétaire de l'espace (`scripts/reprise-notion/README.md`) |

## 1. La migration `v2_operations`

Fichier : `supabase/migrations/20261205090850_v2_operations.sql`, sous la version que lui a donnée la production. Annulation : `supabase/retour_arriere/`, même nom de fichier, à appliquer sous le nom `annulation_operations` (README de ce dossier, section 11).

**Effet sur l'application en service : aucun.** Les tables du suivi sont vides en production et les écrans sont derrière `SUIVI_ACTIF`. `projects` reçoit une policy de lecture des fiches rattachées (aucune fiche ne l'est) et deux triggers qui ne font rien tant que `client_id` ne change pas.

### Droits (option 2, spécification section 7)
- Tout compte actif lit les opérations, leurs intervenants, leurs partenaires et le fil d'activité (`peut_voir_client`).
- Les modifient : le chargé du client, les intervenants de l'une de ses opérations et les admins ; tout le monde tant que le client n'a pas de chargé actif (`peut_modifier_client`, `peut_modifier_operation`, du sprint 1).
- « Rejoindre » : chacun peut s'ajouter comme intervenant « suivi » d'une opération qu'il voit, et se retirer. Le référent (rôle « charge ») n'est jamais ajouté ni retiré à la main : il suit `operations.charge_id`.
- Aucune suppression d'opération, même par un admin : une opération créée par erreur passe abandonnée (motif « doublon » ou « autre »).
- Les fiches rattachées à un client se lisent comme le client, en consultation seulement : l'écriture reste au propriétaire (`projects_owner`), les photos suivent.

### Règles des opérations (trigger `b_operations_avant`)
- L'étape « Terminée » entraîne le statut terminée ; quitter cette étape remet en cours. Un motif d'abandon n'existe qu'avec le statut abandonnée.
- Date de clôture posée par la base au passage en terminée ou abandonnée (gardée si l'opération l'était déjà), vidée à la réouverture.
- Motif « archivé dans Notion » réservé à la reprise ; client d'une opération changé par un admin seulement.
- Référent : un compte actif, changé par lui-même ou par un admin (mêmes règles que le chargé d'un client).
- Colonnes de la reprise (`notion_id`, `import_notion`, `charge_historique`, `intervenants_historiques`) figées depuis l'API ; auteur et date des intervenants et des partenaires d'opération posés par la base.

### Effets et fil d'activité (triggers `c_`, sans notification ni tâche avant les sprints 3 et 4)
- Le référent est toujours intervenant « charge » ; quand il change, l'ancien passe « suivi » et ses tâches « chargé » ouvertes passent au nouveau.
- À la création d'une opération locative ou RP, le compte déco actif (s'il est seul de sa fonction, Enzo) en devient intervenant.
- Événements, avec l'auteur, l'avant et l'après : création d'opération, étape, statut (avec le motif), référent, une seule ligne « modification » pour le reste (client, fiche, adresse, ville, type, nature, exploitations, dates, montants), création de client, statut et chargé du client, intervenant ajouté ou retiré, partenaire ajouté, fiche rattachée. Rien pendant la reprise, sauf le référent intervenant.

### Vues
- `clients_liste` : le client avec son statut affiché (« Sous projet », « Sous offre » ou « Standby » déduits de ses opérations, sinon le statut saisi) et « à attribuer » (sans chargé, ou chargé inactif).
- `operations_tableau` : l'opération avec son client, sa ville, la prochaine échéance, les tâches ouvertes et en retard (hors standby) et la dernière activité.
- Toutes deux en `security_invoker` : la RLS de celui qui lit s'applique.

### Fusion de deux clients en double (`fusionner_clients`, admins)
Opérations et fiches retenues d'abord (la cascade fait suivre leur fil, leurs tâches, leurs documents et leurs mails), puis personnes (dédoublonnées par mail : la personne de la cible complète ses champs vides), fil, tâches, documents et mails de niveau client, notifications, villes recherchées, critères et notes réunis, parrainages. Un événement sur la cible garde le nom et la page Notion de la source, puis la source, vide, est supprimée.

### Écarts avec la spécification, à valider
1. **Pages Notion d'un client fusionné** (ajout) : après une fusion, les pages Notion de la source et de sa personne en double désignent la cible dans `reprise.correspondances`. La spécification le prévoit pour les fusions décidées pendant la reprise (section 10 : « un client fusionné a plusieurs pages qui pointent vers lui ») ; sans cela, une reprise rejouée après une fusion faite dans Studio recréerait le doublon. Les villes recherchées ne sont pas reportées : elles se recalculent depuis la page du client.
2. **Tâches de `operations_tableau`** : comptées sous la RLS de celui qui lit, comme tout le tableau. La table des tâches n'ouvre qu'au sprint 4 : d'ici là, le tableau affiche 0 tâche ouverte.
3. **`fusionner_clients` exécutable aussi par `service_role`** (la spécification ne cite que `authenticated`) : sans compte admin derrière, l'appel est refusé (`acces_refuse`). Les droits sont écrits explicitement pour les deux rôles, comme au sprint 1 (les images récentes de Supabase ne les donnent plus par défaut).

## 2. Les tests

```bash
bash test/rls/lancer.sh                    # banc complet : 536 tests, dont 74 pour les opérations (11_operations.sql)
bash test/rls/lancer.sh 11_operations.sql  # les opérations seules
bash test/rls/essai_sur_existant.sh        # migrations sur des données comme en production : 81 vérifications
```

`11_operations.sql` : lecture et modification selon l'option 2, « Rejoindre », règles d'étape et de statut, date de clôture, référent et passage de ses tâches, événements, création et déco par défaut, reprise, partenaires, fiches rattachées en consultation, vues, fusion. `06_squelette.sql` a été adapté : les tables des opérations, de leurs intervenants, de leurs partenaires et le fil ne sont plus fermées.

Contrôle des tests de la fusion : sans le report des pages Notion, les deux tests qui le vérifient échouent (essai de mutation, 5 décembre).

## 3. Application

Comme au sprint 1 (`docs/v2/sprint-1/README.md`, section 6) :
1. **Recette** (`buxmelcpkbtecpautiwp`) : `apply_migration`, nom `v2_operations`, texte du fichier à l'identique ; vérifier que `md5(statements[1])` de la ligne enregistrée est celui du fichier.
2. **Production**, sur feu vert d'Alvin, en heure creuse : même chose. Les `create policy` de `postgres` verrouillent aussi auth, storage et realtime (supautils 3.4.0) : en cas d'attente ou d'interblocage, la migration s'annule sans rien changer et se relance.
3. Renommer ensuite la migration et son annulation sous la version donnée par la production (`git mv`), dans le même commit.

Après chaque application : comparer les empreintes du schéma au banc (`test/rls/empreintes.sql`) ; vérifier que les fiches, photos, villes et comptes n'ont pas changé.

### Recette, 5 décembre 2026

1. `v2_operations` appliquée (version `20261205080617`, empreinte du texte identique au fichier d'alors). Comparaison des empreintes avec le banc sur les 166 objets touchés (colonnes, contraintes, index, fonctions, triggers, policies, droits) : un seul écart, les droits des deux vues. La recette (PostgreSQL 17.12) donne par défaut à `authenticated` et `service_role`, sur une nouvelle vue, `TRUNCATE`, `REFERENCES`, `TRIGGER` et `MAINTAIN` (mais ni lecture ni écriture) ; la production (17.6) leur donne tous les droits. Sans danger ici (vues en `security_invoker`), mais la migration retire désormais tous les droits avant d'accorder la lecture seule : même résultat sur les deux versions.
2. `annulation_operations` appliquée (version `20261205081941`, empreinte identique au fichier) : passe sans faux refus sur une vraie base Supabase ; plus aucune policy, fonction ni vue des opérations ; données intactes (6 clients, 11 fiches).
3. Migration corrigée appliquée sous le nom `v2_operations_corrigee` (version `20261205085416`, empreinte identique au fichier) : empreintes identiques au banc sur les 166 objets.
4. Essai fonctionnel en chargé, entièrement annulé ensuite (0 opération, 0 événement restants) : Quentin crée une opération sur son client (événement de création à son nom), la passe à Compromis avec la date (événements étape et modification) ; le client s'affiche « Sous projet » sans saisie ; Eloïse lit l'opération mais ne la modifie qu'après « Rejoindre » ; le changement de client est refusé à un non-admin (`changement_client_reserve`).

En production, la migration est appliquée une seule fois, sous son nom `v2_operations`, avec le texte corrigé.

### Production, 5 décembre 2026

Accord d'Alvin le 5 décembre. Samedi matin, aucune requête en cours.
1. Avant : migrations du sprint 1 et `v2_reprise` en place ; tables du suivi vides ; 133 fiches, 720 photos, 9 villes, 8 comptes, avec l'empreinte du contenu de chaque table.
2. `v2_operations` appliquée à 10 h 08 (version `20261205090850`), empreinte du texte enregistré identique au fichier (`52212e87a8873b6592da01fa030cb250`).
3. Après : empreintes identiques au banc et à la recette sur les 166 objets touchés ; fiches, photos, villes et comptes inchangés (mêmes empreintes de contenu) ; un chargé lit ses 39 fiches et seulement elles, ses 131 photos, aucune opération ; la lecture anonyme des villes (PDF diagnostic) répond (9 villes).
4. Migration et annulation renommées sous la version de production (`git mv`).
