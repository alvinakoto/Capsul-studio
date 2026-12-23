# Modification rapide des listes (Clients, Opérations)

État au 14 décembre 2026 : demandée par Alvin (« les infos que l'on voit depuis la vue doivent être modifiables rapidement, un peu comme sur Notion »), conception résumée à Alvin le même jour (feu vert, et « la même chose pour les opérations », panneau du bas validé sur téléphone), construite et vérifiée dans un navigateur sur une fausse base locale (section 6). Derrière `SUIVI_ACTIF`, comme les écrans concernés. Aucune migration.

**Mise à jour du 23 décembre 2026** (lot 1 de la reprise de l'interface, `docs/v2/interface/README.md`) : sur téléphone, toute la carte ouvre la fiche ; le panneau s'ouvre par le crayon seul, en haut et non plus sur une info. À partir de 640 px, rien ne change. Le lot 2 (`docs/v2/interface/lot-2-fiches.md`) reprend la même modification sur place dans les deux fiches, avec les mêmes éditeurs.

## En bref

- **Un clic sur une info la modifie sur place**, dans une petite fenêtre ancrée à l'info (à partir de 640 px). Sur téléphone, la carte entière ouvre la fiche et le crayon, toujours en bas à droite, ouvre le panneau de toutes les infos.
- **Le nom du client et l'adresse de l'opération ouvrent la fiche.** Un crayon à côté ouvre le panneau de toutes les infos de la carte, celles qui sont vides comprises. Un clic ailleurs sur une carte ou une ligne n'ouvre plus rien : c'était la cause des allers-retours.
- **Mêmes écritures, mêmes contrôles et mêmes messages que les fiches**, importés depuis le code des fiches (section 4). L'enregistrement est automatique (`useBloc`, 0,8 s) ; fermer la fenêtre enregistre d'abord ce qui reste, et une écriture refusée garde la fenêtre ouverte avec son message et « Échec de l'enregistrement, réessayer ».
- **Droits de la base** (option 2) : un élément que l'on ne peut pas modifier reste en texte, avec un cadenas qui dit pourquoi (et « Rejoindre l'opération pour la modifier » pour une opération).
- **L'étape garde sa feuille** (spécification, principe 2 : une seule saisie par événement réel, avec ses dates). Les autres actions d'étape et de statut sont celles de l'en-tête de la fiche.

## 1. Ce qui se modifie

| Écran | Info | Comment |
|---|---|---|
| Clients | Nom affiché | Panneau (crayon) ; contrôle `erreurNomClient` |
| Clients | Statut | Choix unique, la fenêtre se ferme après le choix. Statut déduit des opérations (Sous offre, Sous projet, Standby) : on modifie le statut saisi, l'aide le dit, la pastille reste celle des opérations |
| Clients | Personne principale (prénom, nom, téléphone, mail) | Champs de la fiche (`ChampsPersonne`), boutons Appeler, WhatsApp et Mail ; sans personne, « Ajouter » |
| Clients | Chargé | « M'attribuer », « Confier à un collègue » (action explicite, avertissement si l'on perd la main) |
| Clients | Budget, exploitations, villes | Critères de la fiche (`CriteresClient`) ; une cellule du tableau n'en montre que sa partie |
| Clients | Date de signature | Tableau et panneau ; contrôle `erreurDateSignature` |
| Clients | À compléter | « Marquer comme complété » |
| Opérations | Adresse | Panneau (crayon) ; contrôle `erreurAdresseOperation` |
| Opérations | Ville | Catalogue ou hors catalogue (`erreurVilleAutre`) |
| Opérations | Type de bien | Liste des types d'opération |
| Opérations | Étape et statut | Actions de la fiche (`BoutonsAvancement`) : Passer à, Autre étape, Standby, Reprendre, Abandonner, Rouvrir, Revenir à une étape. Sur ordinateur et tablette, une flèche « Passer à : … » dans la barre de la carte ouvre directement la feuille d'étape |
| Opérations | Référent | Choix de la fiche (`ChoixReferent`), réservé au référent en place et aux admins |
| Opérations | Dates à compléter | « Début des travaux », « Fin des travaux »… : la date manquante se saisit sur place |
| Opérations | Prochaine échéance | La date qui la porte (« Acte dans 12 j » : l'acte prévu). Limite de prêt : rappel de l'avenant, sans confirmation, comme sur la fiche |
| Opérations | Projet supp. | Oui ou non |
| Opérations | Motif d'abandon | Motifs saisis ; « Archivé dans Notion » se remplace mais ne se choisit pas |

Restent en lecture : tâches et dernière activité (calculées), date de clôture (posée par la base), client d'une opération (lien vers sa fiche ; le rattachement à un autre client reste une action d'admin sur la fiche).

## 2. Décisions

