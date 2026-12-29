# Sprint 5 de la v2 : documents, fichiers de Notion, mails

Pour Alvin. Plan validé le 28 décembre 2026, avec ses cinq réponses (section 1). Spécification : `docs/v2/phase-1.md`, sections 2.5, 5, 7, 8, 10 et 11.

| Étape | État |
|---|---|
| **1. Documents** : migration `v2_documents`, écrans, fiche gardée en PDF | écrite et vérifiée le 28 décembre, sur une copie locale aux données inventées, avec le vrai service de stockage de Supabase ; migration sur la recette le même jour ; **recette d'Alvin faite le 29 décembre 2026** ; essais 3, 4 et 7 vérifiés en local seulement (section 7.2) |
| **2. Les 300 fichiers de Notion**, puis la répétition complète de la bascule sur une base jetable | scripts écrits et répétés en local le 29 décembre 2026, avec des données inventées (section 9) ; restent les vrais fichiers sur la recette, puis la répétition, avec ton accord |
| **3. Mails Outlook** depuis Studio | à faire ; la bascule n'attend pas cette étape |

## 1. Les cinq choix (validés)

| | Réponse | Pourquoi |
|---|---|---|
| **Ordre** | Documents, puis fichiers de Notion et répétition, puis mails | La bascule ne dépend pas d'un réglage Microsoft ; en attendant, « Écrire un mail » ouvre Outlook comme aujourd'hui |
| **Supprimer un document** | Une corbeille de 30 jours | Les sauvegardes de Supabase ne contiennent pas les fichiers |
| **Taille d'un fichier** | 50 Mo | Deux fichiers de Notion dépassent les 25 Mo prévus |
| **Fiche jointe à un mail** | Une version allégée, faite par Studio (étape 3) | Microsoft limite une pièce jointe simple à 3 Mo ; mesuré : 8,94 Mo deviennent 1,24 Mo dans le pire cas |
| **Photos dans le fil** | Plus tard | 6 images dans Notion ; le reste passe par WhatsApp |

## 2. Étape 1 : ce que l'équipe voit

**La carte « Documents »**, en haut de la colonne de droite d'une opération ou d'un client ; un onglet « Documents » sur téléphone.
- Un appui sur le nom ouvre le document dans un nouvel onglet. Un Word ou un Excel se télécharge.
- Le menu « … » : télécharger, renommer et ranger, supprimer. Supprimé, « Annuler » reste à côté quelques secondes, puis le document attend 30 jours dans la corbeille, au bas de la carte.
- Sur une opération, « Du client » montre ce qui vaut pour tous ses projets (fiche de renseignements). Sur un client, « De ses opérations » compte les documents de chacune et y mène.

**Ajouter**, de trois façons : « + Ajouter », des fichiers déposés n'importe où sur la page, ou « + Ajouter un devis » sur une tâche qui se termine par un document.
- L'envoi part tout de suite, pendant qu'on dit ce que c'est. Le type est deviné d'après le nom (« Devis rénovation signé.pdf ») ; quand rien ne l'indique, la question est posée, Studio ne devine jamais en silence. Plusieurs photos sans nom : « Idem pour les 4 autres ».
- « IMG_1234.jpg » ou « scan0012.pdf » prennent le nom de leur type : « Devis.jpg », puis « Devis 2.jpg ».
- Les photos d'iPhone (HEIC) sont converties et réduites, comme pour les fiches.
- Rien n'est au dossier avant « Ajouter ». Fermer la fenêtre abandonne l'envoi, sans trace.
- Réseau coupé : un second essai tout seul, puis un bouton « Réessayer ». Un fichier refusé garde la fenêtre ouverte, avec la raison ; les autres sont déjà au dossier.
- Depuis une tâche : la fenêtre propose de la cocher. D'office quand le document la termine (offre signée, offre contresignée, devis travaux, devis ameublement) ; à la main pour les trois autres (fiche de renseignements, projet de compromis, les 2 devis signés).

**Confidentiel.** La fiche de renseignements et les pièces de financement ne sont vues que par le chargé du client, le référent et les admins. Un cadenas le dit, et la fenêtre l'annonce avant l'ajout. Quelqu'un d'autre peut en déposer une : il est prévenu qu'il ne la verra plus. Une pièce d'identité est signalée : elles ne se gardent pas dans Studio.

