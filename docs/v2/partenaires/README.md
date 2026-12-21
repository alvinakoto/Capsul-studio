# Écran Partenaires

Où en est l'écran au 21 décembre 2026 :

- **Demande d'Alvin, 14 décembre 2026.** Un écran pour créer et modifier facilement les partenaires. Jusqu'ici, on ne pouvait les créer que depuis l'origine d'un client. Alvin voulait aussi les associer en lot aux opérations, terminées comprises, en vue d'un tableau de bord récapitulatif.
- **Plan validé par Alvin le 21 décembre**, avec les choix par défaut proposés.
- **Construit et vérifié** dans un navigateur, sur une fausse base locale (section 6).
- **Derrière `SUIVI_ACTIF`**, comme les autres écrans du suivi.
- **Aucune migration.** Les tables `partenaires` et `operation_partenaires`, leurs droits et l'événement du fil existent depuis le sprint 1 (`v2_squelette`) et le sprint 2 (`v2_operations`).

## En bref

- **Menu Partenaires**, juste après Villes. Sur téléphone, il est dans le panneau Compte, comme Villes.
- **Liste** en cartes ou en tableau, avec une recherche par nom et un filtre par catégorie. Les partenaires désactivés sont masqués par défaut. Un bouton « Nouveau partenaire » ouvre la page du partenaire créé.
- **Page d'un partenaire**, avec quatre blocs :
  - ses infos, enregistrées seules : nom, catégories, lien vers la convention, notes, et un bouton pour le désactiver ou le réactiver ;
  - un récapitulatif chiffré ;
  - ses opérations ;
  - les clients qu'il a apportés.
- **Association en lot** à des opérations, terminées comprises. Le rôle est proposé d'après la catégorie du partenaire.
- **Apporteur en lot**, pour un CGP ou une entreprise qui recommande : sur les clients cochés, l'origine devient « Partenaire », avec ce partenaire comme apporteur.

## 1. La liste (`/partenaires`)

- **Une carte par partenaire.** Elle affiche :
  - le nom, avec la mention « Désactivé » s'il y a lieu ;
  - les catégories ;
  - « N opérations · M en cours » ;
  - « N clients apportés » ;
  - « Commissions : X € ».
- **Le tableau** a les colonnes Partenaire, Catégories, Opérations, En cours, Terminées, Clients apportés et Commissions. Le tri se fait par l'en-tête, comme les autres tableaux (`components/ui/tableau.tsx`).
- **Les filtres** (catégorie, « Désactivés compris ») et le choix de vue sont gardés sur l'appareil. La recherche est gardée pour l'onglet (`useEtatGarde`, voir `docs/v2/etats-des-ecrans.md`).

## 2. La page d'un partenaire (`/partenaires/[id]`)

**Infos.** Elles s'enregistrent seules, 0,8 s après la saisie, avec le même mécanisme que les blocs des fiches (`useBloc`).

| Champ | Règle |
|---|---|
| Nom | 2 à 120 caractères. Il est unique à la casse et aux espaces près, et la base refuse un doublon. |
| Catégories | Courtier, CGP, entreprise qui recommande, entreprise de travaux, assurance, expert-comptable, gestion locative, agence, ameublement, autre. |
| Lien vers la convention | Facultatif. Il doit commencer par `https://`. Un lien valide affiche un bouton « Ouvrir ». Les conventions restent dans Microsoft 365, Studio ne garde que le lien. |
| Notes | Facultatives, 2 000 caractères au plus. |

On désactive un partenaire, on ne le supprime pas, et la base refuse la suppression. Un partenaire désactivé :

- n'est plus proposé dans l'origine d'un client ni dans le bloc Équipe d'une opération ;
- reste visible là où il est déjà associé.

**Récapitulatif.** Il est calculé à l'affichage par `recapitulatif()` dans `lib/data/partenaires.ts`, à partir des opérations que l'on voit.

| Tuile | Calcul |
|---|---|
| Opérations | Nombre d'opérations associées, en cours (standby compris), terminées et abandonnées, puis le nombre par rôle. |
| Clients apportés | Clients dont il est l'apporteur, et nombre d'opérations de ces clients. |
| Commissions reçues | Somme des commissions de courtage des opérations où il est **courtier**. |
| Montant des prêts | Somme des montants de prêt des mêmes opérations. |
| Rétro-commissions | Somme des rétro-commissions des opérations où il est **entreprise de travaux**. |

Sous chaque montant, une ligne dit combien d'opérations le renseignent, par exemple « Renseigné sur 1 opération sur 3 ». Un total partiel ne passe ainsi pas pour un total complet.

**Opérations.** C'est la liste de ses opérations, avec son rôle sur chacune. On retire une association avec le bouton « Retirer », réservé à ceux qui peuvent modifier l'opération. Le bouton « Associer à des opérations » ouvre l'association en lot.

**Clients apportés.** Le bloc s'affiche pour un CGP, pour une entreprise qui recommande, ou dès qu'un partenaire a apporté un client. Le bouton « Indiquer comme apporteur » ouvre l'apporteur en lot.

## 3. Les associations en lot

### Partenaire et opérations

Une feuille large (`FeuilleContenu large`) s'ouvre, sur toute la largeur en bas d'écran sur téléphone. On y trouve :

