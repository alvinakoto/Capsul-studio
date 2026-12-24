# Reprise de l'interface

État au 23 décembre 2026 : diagnostic de l'interface après le sprint 3 (14 écrans, ordinateur et téléphone, sur une copie locale aux données inventées), trois lots proposés, tous lancés par Alvin le même jour. Derrière `SUIVI_ACTIF`. Aucune migration.

- **Lot 1, gestes et finitions** : ce document, à partir d'ici.
- **Lot 2, les deux fiches** : opération et client (frise des étapes, bandeau de chiffres, fil au centre, infos en lecture, un seul bouton principal). Écrit et vérifié : `lot-2-fiches.md`.
- **Lot 3, début du sprint 4** : « Aujourd'hui », recherche unique, derniers dossiers. Écrit et vérifié : `lot-3-aujourdhui.md`. Puis les tâches : `docs/v2/sprint-4/README.md`.

## 1. Ce qui change

| Écran | Avant | Maintenant |
|---|---|---|
| Arrivée | « Mes projets », vide pour la déco | Opérations (`app/page.tsx`, logo), puis « Aujourd'hui » depuis le lot 3 |
| Opérations | Tri par dernière modification, pas de recherche | Tri par échéance, recherche par adresse, client ou ville, filtres « En retard » et « Dates à compléter ». Sous 1 280 px, la liste est coupée en « En retard », « Dans les 30 jours », « Plus tard », « Sans échéance » |
| Opérations, ordinateur | Quatre lignes d'en-tête, colonnes de 210 px qui défilaient | Deux lignes, les six étapes tiennent à partir de 1 280 px |
| Opérations terminées | Compteurs toujours ouverts, 120 cartes d'un coup | Compteurs repliés (« Compteurs »), 30 cartes à la fois, date de fin sur la carte |
| Clients | Tous les clients, les dossiers finis d'abord | Les actifs (ni terminés, ni OFF), 30 à la fois |
| Clients, Opérations, Partenaires, Fiches | Un en-tête par écran | Le même partout (`components/ui/filtres.tsx`) : titre, recherche, une ligne de filtres |
| Téléphone | Le nom seul ouvrait la fiche ; un appui à côté ouvrait une modification | Toute la carte ouvre la fiche. Le crayon, toujours en bas à droite, ouvre le panneau de toutes les infos |
| Fil d'activité | Commentaires et événements au même poids | Commentaire : initiales, nom, texte. Événement : une ligne grise avec un pictogramme |
| Notifications | « @… », pas de filtre | « On vous attend » (mentions non lues) en tête, « Toutes / Non lues », noms affichés |
| Partout | « Projet » et « fiche » mélangés, un seul titre d'onglet, « 276000 », dates longues | « Fiche », titre avec l'adresse ou le client, « 276 000 », « il y a 20 min » (la date complète est au survol) |
| Couleurs et textes | « Nouveau » en blanc sur or (2,7:1), un quart du texte sous 12 px, deux jeux de couleurs d'étape | Contrastes d'au moins 4,5:1, 13 px au minimum sur les écrans du suivi (Gantt : 11 à 13 px ; fiches d'analyse : seules les classes partagées changent), une couleur par étape, celle du Gantt |

## 2. Règles (importer, ne jamais recopier)

- **Liste des opérations** : `lib/data/listeOperations.ts`. « En retard » : une de ses dates est dépassée, standby compris ; une tâche en retard reste chez son responsable (choix d'Alvin, sprint 4). « Dates à compléter » : les dates prévues que la feuille de l'étape demande (`jalon()`) et que personne n'a saisies ; la limite de prêt n'est plus demandée une fois le prêt accordé, ni pour un achat comptant.
- **Début des travaux** : à l'étape Acte authentique, il devient la prochaine échéance. La vue `operations_tableau` ne le donne pas : `listerTableau()` le lit à part, avec le mode de financement, pour les opérations ouvertes.
- **Nombre d'un filtre** : ce qu'il laisserait, les autres filtres gardés. Une recherche sans résultat dans l'onglet ou avec les filtres montre ce qu'elle trouve ailleurs (« Rien ici, mais une opération correspond »).
- **En-tête et filtres des listes** : `components/ui/filtres.tsx` (`EnteteListe`, `ChampRecherche`, `OngletsListe`, `Segments`, `RangeeFiltres`, `PuceListe`, `PuceDepliante`, `Resultats`, `AfficherPlus`). Entre 1 024 et 1 400 px, « Nouvelle opération » laisse sa place à la bascule de vue : le bouton « Nouveau » du menu suffit.
- **Mots** : `useMots()` (`components/layout/mots.ts`), « projet » drapeau éteint, « fiche » drapeau allumé.
- **Tailles et contrastes** : variables `--cs-t-*`, `--cs-mist`, `--cs-gold-ink`… redéfinies sous `:root[data-suivi]` (`app/globals.css`). Ne pas écrire de taille en dur dans une classe partagée.
- **Titres d'onglet** : `useTitrePage()`. **Dates** : `quand()` (`lib/utils/dates.ts`) et `<Quand>` (`components/ui/quand.tsx`). **Montants saisis** : `montantSaisi()` et `lireMontant()` (`lib/utils/format.ts`), champ `SaisieMontant`. **Initiales** : `<Initiales>`.
- **Barre d'une carte d'opération** (crayon, étape suivante) : à cheval sur le bord haut au survol, jamais sur une info. Posée dans le coin, elle couvrait la ville et recevait le clic à sa place.

## 3. Écarts à la spécification (section 9) et à la modification rapide

1. **Arrivée sur Opérations** en attendant « Aujourd'hui » (fait au lot 3).
2. **Carte d'opération** : le type de bien et la dernière activité ne sont plus sur la carte. Le type est dans le panneau du crayon et la fiche, la dernière activité dans la vue Liste.
3. **Tâches** (sprint 4) : sur la ligne de l'échéance, la colonne « Tâches » de la vue Liste est retirée.
4. **« Passer à »** devient une flèche dans la barre de la carte (ordinateur, tablette) ; sur téléphone, par la fiche ou le crayon.
5. **Téléphone** : la carte entière ouvre la fiche. Cela remplace la décision du 14 décembre 2026 (un appui sur une info ouvrait le panneau placé dessus).
6. **Notifications** : les mentions non lues passent avant les autres, même anciennes.

## 4. Drapeau éteint

L'application d'aujourd'hui ne change pas : 48 captures (8 écrans et les étapes du formulaire, à 390, 768, 1 100 et 1 440 px) comparées au pixel près avec la version précédente, aucune différence. Un seul ajout, invisible à la souris : « Aller au contenu », premier arrêt de la touche Tab.

## 5. Vérifications

- Tests : `test/operations.ts` (127), `test/suivi.ts` (143), `test/fil.ts` (61), `test/notifications.ts` (32), `test/gantt.ts` (78), `test/partenaires.ts` (36), `test/surfaces.ts` (37).
- Navigateur (Playwright, hors dépôt), 62 vérifications sur une base locale aux données inventées (168 clients, 154 opérations) : gestes au doigt et à la souris, recherche, filtres, états gardés, date complétée sur place, fil, notifications, montants, clavier.
- Accessibilité (axe-core, WCAG 2.1 AA et cibles de 24 px) : 15 écrans sur ordinateur, 13 sur téléphone, aucun défaut.
- Formulaires, simulateur, villes : aucun débordement ni étiquette coupée aux quatre largeurs.
- Gantt : poignées de 24 px, glisser, annuler, clavier et vue compacte (14 vérifications).
- Mesures : à 1 440 px, 28 opérations visibles sans défiler (9 avant). Sur téléphone, première carte à 27 % de l'écran pour les opérations (43 % avant), 23 % pour les clients (63 %) et les partenaires (65 %).

## 6. Reste à faire

- La recette d'Alvin sur la preview, avec les vraies données.
- Regarder deux personnes de l'équipe faire cinq gestes du quotidien (répondre à une mention, trouver un dossier en retard, commenter, retrouver l'opération d'un client, voir la date limite de prêt).
