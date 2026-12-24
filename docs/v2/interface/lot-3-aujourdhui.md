# Reprise de l'interface, lot 3 : « Aujourd'hui », la recherche et les derniers dossiers

État au 23 décembre 2026 : lancé par Alvin le même jour, sur les maquettes du diagnostic. Écrit et vérifié sur une copie locale aux données inventées. Derrière `SUIVI_ACTIF`. Aucune migration, aucun droit changé.

Le lot 3 ouvre le sprint 4. Il tient en deux temps : cette version légère d'« Aujourd'hui », sans les tâches ; puis les tâches, dont Alvin a validé le plan le même jour (`docs/v2/sprint-4/README.md`).

## 1. Ce qui change

| | Avant | Maintenant |
|---|---|---|
| Arrivée (connexion, logo) | La liste des opérations | « Aujourd'hui » : ce qui attend, avant tout le reste |
| Répondre à une mention | Notifications, ouvrir le dossier, trouver le message, écrire | « Répondre » à côté du message, sans quitter la page |
| Savoir ce qui est en retard | Opérations, puis le filtre « En retard » | Dès l'arrivée, avec le nombre dans le menu |
| Date oubliée | Ouvrir l'opération, puis « + Date de l'acte » | « + Date de l'acte » sur la page |
| Retrouver un dossier | Choisir d'abord le bon écran, puis chercher | « Rechercher » (⌘K ou Ctrl+K), un seul champ pour tout |
| Revenir au dossier de tout à l'heure | Le chercher à nouveau | « Récents », dans le menu et dans la recherche |
| Menu | « Notifications » en tête | « Aujourd'hui » en tête, avec sa pastille ; les notifications s'ouvrent depuis la page |
| Téléphone | Opérations, Clients, Nouveau, Fiches, Compte | Aujourd'hui, Opérations, Nouveau, Clients, Fiches ; le compte est derrière l'avatar |

## 2. La page « Aujourd'hui »