**Le fil** dit « Devis ajouté : Devis rénovation signé.pdf », en lien. Plusieurs documents ajoutés ensemble tiennent en une ligne. Personne n'est notifié.

**« Garder la fiche en PDF ».** Au passage en Compromis, une case déjà cochée range la fiche d'analyse dans les documents, telle qu'elle est ce jour-là. Aussi à tout moment, sous « Fiche d'analyse » dans les infos de l'opération.

## 3. La base : `v2_documents`

Fichier : `supabase/migrations/20261228150000_v2_documents.sql`. Annulation : `annulation_documents` (`supabase/retour_arriere/README.md`, section 20), avant `annulation_fil_notifications`.

- **Qui peut quoi** : toute l'équipe active lit et dépose, même sur un dossier où elle n'intervient pas ; un document se renomme, se range et se supprime par son auteur ou par qui peut modifier le client. Personne n'efface une ligne.
- **Confidentialité** imposée par la base, quel que soit le chemin d'écriture, jusque dans le stockage. Rendre visible une pièce confidentielle : son auteur et les admins.
- **On ne s'ouvre pas soi-même les pièces d'un client.** Se nommer référent d'une opération chez le client d'un collègue est refusé (`referent_reserve`, dans `private.operations_avant`) : ce collègue ou un admin le fait. Sans changement pour un client sans chargé actif, ou quand on suit déjà l'une de ses opérations.
- **Dépôt en trois temps** : la ligne, visible de son auteur seulement ; le fichier, du navigateur au stockage ; `confirmer_document`, qui vérifie qu'il est arrivé. Rejouée parce que sa réponse s'est perdue, la confirmation applique le nom et le type corrigés entre-temps. Un envoi abandonné s'efface après 24 heures.
- **Le fil ne porte jamais le nom d'un document**, seulement son type et son identifiant. L'écran lit le nom avec les droits de la personne : rien à effacer si le document devient confidentiel. Une suppression annulée aussitôt y laisse deux événements, que l'écran ne montre pas : ils préviennent les collègues qui ont la page ouverte.
- **Effacement définitif** : après 30 jours, un document à la corbeille ne se voit ni ne se rétablit plus. La nuit, `capsul-menage` appelle `/api/cron/menage`, qui retire les fichiers par le service de stockage, puis les lignes. Un fichier qui résiste se voit dans le bandeau rouge des admins.

## 4. Côté code (importer, ne jamais recopier)

- **Règles sans écran** : `lib/data/documents.ts` (types, type deviné, formats, noms, corbeille, textes du fil, tâches qui attendent un document). Tests : `test/documents.ts`, qui compare aussi ces règles à la migration.
- **Lectures et écritures** : `lib/supabase/documents.ts`. La carte et le fil se relisent après chaque écriture (`surDocumentsModifies`).
- **Envoi** : `lib/hooks/envois.ts` (trois à la fois, second essai, conversion une par une), sans React ni réseau.
- **Fenêtre d'ajout** : `useAjoutDocuments()` (`components/documents/AjoutDocuments.tsx`), ouverte de partout, comme `useNouvelleTache()`. `useGarderFiche()` au même endroit.
- **Lecture d'un document** : `/documents/<id>` (`app/documents/[id]/route.ts`), toujours en balise `<a>` : `<Link>` chargerait le fichier d'avance.
- **Fiche en PDF** : `genererFichePdf()` (`lib/pdf/genererFiche.ts`), sortie telle quelle de sa route ; `deposerPdf()` (`lib/serveur/deposerDocument.ts`) range un PDF fait par Studio.
- **Listes tenues à jour** : `useRelecture()` (`lib/hooks/relecture.ts`), partagé par les tâches et les documents. Une ligne qui va partir d'elle-même (tâche cochée, document supprimé) attend que la souris et le clavier aient quitté la liste : `useGardeListe()` (`lib/hooks/gardeListe.ts`).
- **Serveurs à Francfort** (`vercel.json`), à côté de la base, au lieu de Washington.

## 5. À valider : six écarts à la spécification, et une règle

