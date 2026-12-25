# Sprint 4 de la v2 : les tâches

Pour Alvin. Plan validé le 23 décembre 2026, avec ses quatre réponses (section 1) ; écrit et vérifié les 23 et 24 décembre, sur une copie locale aux données inventées. Spécification : `docs/v2/phase-1.md`, sections 2.4, 2.6, 2.7, 3, 6, 7, 9 et 11.

La première moitié du sprint est à part : « Aujourd'hui », la recherche et les derniers dossiers (`docs/v2/interface/lot-3-aujourdhui.md`).

| Étape | État |
|---|---|
| Migration `v2_taches` (les 46 tâches types, création, échéances, droits) | éprouvée sur le banc ; **sur la recette depuis le 24 décembre 2026** (version `20261224085836`) ; pas en production |
| Migration `v2_rappels` (rappels, mail du matin) | éprouvée sur le banc et avec un vrai pg_cron ; **sur la recette depuis le 24 décembre 2026** (version `20261224085945`) ; pas en production |
| Migration `v2_regles_echeances` (hors week-end, rappel du compromis, section 9) | éprouvée sur le banc ; **sur la recette depuis le 24 décembre 2026** (version `20261224185822`) ; pas en production |
| Écrans, derrière `SUIVI_ACTIF` | écrits ; vérifiés dans un navigateur, sur ordinateur et sur téléphone |
| Copie vers la production | reprend les tâches (`copier-vers-production.ts`) |
| Recette d'Alvin | faite les 24 et 25 décembre 2026, les 8 points validés (section 7.2) |
| Écarts à la spécification | les 12 validés par Alvin le 25 décembre 2026 (section 5) |

## 1. Les quatre choix (validés)

| | Réponse | Pourquoi |
|---|---|---|
| **Dossiers déjà ouverts** | Rien ne se crée tout seul. Chaque référent ouvre ses dossiers à la suite et coche ce qui est déjà fait ; une échéance déjà passée devient « dans 7 jours » | Tout créer ferait environ 235 tâches, presque toutes en retard dès le premier jour |
| **Dossier « en retard »** | Une de ses dates est dépassée, rien d'autre. Une tâche en retard se voit chez son responsable | Avec 8 tâches par étape, la plupart des dossiers finiraient en rouge |
| **Pastille du menu** | Mentions non lues, mes tâches en retard ou du jour, mes dossiers en retard | Ce qui attend maintenant ; elle peut revenir à zéro en fin de journée |
| **Place sur la fiche** | Les tâches de l'étape au-dessus du fil ; premier onglet sur téléphone | On ouvre un dossier pour avancer |

Déjà validés avant : les 46 tâches et leurs délais (Lucas), les « 5 points essentiels au compromis » (Alvin), le mail du matin à 7 h 30 du lundi au vendredi. La liste complète, telle que la base la connaît : `taches-types.md`.

## 2. Ce que l'équipe voit

**Sur une opération, « À faire ».**
- Les tâches de l'étape en cours et les tâches libres, les plus pressées d'abord. On coche ; « Annuler » reste à côté cinq secondes.
- Les autres étapes et les tâches faites sont repliées, avec ce qui y reste. « Tout passer sans objet » vide une étape d'un coup.
- Un appui sur le nom ouvre la tâche : son aide, pour qui, pour quand (Aujourd'hui, Demain, Lundi, une date), « Sans objet » et « Marquer comme faite ». Une tâche de la liste ne se supprime pas ; une tâche libre, si, par son auteur ou un admin.
- Quatre tâches proposent un partenaire une fois cochées : courtier, assurance de prêt, gestion locative, expert-comptable. Facultatif.

**Un dossier déjà ouvert.** « 8 tâches prévues à cette étape. Cochez ce qui est déjà fait, Studio suit le reste. » Depuis « Aujourd'hui », les dossiers s'enchaînent. Même chose, plus tard, pour un dossier qu'un import a fait avancer.

**« Aujourd'hui ».** « À faire » (en retard, aujourd'hui, dans les 7 jours, le reste replié), puis un seul bloc « Échéances » (dépassées, dans les 15 jours), puis les dates à compléter. Pour les admins, « Toute l'équipe » donne une ligne par personne, « À attribuer » d'abord, et dit qui a encore des dossiers à préparer.

**Une tâche de plus.** « Nouvelle tâche » dans le menu « Nouveau », ou « + Tâche » sur un dossier. Dans le fil, « En faire une tâche » sur n'importe quel commentaire : le titre et la personne mentionnée sont déjà remplis, et le fil note « Tâche créée pour Enzo : … ».

**Sur un client.** Ses deux tâches à la signature (documents, première sélection), au-dessus du fil, réduites à une ligne une fois faites ; et sur chaque opération, le nombre qui reste. Les clients déjà créés ne reçoivent rien.

