# Reprise de l'interface, lot 2 : les deux fiches

État au 23 décembre 2026 : lancé par Alvin le même jour, sur les maquettes du diagnostic (« le fil au centre, les infos à droite, un seul bouton principal »). Écrit et vérifié sur une copie locale aux données inventées. Derrière `SUIVI_ACTIF`. Aucune migration, aucun droit changé.

## 1. Ce qui change

| | Avant | Maintenant |
|---|---|---|
| Fiche opération, à l'ouverture | Des formulaires ouverts, 41 champs et puces ; l'échéance dans un bloc plus bas | La frise des étapes avec leurs dates, puis la prochaine échéance (en rouge si elle est dépassée), la date suivante, le prix et les travaux |
| Boutons d'une opération | De sept à douze, sur plusieurs lignes | Un seul bouton principal. Autre étape, Standby, Abandonner, Rattacher et Écrire passent dans le menu « … » |
| Infos | Des champs toujours en saisie | En lecture, à droite du fil. Un clic sur une info la modifie sur place, comme dans les listes ; « Modifier » ouvre la section entière |
| Ce qui manque | Un champ vide parmi d'autres | Une action en or : « + Date de l'acte », « + Ajouter » |
| Fil d'activité | Dans une colonne étroite à droite de l'opération, tout en bas de la fiche client ; second onglet au téléphone | Au centre des deux fiches, visible dès l'ouverture ; premier onglet au téléphone |
| Fiche client | Les coordonnées en formulaire, les opérations tout en bas | Les opérations et le fil dès l'ouverture, les coordonnées en lecture à droite, le numéro s'appelle d'un appui |
| « Dossier à compléter » | Une phrase à lire | La liste de ce qui manque (« Il manque : + Téléphone + Budget »), chaque mot se remplit sur place |
| « Statut saisi : Libre », « Opération reprise de Notion » | Toujours affichés | Retirés : le premier se lit en modifiant le statut, le second dans le fil |
| Choix d'un client (nouvelle opération, rattachement, parrain) | Une liste déroulante de 169 lignes | On tape les premières lettres, au clavier comme au doigt |
| Largeur | 1 180 px pour l'opération, 880 px pour le client : la page sautait | La même (1 220 px) |

Mesures sur la même opération et le même client, à 1 440 px et sur téléphone (390 px) :

| | Ordinateur, avant → maintenant | Téléphone, avant → maintenant |
|---|---|---|
| Longueur de la fiche opération, en écrans | 4 → 1,8 | 6,3 → 2,4 |
| Longueur de la fiche client, en écrans | 5,1 → 2 | 7,6 → 2,6 |
| Opérations du client, distance du haut | 2 653 → 394 px | 3 567 → 246 px |
| Fil du client, en écrans depuis le haut | 3,6 → 0,6 | 5 → 0,5 |

## 2. Comment une fiche est faite

1. **En-tête** : retour, titre, client ou statut, ville, référent ou chargé. À droite : appeler, WhatsApp, menu « … », et le bouton principal d'une opération.
2. **L'essentiel** : la frise et le bandeau (opération), le bandeau seul (client). Sur téléphone, une barre de progression et l'échéance avec son bouton ; le reste du bandeau passe dans l'onglet Infos.
3. **Le fil au centre, les infos à droite** à partir de 1 120 px (seuil Tailwind `fiche:`, `app/globals.css`) ; en dessous, deux onglets, le fil d'abord.

**Bouton principal d'une opération**, selon son statut et les droits : « Passer à : … » (en cours), « Reprendre » (standby), « Rouvrir » (abandonnée), « Rejoindre l'opération » (lecture seule), rien pour une opération terminée.

## 3. Règles (importer, ne jamais recopier)