1. **L'adresse d'un document** (`/documents/<id>`) revérifie les droits à chaque ouverture et relaie le fichier, au lieu de donner un lien de 60 secondes : l'onglet se recharge, et l'adresse copiée ne sert à rien à qui n'a pas de compte ni de droit.
2. **La personne qui a ajouté un document peut le rendre visible**, comme les admins : elle pourrait de toute façon le redéposer.
3. **La fiche de renseignements est toujours rangée au client**, même ajoutée depuis une opération.
4. **« Garder la fiche en PDF » est coché d'office** au passage en Compromis, au lieu d'un bouton à penser à cliquer.
5. **« + Ajouter un devis » sur sept tâches**, avec la tâche cochée au passage : pas dans la spécification.
6. **Un nom donné aux fichiers qui n'en ont pas** (« IMG_1234.jpg »), et une pièce d'identité signalée : pas dans la spécification non plus.
7. **Se nommer soi-même référent chez le client d'un collègue : refusé.** La spécification le voulait (« un droit qu'on ne peut pas s'accorder soi-même »), la base ne l'empêchait pas encore. Concrètement, quand Quentin prend le deuxième projet d'un client d'Eloïse, Eloïse, Lucas ou Alvin le nomme référent.

## 6. Les vérifications

```bash
bash test/rls/lancer.sh               # banc complet : 1030 tests, 0 échec (22_documents : 118)
bash test/rls/essai_sur_existant.sh   # 81 vérifications, 0 échec
npx tsx test/documents.ts             # 115 : types devinés, noms, envois, coupures, ménage, mêmes règles qu'en base
```

- **Les autres tests**, tous au vert : opérations 163, suivi 143, reprise Notion 133 (avec ses deux bases), Gantt 78, fil 68, « Aujourd'hui » 52, notifications 37, surfaces 37, partenaires 36, mail du matin 36, tâches 35, moteur de calcul.
- **Vrai service de stockage** (image `supabase/storage-api`, en local) : envoi, refus, lecture par morceaux, ménage de nuit de bout en bout (401 sans le secret ; fichiers et lignes effacés ; aucune ligne sans fichier).
- **Navigateur** (ordinateur et téléphone, base locale aux données inventées, vrais droits) : 24 scénarios, 117 contrôles, dont un envoi coupé deux fois, des fichiers refusés, un fichier déposé pendant l'envoi, une fenêtre laissée ouverte plus de 24 heures, une base qui ne répond plus, la déco qui ne voit pas une pièce de financement, un lien ouvert sans session. Ceux des sprints précédents rejoués, sans régression.
- **Relecture indépendante** du code et de la base : dix défauts trouvés, vérifiés, corrigés, puis rejoués un par un. Le plus grave : un collègue pouvait se nommer référent et lire les pièces confidentielles du client (section 3).
- **Droits par l'API directe**, sans passer par l'écran : une pièce confidentielle ne se lit ni par sa ligne, ni par son fichier, ni par un lien signé, ni dans la liste du stockage ; un fichier ne se remplace pas et ne se supprime pas.
- **Fiche gardée en PDF** : même taille et mêmes pages que le téléchargement.
- **Accessibilité** (axe-core, WCAG 2.2 AA) : 22 états, aucun défaut des règles WCAG. **Tailles** : 36 combinaisons de 320 à 1 920 px, aucun débordement.
- **Drapeau éteint** : 48 captures comparées au pixel près, aucune différence ; `/documents/…` répond 404.
- **Nouveau code sur la recette d'avant la migration** : les fiches s'ouvrent comme avant ; la carte dit « Les documents ne se chargent pas ».
- **Annulation** : section 20 du mode d'emploi.
- **Pas vérifiable en local** : une vraie photo HEIC, un gros fichier depuis la 4G, le temps réel. C'est dans ta recette.

## 7. Mise en place sur la recette, puis ta recette

### 7.1 La migration
Appliquée sur la recette le 28 décembre 2026, avec ton accord (version `20261228162617`, texte identique au fichier), avant de pousser le code. Rien d'autre à régler : le stockage privé est créé par la migration, et la route du ménage utilise les secrets du sprint 3.