**Qui est prévenu.** Jamais pour ses propres actions.

| Quoi | Qui | Par mail |
|---|---|---|
| Des tâches créées ou reçues ensemble | leur responsable, une seule fois, avec leur nombre | rapide |
| Une tâche confiée par quelqu'un | la personne | rapide |
| Ses tâches en retard ou du jour | chacun, une fois par jour | le matin |
| Limite de prêt à 21, 7 et 2 jours, tant que l'accord n'est pas saisi | le référent et les admins | le matin, rapide à 2 jours |
| Acte à 14 jours | le référent | le matin |
| Début des travaux à 2 jours | le référent et le responsable travaux | le matin |
| Livraison à 7 jours | le référent et la déco | le matin |
| Compromis prévu à 7 jours (section 9) | le référent | le matin |

Un dossier en standby ne rappelle rien : ni ses tâches, ni ses dates.

**Le mail du matin**, du lundi au vendredi à 7 h 30 : ses tâches en retard et du jour, ses échéances dépassées ou dans les 15 jours. Les admins ont en plus le point de l'équipe, et le lundi ce qui dort (dossiers sans activité depuis 21 jours, clients sans chargé ou à compléter, mails en échec). Rien ne part quand il n'y a rien à dire. En bas de la page Notifications, « Voir celui d'aujourd'hui » le montre tel qu'il partirait.

**Un lien reçu par mail** ramène à la bonne page après la connexion.

## 3. La base

### `v2_taches`
Fichier : `supabase/migrations/20261223230000_v2_taches.sql`. Annulation : `annulation_taches` (`supabase/retour_arriere/README.md`, section 16).

- **Les 46 modèles**, avec des identifiants fixes : les mêmes sur la recette et en production, ce qui rend la copie simple. Lus par l'équipe, modifiés par les admins, jamais supprimés.
- **Création** (`private.generer_taches`) à la création d'une opération et à chaque avancée, étapes sautées comprises. Rien en reculant, jamais de doublon (index uniques). Filtres : nature, achat comptant, client interne.
- **Échéances** calculées d'après la date de l'étape ou une date de référence, recalculées quand cette date bouge, sauf si quelqu'un l'a changée.
- **Les tâches suivent les personnes et le dossier** : nouveau référent, déco ou responsable travaux qui arrive ou part, abandon (« sans objet »), réouverture. Aussi pendant un import depuis Notion, sans prévenir personne ; un import ne crée aucune tâche.
- **Dossiers déjà ouverts** : `public.modeles_etape(p_op)` montre la liste, `public.preparer_taches_etape(p_op, p_faites)` l'enregistre, une fois par étape.
- **Droits** (option 2) : tout le monde lit ; une tâche se modifie par son responsable, son auteur, les intervenants du client et les admins.

### `v2_rappels`
Fichier : `supabase/migrations/20261224000000_v2_rappels.sql`. Annulation : `annulation_rappels` (section 17), après `annulation_regles_echeances` (section 9).

- `private.generer_rappels()`, chaque heure de 6 h à 21 h. Des seuils franchis, pas des dates exactes : une date saisie tard prévient tout de suite, un passage manqué se rattrape. Un rappel encore non lu qui n'est plus vrai (accord obtenu, date déplacée) est retiré.
- Mail du matin : `private.resumes_envoyes` dit qui l'a eu, ou qui n'avait rien à lire. Un échec se retente à l'heure suivante, jusqu'à midi.
- Deux tâches planifiées de plus, `capsul-rappels` et `capsul-resume`, surveillées comme les autres.

### Bascule et import
- `copier-vers-production.ts` copie les modèles et les tâches, après le fil : ce que l'équipe prépare sur la recette partira avec les dossiers.
- Le retrait complet d'un import refuse maintenant dès qu'un dossier repris a des tâches, et dit combien.

## 4. Côté code (importer, ne jamais recopier)

- **Règles sans écran** : `lib/data/taches.ts` (échéances dites, groupes, pastille, « En faire une tâche »), `lib/data/mailDuMatin.ts`, `lib/data/mail.ts` (habillage commun aux mails). Tests : `test/taches.ts`, `test/mailDuMatin.ts`.
- **Lectures et écritures** : `lib/supabase/taches.ts`. Elles préviennent la pastille et les listes (`surTachesModifiees`).
- **Composants** : `components/taches/`. `useCoches` tient la case cochée, l'annulation et la ligne qui s'en va ; aucune ligne ne bouge tant que la souris est sur la liste.
- **Envoi** : `lib/serveur/envoi.ts` (secret, Resend) et `lib/serveur/routeCron.ts` servent aux deux routes `/api/cron/*`. Hors de la production, l'envoi est simulé.
- **Action qui ouvre une fenêtre depuis un menu** : `useApresFermeture()` (`lib/hooks/apresFermeture.ts`), sinon le clavier perd sa place. `Feuille` rend le focus au bouton qui l'a ouverte.
- **Retour après connexion** : `cheminInterne()` (`lib/utils/suite.ts`) n'accepte qu'un chemin de Studio.