1. **On vous attend** : les mentions pas encore lues. « Répondre » ouvre la saisie sous le message, avec le nom de la personne déjà écrit ; la réponse part dans le fil du dossier. « Vu » retire la mention sans répondre. Ouvrir le message la retire aussi.
2. **En retard** : les échéances dépassées, la plus ancienne d'abord. Depuis le sprint 4, « À faire » (les tâches) passe avant, et les points 2 et 3 tiennent en un seul bloc, « Échéances ».
3. **Dans les 15 jours** : ce qui vient, aujourd'hui compris.
4. **Dates à compléter** : les dates que l'étape demande et que personne n'a saisies, à remplir sur place. Les cinq premières, puis « Afficher les autres ».
5. **Clients** (admins, vue de l'équipe) : sans chargé, à compléter ; chaque ligne ouvre l'écran Clients avec le bon filtre.

**Qui voit quoi.** Chacun voit les dossiers où il intervient. La déco voit en retard et à compléter ses dossiers en Décoration, et à venir ceux en Travaux aussi : ils arrivent chez elle. Le responsable travaux voit l'Acte et les Travaux. Le référent, et qui suit un dossier, voient tout.

**Admins** : « Mes dossiers » ou « Toute l'équipe ». Un admin qui ne suit pas de dossier arrive sur l'équipe ; le choix est gardé.

**Pastille du menu** : mentions non lues, plus mes dossiers en retard et, depuis le sprint 4, mes tâches en retard ou du jour. Elle se met à jour après chaque modification d'une opération, à chaque notification, au retour au premier plan et toutes les 5 minutes.

## 3. La recherche et les récents

- **Ce qui se cherche** : opérations (adresse, client, ville), clients (nom, personnes, mails, téléphones), fiches d'analyse (nom, adresse, ville, type), partenaires (nom, catégorie). Accents, casse et ordre des mots ignorés ; quatre chiffres suffisent pour un numéro, quel que soit son format.
- **L'ordre** : ce qui commence par les lettres tapées d'abord, puis les mots d'à côté (la ville, le client), puis le milieu d'un mot. Le type qui répond le mieux passe devant : un nom propose le client, une adresse l'opération. Les dossiers terminés viennent après les autres.
- **Cinq résultats par type**, puis « Afficher les 60 autres opérations », sur place.
- **Au clavier** : flèches, Entrée, Échap ; le champ garde le focus.
- **Récents** : opérations, clients et fiches ouverts en dernier (8 gardés). Le menu en montre 5, ou 3 sur un écran bas ; la recherche en montre 6 avant qu'on tape. Un dossier renommé suit, un dossier disparu quitte la liste. Gardés sur l'appareil, effacés à la déconnexion et au changement de compte.

## 4. Règles (importer, ne jamais recopier)

- **Règles sans écran**, testées par `test/aujourdhui.ts` : `lib/data/aujourdhui.ts` (dossiers du jour selon le rôle, texte de la pastille), `lib/data/rechercheGlobale.ts` (rang, groupes), `lib/data/recents.ts` (ordre, relecture).
- **Dossiers et pastille** : `useAttente()` (`components/layout/attente.tsx`), lu une fois pour toute l'application. La page et le menu disent donc toujours la même chose. Toute écriture d'une opération passe par `lib/supabase/operations.ts`, qui prévient (`surOperationsModifiees`).
- **Noter un dossier ouvert** : `useNoterRecent()` (`components/layout/recents.ts`), appelé par les trois pages de détail.
- **Date du jour à l'écran** : `useJour()` (`lib/hooks/jour.ts`). Ces pages sont construites d'avance : une date calculée au rendu serait celle de la construction.
- **Ouvrir une liste sur un filtre** : `remettreListeAZero()` (`lib/hooks/etatGarde.ts`) avant de poser le filtre, sinon un critère oublié cache une partie de ce qui vient d'être annoncé.
- **Panneau du compte et avatar** : `components/layout/PanneauCompte.tsx`.
- **Premier du mois** : « 1er janvier », par `lib/utils/dates.ts`.

## 5. Défauts corrigés au passage

- **Retour à une liste après une connexion** : la position n'était pas retrouvée tant que la page n'avait pas été rechargée. Next affiche la page d'avant pendant sa propre écoute du retour, et la nôtre, posée après la connexion, passait après. Elle est maintenant posée dès le chargement (`lib/hooks/defilementGarde.ts`). Vaut aussi pour l'application d'aujourd'hui. Vérifié sur 12 cas, trois fois chacun.
- **Bandeau rouge des admins** : « Voir le détail » se touchait sur 16 px de haut, 44 maintenant.
- **« aujourd'hui à 15 h 54 »** ne se coupe plus entre « à » et l'heure.

## 6. Écarts

Par rapport aux maquettes :

1. **« Dans les 15 jours »**, au lieu de « Cette semaine et la suivante » : quinze jours pleins, même un vendredi, dans les mêmes termes que « Dans les 30 jours » de la liste.
2. **« Dates à compléter »**, ajoutée : sur la recette, 21 des 33 opérations ouvertes n'ont pas la date que leur étape demande. Sans elle, la page aurait l'air vide alors qu'il manque l'essentiel.
3. **« Vu »**, ajouté : toutes les mentions n'appellent pas de réponse.
4. **Boutons sous le message** sur téléphone, pour lui laisser la largeur.
5. **Partenaires** compris dans la recherche.

Par rapport à la spécification (section 9) :

6. **Pas de cloche** : la pastille d'« Aujourd'hui » dit ce qui attend une action. Les autres notifications se lisent depuis la page (« 4 autres notifications ») et le panneau du compte.

## 7. Drapeau éteint

L'application d'aujourd'hui ne change pas : 48 captures (8 écrans et les étapes du formulaire, à 390, 768, 1 100 et 1 440 px) comparées au pixel près avec la version précédente, aucune différence. `/aujourdhui` et les autres écrans du suivi répondent 404. Seul effet, voulu : la position dans la liste des projets est retrouvée au retour, même juste après une connexion.

## 8. Vérifications

- Tests : `test/aujourdhui.ts` (49, nouveaux), et ceux des lots précédents, inchangés (`operations` 158, `suivi` 143, `gantt` 78, `fil` 61, `surfaces` 37, `partenaires` 36, `notifications` 32, moteur de calcul).
- Navigateur (Playwright, hors dépôt), sur une base locale aux données inventées (168 clients, 154 opérations, vrais droits de la base) : 74 vérifications de ce lot (arrivée, réponse publiée puis relue en base, « Vu », date saisie sur place, pastille égale à la page, mêmes nombres que les listes, déco, équipe, recherche au clavier et au doigt, récents, déconnexion, retour, pannes de lecture), 106 des deux fiches et 14 du Gantt. Sur les 60 des listes, trois vérifiaient l'ancienne page d'arrivée ; les 57 autres passent.
- Accessibilité (axe-core, WCAG 2.2 AA et bonnes pratiques) : 22 états, recherche et panneau du compte compris, aucun défaut.
- Tailles : 96 combinaisons de 320 à 1 920 px, aucun débordement ni bouton coupé. Au doigt, 44 px sur ces écrans, sauf la croix du bandeau rouge des admins (42 px).

## 9. Reste à faire

- La recette d'Alvin sur la preview, avec les vraies données, sur ordinateur et sur un vrai téléphone.
- Les tâches : `docs/v2/sprint-4/README.md`.