- **Ossature des deux fiches** : `components/suivi/fiche.tsx` (`EnTeteFiche`, `Bandeau`, `OngletsFiche`, `CorpsFiche`, `SectionInfos`, `LigneInfo`, `Ajouter`, `PanneauxInfos`, `SqueletteFiche`).
- **Règles sans écran**, testées : `lib/data/ficheOperation.ts` (frise, dates à suivre, dates du bandeau et de la colonne) et `lib/data/ficheClient.ts` (ce qui manque, ce que le client cherche, ordre de ses opérations).
- **Éditeurs** : `components/operations/editeurs.tsx` et `components/clients/editeurs.tsx`, les mêmes pour les listes et pour les fiches. Une info se modifie en fenêtre ancrée à partir de 640 px, dans une feuille en bas d'écran sur téléphone (`ChampModifiable`, prop `fiche`).
- **Choix d'un client** : `components/clients/ChoixClient.tsx`. **Appeler, WhatsApp, écrire** : `components/suivi/contact.tsx`. **Menu « … »** : `components/ui/menu.tsx`.
- **Une saisie ouverte reste à l'écran.** Tout s'enregistre au fil de la frappe : une info affichée seulement quand elle manque (ou seulement quand elle est renseignée) disparaîtrait après le premier enregistrement, avec sa fenêtre.
  - `useSaisieGardee()` garde l'info affichée jusqu'à la fermeture de sa fenêtre.
  - Les deux dates du bandeau sont figées pendant une saisie : la date qu'on tape peut devenir la prochaine échéance, et la fenêtre écrirait dans l'autre colonne.
  - Les panneaux sont tenus par la colonne, pas par le bouton qui les ouvre.
- **Or et gris** : l'or est réservé à ce qui manque et à ce qui est en cours. « Modifier » est en gris.
- **Rien n'est répété** : ce que l'en-tête ou le bandeau montrent n'est dans la colonne que sur téléphone.
- **Titre de l'onglet du navigateur** : la page le tient, la fiche le met à jour quand l'adresse ou le nom change (`onTitre`).

## 4. Écarts

Par rapport à la spécification (section 9, écrans 3 et 5) :

1. **Onglets du téléphone** : Fil (par défaut) et Infos. Tâches et Documents arrivent avec leurs sprints ; Tâches deviendra alors l'onglet par défaut.
2. **Deux colonnes à partir de 1 120 px**, au lieu de 1 024 : à côté du menu, le fil n'aurait gardé que 370 px environ.
3. **Canva, 3D et fiche liée** ne sont plus des boutons de l'en-tête : ils sont dans la colonne des infos. « Écrire » est dans le menu.

Par rapport aux maquettes :

4. **Dates prévues sur la frise**, sous les étapes à venir.
5. **« Financement obtenu »** se trouve sous la limite de prêt, dans la section Financement et dans le menu ; « Prêt obtenu » sur téléphone.
6. **« Il manque »** est au-dessus du bandeau du client ; sur téléphone, en tête de l'onglet Infos, avec le nombre sur l'onglet.
7. **Nom de l'opération dans le fil d'un client** : seulement s'il en a au moins deux.
8. **Saisie d'un commentaire** : une ligne au repos, elle s'ouvre quand on s'y place et ne se referme qu'une fois le commentaire publié. Son invite est la plus longue qui tient dans le champ (« Note d'appel ou commentaire, @ pour mentionner », sans la fin quand la place manque).

## 5. Drapeau éteint

L'application d'aujourd'hui ne change pas : 48 captures (8 écrans et les étapes du formulaire, à 390, 768, 1 100 et 1 440 px) comparées au pixel près avec la version précédente, aucune différence. Les écrans du suivi répondent 404.

## 6. Vérifications

- Tests : `test/operations.ts` (158, dont les règles des deux fiches), `test/suivi.ts` (143), `test/fil.ts` (61), `test/notifications.ts` (32), `test/gantt.ts` (78), `test/partenaires.ts` (36), `test/surfaces.ts` (37), moteur de calcul.
- Navigateur (Playwright, hors dépôt), sur une base locale aux données inventées (168 clients, 154 opérations, vrais droits de la base) : 106 vérifications des deux fiches (infos modifiées puis relues en base, actions d'étape et de statut, lecture seule, équipe, partenaires, liens, choix d'un client, brouillon, clavier, notification), 60 des listes et 14 du Gantt.
- Accessibilité (axe-core, WCAG 2.1 AA) : 46 états, fenêtres et menus ouverts compris, aucun défaut.
- Tailles : de 320 à 1 920 px, aucun débordement ni bouton coupé. Au doigt, 44 px de haut par ligne de l'onglet Infos (30 à 39 px au premier jet).

## 7. Reste à faire

- La recette d'Alvin sur la preview, avec les vraies données, sur ordinateur et sur un vrai téléphone.
- ~~Au sprint 4 : l'onglet Tâches~~ : fait, « À faire » au-dessus du fil, premier onglet en dessous de 1 120 px (`docs/v2/sprint-4/README.md`). Le bandeau ne montre pas les échéances des tâches : elles restent chez leur responsable.