## 5. Écarts à la spécification (validés par Alvin le 25 décembre 2026)

1. **Préparer un dossier** : la feuille « Cochez ce qui est déjà fait » remplace le bouton « Générer les tâches de l'étape en cours », et se propose à chaque étape sans tâche.
2. **Une tâche s'ouvre par un appui sur son nom** : ni menu, ni appui long, un geste caché de moins.
3. **Les deux tâches d'un nouveau client ne concernent pas un client interne.**
4. **Trois titres raccourcis** (n° 6, 23 et 28) : la précision entre parenthèses est passée dans l'aide de la tâche.
5. **Les tâches suivent aussi la déco et le responsable travaux** ; la spécification ne le disait que pour le référent.
6. **Client passé OFF ou Terminé** : ses deux tâches n'ont plus d'objet ; elles se rouvrent s'il revient.
7. **La déco rejoint un dossier repris de Notion avec ses premières tâches**, puisque l'import ne l'ajoute pas ; sauf si quelqu'un l'en a retirée.
8. **« Dans les 7 jours »** remplace « cette semaine » : un vendredi, « cette semaine » ne dit plus rien.
9. **Le mail du matin ne répète pas les mentions** (déjà parties en mail rapide) et compte seulement les tâches des 7 jours.
10. **Clients sans chargé et à compléter : le lundi seulement**, au lieu de tous les jours. « Comptes en attente » n'y est pas : les inscriptions sont fermées.
11. **Limite de prêt à 21 jours : dans Studio seulement.** Le mail du matin ne la montre qu'à partir de 15 jours, comme les autres échéances.
12. **Aucun nombre de tâches en rouge sur les cartes des opérations**, suite logique du choix sur les dossiers en retard.

## 6. Les vérifications

```bash
bash test/rls/lancer.sh               # banc complet : 889 tests, 0 échec (18_taches : 140, 19_rappels : 45)
bash test/rls/essai_sur_existant.sh   # 81 vérifications, 0 échec
npx tsx test/taches.ts                # 35 : échéances, groupes, équipe, « En faire une tâche », modèles comme en base
npx tsx test/mailDuMatin.ts           # 36 : contenu, équipe, lundi, heures, envoi une seule fois
npx tsx test/reprise-notion.ts        # 133, enregistrement en base et copie des tâches compris (deux bases du banc)
```