- **Le rôle sur ces opérations.** Il est proposé d'après la première catégorie qui a un rôle (`roleParDefaut`) : courtier, assurance emprunteur, entreprise de travaux, gestion locative, expert-comptable ou agence, sinon « Autre ». Il reste modifiable.
- **Des filtres :** statut (Toutes, En cours avec standby compris, Terminées, Abandonnées), recherche par adresse ou client, ville, référent, année. L'année est celle de la clôture, ou celle de la création pour une opération en cours.
- **« Tout cocher (N) »**, qui coche les opérations affichées que l'on peut associer.
- **Les opérations déjà associées avec ce rôle**, cochées, grisées et marquées « Déjà associé ».
- **Les opérations que l'on ne peut pas modifier**, avec un cadenas et une bulle qui dit pourquoi. Seuls le chargé du client, les intervenants de ses opérations et les admins peuvent les modifier : c'est l'option 2 des droits.

« Associer N opérations » envoie une seule écriture, qui ignore les associations déjà présentes. Si la base refuse une des lignes, rien n'est écrit et le message le dit (« Décochez celles qui portent un cadenas »). Chaque association écrit « partenaire ajouté » dans le fil de l'opération, même terminée. C'est le trigger de la base qui l'écrit, sauf pendant la reprise.

### Partenaire apporteur de clients

C'est la même feuille. Par défaut, seuls les clients d'origine inconnue sont affichés : ce sont ceux de la reprise Notion, dont l'origine reste à préciser. « Toutes les origines » montre les autres. Si un client coché a déjà une origine, un avertissement prévient qu'elle sera remplacée.

L'écriture donne aux clients cochés :

- l'origine « Partenaire » ;
- ce partenaire comme apporteur ;
- plus de client parrain.

La précision de l'origine est gardée. Si la base saute des clients, faute de droits, le message donne le nombre de clients vraiment indiqués.

## 4. Décisions

1. **Rien de nouveau en base.** Les droits, les contraintes et l'événement du fil existaient déjà. Les droits à l'écran viennent de `peutModifierOperation` et `peutModifierClient`, les mêmes que pour la modification rapide.
2. **Contacts des partenaires : pas maintenant.** Ils viendront en phase 3, avec les commissions et les tableaux de bord par rôle. Le récapitulatif de la page est un premier pas vers ce tableau de bord.
3. **L'association réelle se fera en production, après la bascule de la v2.** La reprise Notion n'importe aucun partenaire. Il faut d'abord créer les 5 partenaires dans l'application, puis les associer en lot. Les noms des 2 CGP et de l'agence de gestion locative sont à fournir.
4. **La fenêtre « Ajouter un partenaire » est partagée** entre l'origine d'un client et la liste des partenaires (`components/partenaires/AjoutPartenaire.tsx`). Il ne faut jamais la recopier.
5. **Les puces de filtre sont partagées** entre Clients, Opérations et Partenaires : `Filtre` et `Nombre`, dans `components/ui/filtres.tsx`.

## 5. Où est le code

- `app/partenaires/page.tsx` : la liste.
- `app/partenaires/[id]/page.tsx` : le chargement de la page d'un partenaire.
- `components/partenaires/FichePartenaire.tsx` : les blocs Infos, Récapitulatif, Opérations et Clients apportés.
- `components/partenaires/AssociationEnLot.tsx` : `AssociationOperations` et `ApporteurClients`.
- `components/partenaires/AjoutPartenaire.tsx` : `AjoutPartenaire` et `ChoixCategories`.
- `lib/data/partenaires.ts` : les règles sans base (rôle proposé, contrôles de saisie, récapitulatif).
- `lib/supabase/partenaires.ts` : les lectures, les écritures et les messages d'erreur. `indiquerApporteur()` est dans `lib/supabase/clients.ts`.
- `components/operations/EquipeOperation.tsx` : le nom d'un partenaire mène à sa page, et l'aide du bloc vide renvoie à l'écran Partenaires.

## 6. Tests

- **`npx tsx test/partenaires.ts`** : 36 vérifications. Catégories et rôles identiques aux contraintes de `v2_squelette`, limites, lien en `https://`, rôle proposé, récapitulatif.
- **Navigateur, sur une fausse base locale** : 41 vérifications. Elles couvrent :
  - le menu, la liste, les filtres, la recherche, le tableau et son tri ;
  - le doublon refusé, puis la création ;
  - l'enregistrement seul du lien et des notes, et le lien invalide ;
  - le récapitulatif ;
  - l'association en lot : rôle proposé, « Déjà associé », cadenas, une seule écriture ;
  - le retrait d'une association, la désactivation et la réactivation ;
  - l'apporteur en lot ;
  - le lien depuis une opération ;
  - le téléphone : pas de défilement horizontal, menu dans le panneau Compte, feuille d'association.
- **Non-régression** des écrans touchés :
  - Clients, 27 vérifications ;
  - Opérations, 25 ;
  - Fiches, 13 ;
  - « Confier » et écriture refusée ;
  - « Ajouter un partenaire » depuis l'origine d'un client, 6 ;
  - `test/operations.ts` (110) et `test/suivi.ts` (138).
