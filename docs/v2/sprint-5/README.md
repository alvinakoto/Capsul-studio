# Sprint 5 de la v2 : documents, fichiers de Notion, mails

Pour Alvin. Plan validé le 28 décembre 2026, avec ses cinq réponses (section 1). Spécification : `docs/v2/phase-1.md`, sections 2.5, 5, 7, 8, 10 et 11.

| Étape | État |
|---|---|
| **1. Documents** : migration `v2_documents`, écrans, fiche gardée en PDF | écrite et vérifiée le 28 décembre, sur une copie locale aux données inventées, avec le vrai service de stockage de Supabase ; migration sur la recette le même jour ; **recette d'Alvin faite le 29 décembre 2026** ; essais 3, 4 et 7 vérifiés en local seulement (section 7.2) |
| **2. Les 300 fichiers de Notion**, puis la répétition complète de la bascule sur une base jetable | scripts écrits et répétés en local le 29 décembre 2026, avec des données inventées (section 9) ; restent les vrais fichiers sur la recette, puis la répétition, avec ton accord |
| **3. Mails Outlook** depuis Studio | plan validé le 30 décembre 2026 ; écrite et vérifiée en local, avec un faux Microsoft (section 10) ; migration sur la recette le même jour ; restent ta recette en envoi simulé, puis le réglage chez Microsoft (`reglage-outlook.md`) ; la bascule n'attend pas cette étape |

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
1. Tu colles la clé secrète de la recette sur l'iMac (`docs/v2/bascule.md`, section 6). L'accord de protection des données de Supabase fait partie de leurs conditions : rien à signer.
2. Je relance la lecture de Notion et l'import sur la recette : nouveaux cas à trancher, simulation, ton accord, écriture.
3. Même chose pour les fichiers : simulation, ton accord, rangement. Tu ouvres trois documents sur la preview.
4. Je crée la base jetable, avec ton accord, et je répète la bascule avec les vraies données. Elle est supprimée ensuite.

## 10. Étape 3 : les mails Outlook

### 10.1 Ce que l'équipe voit

**Une seule fenêtre, ouverte de partout** : le bouton « Mail » d'un client, « Écrire un mail » dans le menu d'une opération, « Envoyer » sur une fiche d'analyse du client, « Envoyer à Nora et Hugo » sur la page de la fiche, « Écrire le mail » sur les trois tâches qui en demandent un.

- **Le mail est déjà écrit.** Trois modèles de base : Proposition, Documents à fournir, Satisfaction. Studio remplit les prénoms, le nombre et la liste des biens, la ville, l'adresse. Le texte suit : une fiche retirée, « Deux biens » devient « Un bien ».
- **Chacun a ses modèles.** « Modifier » change le texte pour ses prochains mails, sans toucher à celui des collègues. « Garder ce texte comme modèle » en ajoute un à sa liste. « Revenir au texte de base » reste possible.
- **Les fiches se joignent toutes seules**, en version allégée : 0,5 à 0,8 Mo au lieu de 6 à 9, même présentation. Avec « Proposition », celles qui n'ont jamais été envoyées sont jointes d'office (trois au plus), si leur simulation est faite. Une fiche corrigée pendant qu'on écrit se refait avant de partir ; une fiche que le client a déjà reçue le dit.
- **Un passage entre crochets oublié** arrête l'envoi, et le curseur s'y place. « Envoyer tel quel » les cite tous avant de laisser partir.
- **La signature** : chacun met son image (PNG). En attendant, ses coordonnées partent en texte.
- **Rien ne part à moitié.** Ce qui ne peut pas partir reste dans le mail, en rouge, avec sa raison : un document retiré du dossier, une fiche dont la simulation est à terminer, une personne sans adresse, ou dont l'adresse est mal écrite. L'envoi attend que la personne tranche. Réglé entre-temps, tout redevient normal ; Studio ne retire jamais rien tout seul.
- **Le dossier est relu juste avant l'envoi.** Une adresse corrigée par un collègue est la bonne, un prénom corrigé suit dans le texte, et Studio le dit avant de laisser partir.
- **Rien ne se perd.** Fenêtre fermée, page rechargée, envoi refusé : le texte attend 7 jours sur l'appareil, avec ce qui était tapé sans être posé. Ouverte autrement sur le même dossier, la fenêtre propose de le reprendre. Un mail effacé d'un appui de trop se remet.

**Après l'envoi** : le mail est dans les éléments envoyés d'Outlook, dans le fil du client et de l'opération, et se relit en entier. Chaque fiche dit « Envoyée le 12 déc. ». Les PDF envoyés sont dans les documents, sous « Fiches envoyées par mail ». Un client Libre est proposé en Sous proposition. La tâche « Envoyer une première sélection » se coche dès qu'une fiche part, d'où que le mail soit écrit ; la case est dans la fenêtre, on peut l'enlever.

