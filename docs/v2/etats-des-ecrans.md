# États des écrans : ce que l'application retrouve

Décembre 2026, retour d'Alvin : « les filtres ne restent pas quand je recharge la page, ni les sections que je déplie ou replie ; les pages reviennent à un état initial à chaque rechargement ».

## 1. Constat (8 décembre 2026)

Presque tout l'état des écrans vivait dans la mémoire de la page (`useState`) : un rechargement, un retour depuis une fiche ou un passage par le menu le remettait à zéro. Seuls la vue cartes/tableau, le tri des tableaux, les colonnes repliées des opérations et les réglages du Gantt étaient gardés, plus la vue des opérations dans l'adresse (`?vue=`), perdue en repassant par le menu.

Vérifié dans le navigateur sur la base de recette (script de recette `etats.js`, le même avant et après) :

| Vérification | Avant | Après |
|---|---|---|
| Opérations : onglet, ville, vue Liste au rechargement, au retour d'une opération, par le menu | perdus (vue gardée sauf par le menu) | gardés |
| Clients : recherche, panneau Critères ouvert | perdus | gardés |
| Fiches : recherche | perdue | gardée |
| Gantt : groupe replié, « Tout voir » | perdus | gardés |
| Position dans la liste des clients au retour (lien retour, bouton du navigateur) | remise en haut | retrouvée |
| Lien retour après un rechargement de la fiche | retombait sur la liste par défaut | revient à l'écran d'avant (`?vue=liste`) |
| Nouveau projet : saisie au rechargement | perdue, sans avertissement | reprise |

Défauts trouvés au passage et corrigés :

- **Nouveau projet, étape Scénarios** : le scénario choisi revenait silencieusement à la suggestion dès qu'on passait par une autre étape (le bloc était recréé), et c'est la suggestion qui partait en base.
- **Saisies de création** (nouveau projet, nouvelle opération) : aucun avertissement avant de quitter la page ; tout était perdu au rechargement, y compris quand le téléphone libère l'onglet en arrière-plan (prise de photo en visite).
- **Gantt** : « Tout voir » n'était jamais retrouvé (la valeur gardée était écartée à la relecture).

## 2. Règle

| Type d'état | Exemples | Où | Durée |
|---|---|---|---|
| Préférences d'affichage | vue cartes/tableau, vue Colonnes/Liste/Gantt, tri, colonnes repliées, groupes du Gantt repliés, réglages du Gantt, panneaux Critères et Compteurs ouverts, « Mes dossiers » ou « Toute l'équipe » dans « Aujourd'hui », ses listes dépliées (« Afficher les 6 autres », « Plus tard »), lots dépliés d'un immeuble, saisie en € ou en % | appareil (`localStorage`) | jusqu'à ce qu'on les change ; gardées à la déconnexion |
| Où l'on est, filtres | onglet des opérations (En cours, Terminées, Abandonnées), filtres des listes (puces, ville, référent, critères), derniers dossiers ouverts (ils portent des noms de clients) | appareil | jusqu'à ce qu'on les change ; effacés à la déconnexion et au changement de compte |
| Le temps de l'onglet | recherche tapée, « En retard » et « Dates à compléter », « Toutes / Non lues » des notifications, « Autres étapes » et tâches faites dépliées (par dossier), personne dépliée dans « Toute l'équipe », « Afficher plus », position dans une liste, onglet Fil/Infos d'une opération et d'un client (petit écran, le fil d'abord), période choisie du Gantt, chemin du lien retour | onglet (`sessionStorage`) | oubliés à la fermeture de l'onglet |
| Saisies non enregistrées | nouveau projet, modification d'un projet, nouvelle opération, nouveau client, commentaire, réponse à une mention | brouillon sur l'appareil | effacé à l'enregistrement, par « Repartir de zéro » ou « Annuler », à la déconnexion, après 7 jours |
| Éphémère | menus, fenêtres, feuilles d'action, panneau du Gantt ouvert, bulles, messages | jamais gardé | |

Chaque onglet travaille de son côté : un filtre changé dans un autre onglet ne bouge pas celui-ci ; la dernière modification sert à la prochaine ouverture. Un filtre retrouvé qui ne correspond plus à rien (ville sans opération, référent parti, type de bien disparu) est ignoré, jamais appliqué en silence. La liste des clients s'ouvre sur les actifs (depuis le 23 décembre 2026) : « Tous » se choisit, et se garde.

## 3. Mécanisme (importer, ne jamais recopier)

- `lib/hooks/etatGarde.ts` : `useEtatGarde(cle, defaut, { portee, valider })`, même usage que `useState`. Validations prêtes : `parmi`, `booleen`, `texte`, `nombrePositif`, `listeDe`. `defaut` et `valider` sont des constantes du module (ou mémorisés). `effacerEtatsDuCompte()` à la déconnexion, `verifierCompte(id)` quand le compte connecté est connu, `remettreListeAZero(ecran)` avant d'ouvrir une liste sur un filtre précis.
- `lib/hooks/brouillon.ts` : `lireBrouillon(cle, base)`, `useBrouillon(cle, valeurs, { modifie, base, photos })`, `effacerBrouillon(cle)`. Bandeau : `components/ui/bandeau-brouillon.tsx`.
- `lib/hooks/defilementGarde.ts` : `useDefilementGarde(cle, pret)` sur les listes et « Aujourd'hui ». Les retours de l'historique sont écoutés dès le chargement du module : posée plus tard, l'écoute passait après celle de Next, qui affiche alors déjà la page d'avant.

**Liste coupée** : `Deplier` et `libelleSuite` (`components/taches/LigneTache.tsx`), « Afficher les N autres » puis « Masquer » ; repliée, sa ligne reste à l'écran.

Clés : `capsul.pref.*` et les anciennes `capsul.vue-*`, `capsul.tri.*`, `capsul.colonnes-repliees`, `capsul.gantt` (préférences) ; `capsul.filtre.*` (filtres) ; `capsul.brouillon.*` (brouillons) ; en `sessionStorage`, `capsul.*`. Ajouter un état gardé : choisir sa ligne dans le tableau de la règle, puis son préfixe.

## 4. Limites connues

- **Photos d'un brouillon** : les fichiers ne sont pas gardés ; le bandeau dit combien sont à remettre, et la page avertit avant de se fermer tant que des photos ajoutées ne sont pas enregistrées. Les garder demanderait IndexedDB (à décider).
- **Brouillon de modification d'un projet** : écarté si la fiche a changé depuis (le simulateur enregistre aussi la fiche), pour ne jamais écraser une version plus récente.
- **Non gardés** : l'ajout d'une personne sur la fiche client (petit formulaire explicite), la fiche d'une ville (avertissement avant de quitter, pas de brouillon), « Voir plus » du fil d'activité.
- **Simulateur d'immeuble** : lots dépliés gardés par fiche, non vérifiés dans le navigateur (aucun immeuble sur la recette).
- Deux onglets « Nouveau projet » (ou « Nouveau client ») ouverts en même temps partagent le même brouillon : enregistrer dans l'un efface celui de l'autre.
- Filtres et préférences restent sur l'appareil : ils ne suivent pas d'un ordinateur à un téléphone.

## 5. Tests

Scripts Playwright de la recette locale (hors dépôt) : `etats.js` (19 vérifications, avant/après), `brouillons.js` (16 : brouillons, scénario, déconnexion), `mobile-etats.js` (4, téléphone). Non-régression : `tri-complet.js` (50), `tableaux.js` (10), `tri-filtres.js` (8), `retour.js` (5), `colonnes.js` (4), `gantt-900.js`, `gantt-etape.js`.