- **Les autres tests**, tous au vert : opérations 158, suivi 143, Gantt 78, fil 61, « Aujourd'hui » 52, notifications 37, surfaces 37, partenaires 36, moteur de calcul.
- **Annulations** (scripts d'essai hors du dépôt) : 29 vérifications pour les tâches, 21 pour les rappels, dont 7 avec un vrai pg_cron ; schéma identique à la même base sans la migration.
- **Navigateur** (ordinateur et téléphone, base locale aux données inventées, vrais droits) : 36 contrôles sur les tâches, plus ceux des trois lots de l'interface, rejoués (74, 86, 60, 21 et 14). Ceux qui visaient l'ancienne page ont été mis à jour : bloc « Échéances », premier onglet « À faire ».
- **Accessibilité** (axe-core, WCAG 2.2 AA) : 22 états, aucun défaut. **Tailles** : 96 combinaisons de 320 à 1 920 px, aucun débordement.
- **Mail du matin**, de bout en bout à 9 h simulées : 401 sans le bon secret ; premier appel, 6 mails simulés et une personne sans rien à lire ; second appel, rien.
- **Drapeau éteint** : 48 captures comparées au pixel près, aucune différence ; les écrans du suivi répondent 404.
- **Nouveau code sur la recette d'avant les deux migrations** : tout s'ouvre et s'enregistre comme avant ; les listes de tâches sont vides, et en créer une répond par un refus. Pousser le code avant la migration ne casse donc rien.
- **Pas vérifiable en local** : le temps réel et les vrais mails. À voir sur la recette, puis en production.

## 7. Mise en place sur la recette, puis ta recette

### 7.1 Les deux migrations (faites le 24 décembre 2026, avec l'accord d'Alvin)
Appliquées par `apply_migration` : `v2_taches` (version `20261224085836`), puis `v2_rappels` (version `20261224085945`). Texte enregistré identique aux fichiers du dépôt (mêmes empreintes md5). Les fichiers gardent leur version locale jusqu'à la production. Secrets du sprint 3 inchangés ; aucun vrai mail ne part de la recette.

Constaté juste après :
- 46 modèles, aucune tâche créée ; clients, opérations, fil et notifications inchangés (168, 154, 192, 12 lignes) ; 33 dossiers ouverts à préparer ;
- cinq tâches planifiées actives, `taches` en temps réel ;
- essai annulé (rien gardé) : une opération passée d'Offre validée à Compromis crée 8 tâches, toutes attribuées ; un dossier déjà au compromis en prépare 8 ; aucune erreur notée.

### 7.2 Ta recette, point par point
Sur un client d'essai (« ESSAI Tâches »), retiré ensuite avec ton accord.

| | Ce que tu fais | Ce que tu dois voir |
|---|---|---|
| 1 | Une opération locative avec un prêt, créée en Offre validée, puis passée en Compromis | 8 tâches du compromis, chacune à la bonne personne ; Enzo prévenu une seule fois. La même en achat comptant : 6 |
| 2 | Compromis vers Travaux, puis retour en Compromis, puis Travaux | Les tâches de l'Acte et des Travaux la première fois, rien de plus ensuite |
| 3 | Saisir l'accord de prêt, puis le déplacer | « Collecter les 2 devis signés » prend sa date, puis la suit ; plus si tu as changé la date toi-même |
| 4 | Une opération d'achat-revente | Aucune tâche d'ameublement, et « Mettre le bien en vente » |
| 5 | Une limite de prêt dans 5 jours | Un rappel dans l'heure, puis à 2 jours ; plus rien une fois l'accord saisi |
| 6 | Laisser passer l'échéance d'une tâche | Une seule notification par jour |
| 7 | Ouvrir la page Notifications un matin de semaine | « Simulé ce matin à 7 h 30 », une seule fois ; « Voir celui d'aujourd'hui » en montre le contenu |
| 8 | « En faire une tâche » sur un commentaire | « Tâche créée pour … » dans le fil |

**Résultats du 24 décembre 2026.** Points 1 à 6 et 8 validés à l'écran et contrôlés en base. Point 7 : mail simulé à 10 h 30 le jour de la mise en place, puis à 7 h 30 le lendemain, une seule fois (4 mails simulés, 4 personnes sans rien à lire, aucun incident). Client d'essai retiré le 24 décembre avec l'accord d'Alvin : 168 clients et 154 opérations, comme avant.

Corrigé après la recette :
- **Aperçu du mail du matin** : le mail avait sa propre barre de défilement dans la fenêtre (cadre trop court de 2 px). Seule la fenêtre défile.
- **« Autre date »** reste toujours proposé sur une tâche qui a déjà une date.
- **Une date s'enregistre en quittant le champ, par Entrée, par OK ou en fermant**, plus pendant qu'on la compose : le fil gardait une ligne par étape de saisie, et les échéances suivaient chacune (`components/ui/saisie-date.tsx`, option `attendre` de `useBloc`).
- **« Projet supp. »** se coche d'office aussi quand le client est choisi dans la liste ; un choix fait à la main l'emporte.

Les points 5 à 7 se vérifient aussi en base ; je peux lancer le passage des rappels sans attendre l'heure.

Ensuite, chaque référent prépare ses dossiers ouverts depuis « Aujourd'hui ».

## 8. Production, quand tu le décides
Après les deux migrations du sprint 3 (`docs/v2/sprint-3/README.md`, section 6) : `v2_taches`, `v2_rappels`, puis `v2_regles_echeances`. Mêmes secrets.

## 9. Deux règles ajoutées après la recette (validées par Alvin le 24 décembre 2026)

Migration `v2_regles_echeances` (`supabase/migrations/20261224160000_v2_regles_echeances.sql`), appliquée sur la recette le 24 décembre 2026 (version `20261224185822`, texte identique au fichier) ; en production, après `v2_rappels`. Annulation : `annulation_regles_echeances` (`supabase/retour_arriere/README.md`, section 18), **la première de toutes**.

1. **Une échéance calculée par Studio ne tombe plus un week-end** : elle passe au lundi. Deux tâches se font avant une date, « Vérifier les finitions » (2 jours avant la fin des travaux) et « Organiser le ménage » (la veille de la livraison) : elles reviennent au vendredi, le lundi serait trop tard. Une échéance choisie par quelqu'un et les dates du dossier ne bougent pas. Les jours fériés ne sont pas pris en compte.
2. **Compromis prévu : le référent est prévenu 7 jours avant**, dans Studio et dans le mail du matin, tant que l'opération est en Offre validée. Un compromis déjà à moins de 7 jours prévient tout de suite.

Vérifié : banc complet 910 tests (dont `20_regles_echeances` : 20), migrations sur l'existant 81, reprise Notion 133, annulation et réapplication à l'identique, 0 échec.