### 10.2 Qui lit quoi

| | Le mail en entier | « Mail envoyé au client », sans objet ni adresse |
|---|---|---|
| Son auteur, le chargé du client, les référents de ses opérations, les admins | oui | |
| Le reste de l'équipe | | oui |

Les fiches envoyées restent des documents ordinaires du dossier : toute l'équipe les ouvre. Un modèle et une signature ne sont lus que par leur propriétaire.

### 10.3 Un mail ne part jamais deux fois

- Chaque fenêtre a sa clé. Un double clic, une page rechargée ou une demande répétée après une coupure retrouvent le premier envoi, sans en faire un second.
- Studio ne recommence de lui-même que si Microsoft répond qu'il n'a rien fait.
- Réseau coupé pendant l'envoi : dès qu'il revient, Studio va voir de lui-même si le mail est parti, et le dit.
- Sans réponse sûre, le mail est **incertain**. Studio ne le renvoie pas : la personne regarde ses éléments envoyés, puis dit « il est parti » ou « le reprendre ». « Le reprendre » attend deux minutes, le temps que Microsoft range le mail. Tant que ce n'est pas tranché, un bandeau le rappelle sur le dossier ; dit trop vite, il se corrige pendant une heure.
- Texte retouché après une réponse perdue : Studio compare avec ce qui est parti. Il ne dit jamais « envoyé » d'une correction que le client n'a pas reçue.
- Page ouverte avant un changement de réglage (essai, puis vrai envoi) : le serveur refuse et demande de la recharger. Studio n'annonce jamais un essai pour un mail qui partirait.
- Un mail accepté par Microsoft n'est pas toujours remis : une adresse fausse revient dans la boîte de la personne, comme pour un mail tapé dans Outlook.

### 10.4 La base : `v2_mails`

- `emails` : pièces, envoi simulé, référence de Microsoft, statut « incertain ». La base pose l'expéditeur et l'auteur ; elle refuse un destinataire qui n'est pas une personne du client, une pièce d'un autre client ou illisible, et plus de 30 mails par heure.
- `documents` : `email_id` (parti avec ce mail), `fiche_id` (fiche d'analyse d'origine) et `fiche_version` (ce que la fiche était alors : c'est elle qui empêche de dire « envoyé » d'une fiche corrigée après coup). Une fiche préparée puis abandonnée disparaît dans la nuit.
- `modeles_mails` et `signatures_mails` : une personne, ses lignes.
- `noter_envoi_mail` (serveur seulement) et `trancher_envoi_mail` (auteur seulement).
- Le mail du lundi des admins compte les mails non partis ; la page Notifications en donne la raison.

Annulation : `annulation_mails`, la première de toutes (`supabase/retour_arriere/README.md`, section 21).

### 10.5 Côté code (importer, ne jamais recopier)

- **Règles sans écran** : `lib/data/mails.ts` (modèles, champs, poids, HTML, phrases), `lib/data/signature.ts`, `lib/data/societe.ts` (coordonnées de Capsul France, aussi pour la fiche PDF).
- **La fenêtre** : `useEcrireMail()` (`components/mails/EcrireMail.tsx`), comme `useAjoutDocuments()`. `null` : l'envoi est éteint, les boutons ouvrent Outlook.
- **Son état, en un seul endroit** : `components/mails/redaction.ts`, sans écran ni réseau, donc testable. Tout ce que la personne a écrit, choisi ou tapé y est, et tout ce qui le change passe par ses règles : modèle enregistré, fichier rangé, dossier relu (`confronter()`). Il dit ce qu'elle veut envoyer ; ce qui ne peut pas partir s'en déduit (`indisponible()`, `sansAdresse()`) et retient l'envoi (`obstacle()`). `useRedaction.ts` le fait vivre (brouillon, préparation des fiches, envoi), `Redaction.tsx` l'affiche. Une réponse qui arrive tard s'ajoute à l'état du moment, jamais à celui d'avant.
- **Le clavier** : `components/mails/clavier.ts`. Studio ne le pose jamais sur une croix, mais sur sa pastille : sinon, une phrase tapée après un envoi refusé retire une pièce à chaque espace. Entrée tenue, ou pressée deux fois, n'agit pas sur ce qui vient de le prendre.
- **Une seule règle d'adresse** : `adresseNue()` (collée avec un nom, des chevrons ou un point-virgule) et `erreurAdresse()`, pour une personne comme pour une copie, dans la fenêtre comme sur une fiche client. Deux adresses collées pour une personne sont refusées : rien ne dit laquelle est la bonne.
- **Fiche prête à partir** : `FicheResume.simulee`, la même réponse que le simulateur (`immeubleChiffre()` pour un immeuble).
- **Lectures et écritures** : `lib/supabase/mails.ts`. `envoyerEtSuivre()` sait toujours quoi répondre, même quand la réponse du serveur se perd.
- **Serveur** : `lib/serveur/envoyerMail.ts`, `lib/microsoft/graph.ts`, `lib/serveur/allegerFiche.ts`, `lib/serveur/imageSignature.ts`. Routes sous `app/api/mails/`, qui refusent si un autre compte s'est connecté dans le navigateur (`lib/serveur/sessionMail.ts`).
- **Allumer ou éteindre** : `MAILS_OUTLOOK` (`lib/serveur/modeMails.ts`). Absente : rien ne part de Studio. `simulation` : tout sauf l'envoi. `essai` : un vrai mail, d'une boîte vers elle-même. `reel` : en production seulement, simulé partout ailleurs. Un changement demande un redéploiement, et les pages déjà ouvertes demandent à être rechargées.
- **Essayer sans Microsoft** : `npx tsx test/faux-microsoft.ts 4020`, puis Studio avec `MICROSOFT_ESSAI_URL` (ignorée sur Vercel).