1. **Fenêtre ancrée à partir de 640 px, panneau du bas en dessous** (règles téléphone : feuilles en bas pour les actions). Le panneau réunit toutes les infos de la carte. Au départ, un appui sur une info l'ouvrait dessus ; depuis le lot 1, seul le crayon l'ouvre : 4 à 7 % de la carte ouvrait la fiche, et un appui à côté lançait une modification qui s'enregistre seule.
2. **Enregistrement automatique**, comme les fiches, plutôt que « Valider / Annuler ». Échap, Entrée dans un champ d'une ligne et un clic à côté ferment la fenêtre après avoir enregistré.
3. **Un élément qu'on modifie reste affiché** malgré les filtres, jusqu'à la fermeture de sa fenêtre ou de son panneau : sinon une saisie qui le fait sortir du filtre (ville, chargé) ferait disparaître la carte sous le curseur. Passé en lecture seule (client confié à un collègue), la fenêtre se ferme et l'élément suit les filtres.
4. **Crayon sur les lignes pleine largeur seulement** (lignes des cartes, cellules du tableau), posé au bout sans prendre de place. Sur un mot ou une pastille, le fond au survol suffit : un crayon invisible garde sa place et décalait le texte qui suit (« Épernay      · Martin D. »).
   Le crayon du titre est à côté du titre : il le suit sur une ligne, et se place en haut à droite d'un titre plus long. Posé en ligne après le dernier mot, il partait souvent seul à la ligne dans les colonnes étroites, et un gluon de mots (U+2060) n'empêche pas Chrome de couper avant lui.
   Les champs d'une personne passent sur une colonne quand la place manque (requête de conteneur, `ChampsPersonne.tsx`) : dans la fenêtre, le numéro était coupé (« 06 98 7 »).
5. **« Retour à la liste »** pour fermer le panneau, et pas « Terminé » : c'est aussi un statut de client.
6. **Rien de nouveau en base.** Les droits viennent de `peutModifierClient` (désormais avec les intervenants, comme `private.peut_modifier_client` ; la fiche client en tient compte aussi) et de `peutModifierOperation`, avec les chargés des clients (`chargesDesClients`) et les clients où l'on intervient (`clientsOuJInterviens`).

## 3. Où est le code

- `components/suivi/edition.tsx` : `ChampModifiable` (fenêtre ancrée ; sur une fiche au téléphone, feuille en bas d'écran), `PanneauModification` et `SectionPanneau` (panneau du bas), `TitreModifiable` (lien, crayon ou cadenas), `CrayonOuCadenas`, `LIEN_CARTE` et `COIN_CARTE` (carte sur téléphone), `EnteteEditeur`, `useFermetureApresChoix`. Styles `cs-modifiable` et `cs-fenetre` dans `app/globals.css`.
- `components/clients/editeurs.tsx` et `components/operations/editeurs.tsx` : les éditeurs, partagés par les listes et par les fiches.
- `components/clients/EditionClient.tsx` : panneau, carte et colonnes du tableau des clients.
- `components/operations/EditionOperation.tsx` : panneau, carte (`CarteOperationModifiable`) et colonnes du tableau des opérations.
- `components/ui/tableau.tsx` : `ouvrirAuClic={false}`, la ligne n'ouvre plus rien.
- `components/ui/message.tsx` : message flottant en bas d'écran, partagé avec la vue Gantt.

## 4. Partagé avec les fiches (importer, ne jamais recopier)

- Les éditeurs eux-mêmes (section 3), et `components/clients/saisiesClient.tsx` dont ils se servent : `usePersonneEnregistree`, `AjoutPersonne`, `useCriteresEnregistres`, `ChoixCharge`.
- `ChoixReferent` (`EquipeOperation.tsx`). `BoutonsAvancement.tsx` ne sert plus qu'aux listes : la fiche a un seul bouton principal et un menu, avec les mêmes conditions.
- Contrôles dans `lib/supabase/clients.ts` (`erreurNomClient`, `erreurDateSignature`) et `lib/supabase/operations.ts` (`erreurAdresseOperation`, `erreurVilleAutre`), utilisés par les éditeurs. `prochaineEcheance` rend aussi la colonne de l'échéance (`cle`), `fusionnerColonnes` reporte une écriture dans la ligne affichée en attendant la relecture.

## 5. Tests

- `npx tsx test/operations.ts` (158 vérifications, dont les contrôles, la colonne de chaque échéance, le report des colonnes et les règles de la liste) et `npx tsx test/suivi.ts` (143, dont le nom, la date de signature et les droits d'un intervenant).
- Navigateur (Playwright, hors dépôt), sur une fausse base locale qui imite l'authentification et PostgREST avec des données fictives, sans toucher la recette : 27 vérifications sur l'écran Clients, 25 sur Opérations, 13 de non-régression des fiches et du Gantt, plus une écriture refusée (fenêtre ouverte, message, réessai) et un client confié qui quitte « Mes clients ». Aucune erreur dans la console.
- Largeur des tableaux : aucun défilement à 1 280 et 1 440 px ; à 1 024 px, le défilement dans la carte existait déjà (160 et 190 px avant, 169 et 190 px après).

## 6. Reste à faire

- Recette d'Alvin sur la preview, avec les vraies données de la recette, sur ordinateur et sur téléphone.