### 7.2 Ta recette, point par point
Faite le 29 décembre 2026, validée par Alvin. Les essais 3 (offre depuis une tâche), 4 (pièce confidentielle vue avec le compte d'Enzo) et 7 (fiche gardée en PDF) n'ont pas laissé de trace dans la base de recette : ils ne sont vérifiés qu'en local, et seront revus à la répétition générale. La tâche de l'essai 3 est à l'étape Sous offre. Une demande, traitée le même jour : créer le client depuis « Nouvelle opération » quand il n'existe pas encore (nom déjà rempli, puis retour à l'opération, saisie gardée).

Sur une opération d'essai, retirée ensuite avec ton accord.

| | Ce que tu fais | Ce que tu dois voir |
|---|---|---|
| 1 | Sur l'ordinateur, déposer 3 fichiers sur la page d'une opération | « Déposez pour ajouter au dossier », puis la fenêtre ; les types devinés, ou demandés |
| 2 | Depuis l'iPhone, onglet « Documents », une photo prise sur place puis un PDF d'au moins 10 Mo | Les deux s'ouvrent sur l'ordinateur |
| 3 | « + Ajouter une offre » sur la tâche « Déposer l'offre signée par le client » | La tâche se coche, le fil dit « Offre ajoutée : … » |
| 4 | Ajouter un accord de prêt, puis ouvrir la même opération avec le compte d'Enzo | Un cadenas chez toi ; Enzo ne voit pas le document, et son adresse collée chez lui dit « Document introuvable » |
| 5 | Supprimer un document, « Annuler », le supprimer de nouveau, puis le rétablir depuis la corbeille | Il revient à sa place |
| 6 | Couper le wifi pendant l'envoi d'un gros fichier | « Envoi interrompu », puis « Réessayer » ; ou il repart tout seul quand le réseau revient |
| 7 | Passer en Compromis une opération qui a une fiche d'analyse | « Fiche … .pdf » dans les documents, identique au téléchargement |

## 8. Production, quand tu le décides

`v2_documents` après les migrations des sprints 3 et 4. Aucun secret de plus : la route du ménage utilise ceux du sprint 3.

La copie de la recette vers la production emporte les documents et leurs fichiers depuis l'étape 2 (section 9).

## 9. Étape 2 : les fichiers de Notion et la bascule

### 9.1 Ce qui est prêt
- **`fichiers.ts`** : télécharge les fichiers de Notion et les range dans les documents de la recette.
- **`copier-vers-production.ts`** : la copie du jour J emporte maintenant les documents, lignes et fichiers.
- **`retirer-copie.ts`** : défait une copie ratée, tant que personne ne s'est servi du suivi en production.
- **`sauvegarder-documents.ts`** : la sauvegarde mensuelle, car celles de Supabase ne contiennent pas les fichiers. Elle signale aussi un fichier perdu dans Studio.
- **Le guide de la bascule** : `docs/v2/bascule.md`, dans l'ordre, avec qui fait quoi.

Aucune migration. Un seul changement dans l'application : tant que le suivi est éteint, aucun mail rapide ne part. Après un retour en arrière, leurs liens ne mèneraient nulle part. Le détail de chaque script : `scripts/reprise-notion/README.md`.

### 9.2 Où va chaque fichier

| Dans Notion | Dans Studio | Qui le voit |
|---|---|---|
| « Devis validés » (234) | Documents de l'opération : devis, ou facture, plan, compromis quand son nom le dit (une cinquantaine de factures) | toute l'équipe, sauf une pièce de financement |
| « Fiche projet » (35) | Documents de l'opération, type « Fiche projet » | toute l'équipe |
| « Fiche de renseignements » (31) | Documents du client | son chargé, ses référents et les admins |

- Il garde son nom. « scan0012.pdf » devient « Devis.pdf » ; deux fichiers différents du même dossier ne portent jamais le même nom.
- Un nom de pièce confidentielle (offre de prêt, avis d'imposition…) l'emporte dans toutes les colonnes : le document reste réservé. Aucun fichier n'est dans ce cas dans la dernière lecture.
- Une colonne de fichiers ajoutée ou renommée dans Notion arrête tout : il faut d'abord dire qui la voit.
- Le même fichier mis deux fois sur la même page (5 cas) est rangé une seule fois : 300 fichiers, 295 documents.
- À l'écran : « Devis · reprise de Notion », sans auteur. Rien dans le fil, aucune notification.
- Relancer ne crée aucun doublon. Ce que l'équipe a renommé, rangé ailleurs ou supprimé dans Studio le reste.

### 9.3 La répétition en local
Deux bases séparées, chacune avec le vrai service de stockage de Supabase ; un faux Notion ; 300 fichiers inventés aux tailles des vrais (440 Mo) ; une fausse production dans l'état exact de la vraie.

- **Les 8 migrations en attente** passent sur la fausse production, chacune en 100 ms environ.
- **Fichiers** : 295 documents rangés, 5 doublons reconnus, contrôles au vert. Script tué après 50 fichiers, puis relancé : aucun doublon, aucun fichier oublié.
- **Copie** : 171 clients, 157 opérations, 305 documents. Script tué au milieu des fichiers : aucune ligne en production ; relancé, il n'envoie que les manquants et finit. Lancé une seconde fois, il dit que la copie est déjà faite. Les deux bases comparées ligne à ligne, sans passer par le script : identiques.
- **Copie défaite, puis refaite** : plus rien du suivi en fausse production, ses fiches, ses comptes et ses villes intacts.
- **Refus vérifiés** : compte ou ville inconnus, fichier manquant ou abîmé, recette modifiée jusqu'à la dernière seconde, clé publique, fausse ou mal collée, connexion d'un autre projet, base encore tenue par une copie coupée.
- **L'application sur la fausse production** (ordinateur et téléphone, cinq comptes) : 17 vérifications sur 17. Une fiche de renseignements n'est lue que par son chargé et les admins ; un fichier de 28 Mo s'ouvre ; les mentions du fil portent les bons noms.
- **Premier passage des rappels** après la copie : 4 par personne au plus, dans le mail du matin. Seule une condition de prêt à 2 jours part aussitôt, en mail rapide, si le suivi est allumé.
- **Sauvegarde** : 305 fichiers copiés, rien à la seconde fois, relecture complète conforme ; un fichier retiré du stockage est signalé, sans arrêter les autres.
- **Sur les vrais liens de Notion** : 40 fichiers, dont le plus gros, téléchargés et vérifiés en mémoire, rien de gardé.

**Relecture indépendante** des scripts et du guide : 21 constats, vérifiés, corrigés, avec un test pour ceux qui se testent. Les deux graves :
- une nouvelle lecture de Notion n'avait pas `decisions.csv` avec elle : l'import serait parti sans les 18 décisions déjà prises. Elles suivent maintenant d'une lecture à l'autre, et l'import refuse de partir sans elles ;
- une offre de prêt rangée dans « Fiche projet », ou la colonne « Fiche de renseignements » renommée, auraient été visibles de toute l'équipe. Aucun fichier n'est dans ce cas dans la dernière lecture.

**Au hasard** : 356 suites d'événements (Notion et Studio changent entre les passages), sans doublon, sans document perdu ni ressuscité.

Tests : `test/reprise-fichiers.ts` (72) et `test/reprise-notion.ts` (154).

### 9.4 Quatre écarts à la spécification, validés par Alvin le 29 décembre 2026
1. **Les fichiers passent par la recette**, puis sont copiés avec le reste. La spécification les importait directement en production le soir de J0 : ici, l'équipe les voit et les corrige avant.
2. **Dans « Devis validés », une facture devient une facture.** La spécification rangeait tout en devis.
3. **Les tâches planifiées ne sont pas suspendues pendant la bascule** : elles ne voient rien avant la fin de la copie, et le premier passage reste discret. Une étape de moins le soir.
4. **Pas de `pg_dump`.** La copie n'écrit que dans des tables vides (et met à jour les modèles de tâches), sans toucher les fiches ni les photos. La sauvegarde quotidienne de Supabase, la recette gardée intacte et la photo du suivi que la copie range sur l'iMac suffisent.

### 9.5 La suite, pas à pas
1. Tu signes l'accord de protection des données de Supabase, puis tu colles la clé secrète de la recette sur l'iMac (`docs/v2/bascule.md`, section 6).
2. Je relance la lecture de Notion et l'import sur la recette : nouveaux cas à trancher, simulation, ton accord, écriture.
3. Même chose pour les fichiers : simulation, ton accord, rangement. Tu ouvres trois documents sur la preview.
4. Je crée la base jetable, avec ton accord, et je répète la bascule avec les vraies données. Elle est supprimée ensuite.