### 10.6 Ce que j'ai choisi, à valider

1. **L'auteur relit aussi ses mails**, en plus du chargé, des référents et des admins. Sans ça, quelqu'un qui écrit pour un collègue ne retrouverait pas son propre mail.
2. **Les fiches envoyées s'ouvrent pour toute l'équipe**, comme tout document ordinaire. Le mail qui les portait, non.
3. **Les modèles sont personnels.** Chacun part de mes textes et en fait ce qu'il veut ; changer un texte de base pour tout le monde passe par moi.
4. **La liste des documents demandés est ma proposition** : trois bulletins de salaire, deux avis d'imposition, trois relevés de compte, les tableaux d'amortissement. Pas de pièce d'identité : elles ne se gardent pas dans Studio.
5. **2,7 Mo de pièces par mail**, au lieu des 3 Mo de la spécification : le texte et la signature comptent aussi dans la limite de Microsoft.
6. **« Passer en Sous proposition » se propose après l'envoi**, pour un client Libre. Jamais tout seul.
7. **Un mail non parti se dit aux admins** : sur la page Notifications, avec sa raison, et dans le mail du lundi.
8. **30 mails par heure et par personne**, au plus : un garde-fou, pas une gêne.
9. **La fiche de critères vierge se joint d'office** avec « Documents à fournir » (30 décembre 2026 : vous l'envoyez en PDF, pas en lien). Elle se retire, et se joint aussi à tout autre mail, par « Joindre ». Le PDF d'origine, 6,2 Mo, ne tenait pas dans un mail : son fond est compressé, il fait 1,1 Mo, ses 29 champs sont intacts. Il est dans `lib/pdf/formulaires/` ; en changer, c'est aussi changer `FICHE_CRITERES.version` (`lib/data/mails.ts`). Renvoyée remplie, elle se range d'elle-même en « Fiche de renseignements », donc confidentielle.

### 10.7 Les vérifications

```bash
bash test/rls/lancer.sh               # banc complet : 1168 tests, 0 échec (23_mails : 137)
bash test/rls/essai_sur_existant.sh   # 81 vérifications, 0 échec
npx tsx test/mails.ts                 # 201 : modèles, champs, adresses, poids, HTML, la fenêtre, le clavier, réponses perdues
npx tsx test/mails-serveur.ts         # 54 : l'envoi, avec un faux Microsoft
# Le réglage chez Microsoft, avec un faux Exchange : 22
docker run --rm -v "$PWD":/depot mcr.microsoft.com/powershell:lts-ubuntu-22.04 pwsh -NoLogo -File /depot/test/regler-outlook.ps1
```

- **Relectures indépendantes**, reprises jusqu'à ce qu'il ne reste rien qui gêne l'équipe : 33 constats (base et droits, serveur et Microsoft, écrans), puis 18, 17 et 12 sur la fenêtre. Tous corrigés et rejoués ; les derniers ont chacun un scénario, qui échoue sur la version d'avant. Les plus gros : un mail pouvait partir sans une pièce encore en préparation, une phrase écrite à la main changeait en joignant une fiche, un texte corrigé après une coupure était dit envoyé sans l'être, une phrase tapée après un refus retirait les pièces une à une, deux adresses collées d'un coup n'en gardaient qu'une au hasard.
- **Les autres tests**, tous au vert : opérations 167, reprise Notion 155 et fichiers 72 (avec leurs bases), suivi 144, documents 120, Gantt 78, fil 68, « Aujourd'hui » 52, notifications 38, surfaces 37, partenaires 36, mail du matin 36, tâches 35, moteur de calcul.
- **Pannes d'envoi**, dans le navigateur, avec un faux Microsoft : boîte refusée, trop de demandes, panne, coupure en plein envoi, réponse perdue, réseau coupé, double clic, page rechargée pendant l'envoi, session expirée, deux comptes dans un même navigateur. Jamais deux mails, jamais un texte perdu.
- **Navigateur**, ordinateur et téléphone, base locale aux données inventées et vrais droits : 405 contrôles. De 320 à 1 280 px, aucun débordement. Accessibilité (axe-core, WCAG 2.2 AA) : 40 états, aucun défaut.
- **Drapeau éteint** : 33 captures comparées au pixel près, aucune différence. **Suivi allumé, mails éteints** : 36 captures, aucune différence visible, avec la migration comme sans. **Mails allumés, base sans la migration** : tout s'ouvre, et l'envoi dit qu'il n'est pas parti.
- **Avec la vraie boîte Outlook**, sur la preview, le 30 décembre 2026 : mail reçu, présent dans les éléments envoyés, fiches ouvertes sur l'ordinateur et sur l'iPhone. Une boîte hors du groupe est refusée par Microsoft (403), et Studio le dit. Reste à voir : l'apparence chez Gmail (étape 6 du réglage).

### 10.8 Mise en place sur la recette, puis ta recette

Fait le 30 décembre 2026, avec ton accord, dans cet ordre :
1. la migration `v2_mails` sur la recette (version `20261230191052`, texte identique au fichier) ;
2. un client d'essai inventé, « ESSAI Mails » (Camille et Sacha, deux fiches d'analyse) : la recette n'a aucune fiche, elles vivent en production ;
3. la variable `MAILS_OUTLOOK` à `simulation`, sur la preview de la branche ; et deux adresses de clients finissant par un point, corrigées ;
4. le code.

**Rien ne part de Studio** : tout se passe comme pour de vrai, sauf l'envoi.

| | Ce que tu fais | Ce que tu dois voir |
|---|---|---|
| 1 | Fiche « 12 rue de l'Essai » : ajoute deux photos. Puis, sur sa page, « Envoyer à Camille et Sacha » | Le mail est déjà écrit, la fiche jointe avec son poids. Touche-la : c'est ce que le client recevra, photos nettes |
| 2 | Ferme. Sur le client « ESSAI Mails », « Mail », puis « Proposition » | Deux biens, deux fiches. Retire une fiche : le texte dit « Un bien » |
| 3 | « Modifier » à côté des modèles : change une phrase, « Enregistrer ». Ouvre un mail pour un autre client | Ta phrase y est. « Revenir au texte de base » l'enlève de tes prochains mails ; pour celui qui est ouvert, Studio te demande |
| 4 | Écris ton propre texte, puis « Garder ce texte comme modèle » et donne-lui un nom | Il s'ajoute à ta liste, les prénoms redevenus un passage que Studio remplit |
| 5 | « Ma signature », puis ton image | Au bas du texte, lisible |
| 6 | Modèle « Documents à fournir », « Envoyer » sans rien changer | Le mail s'arrêtait sur « [lien de la fiche de renseignements] » ; depuis, la fiche de critères est jointe, rien à compléter |
| 7 | Ferme en pleine écriture, rouvre | Ton texte t'attend |
| 8 | « À faire » du client, tâche « Envoyer une première sélection de biens par mail », « Écrire le mail ». « Marquer la tâche comme faite » est déjà coché : envoie | « Mail simulé à Camille et Sacha : rien n'est parti. » La tâche est faite, « Passer en Sous proposition » est proposé. Dans le fil, le mail se relit. Les fiches disent « Envoyée … », leurs PDF sont sous « Fiches envoyées par mail » |
| 9 | Le même client avec le compte d'Enzo | « Mail simulé au client », sans objet ni texte |
| 10 | Sur l'iPhone, le même client, « Mail » | Tout se lit et s'écrit sans zoomer ; « Envoyer » reste au-dessus du clavier |

**Recette validée par Alvin le 30 décembre 2026.** Une correction : la tâche « première sélection » se coche dès qu'une fiche part au client, d'où que le mail soit écrit.

Le client d'essai et ses mails s'effacent ensuite, avec ton accord.

### 10.9 Pour de vrai

1. **Le réglage chez Microsoft** : fait le 30 décembre 2026 (`reglage-outlook.md`, étapes 1 à 5), avec la boîte backoffice seulement. La preview est en mode `essai`, de cette boîte vers elle-même.
2. **En production** : `v2_mails` après `v2_documents`, comme les autres migrations. Sans la variable `MAILS_OUTLOOK`, rien ne change pour l'équipe : les boutons « Mail » ouvrent Outlook.
3. **Après la bascule**, l'envoi réel s'allume (étape 6 du réglage), puis chacun met sa signature.

Chacun met lui-même sa signature, en PNG ou en JPEG : « Mail », puis « Ma signature ».
