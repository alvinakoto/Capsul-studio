# Vue Gantt des opérations : cadrage

État au 5 décembre 2026 : **à valider par Alvin**, aucune ligne de code de l'application écrite.
Maquette interactive (données fictives) : `docs/v2/vue-gantt/maquette.html`, publiée aussi en page privée.

## En bref

- **Une ligne par opération en cours** (standby compris), une barre découpée par étape, calculée à partir des dates déjà en base. Les opérations terminées et abandonnées n'y figurent pas.
- **Ordinateur seulement** : la vue n'est proposée qu'à partir de 1 024 px (le seuil de la barre latérale). Sur téléphone et tablette, Colonnes et Liste restent les vues.
- **Regroupement au choix** : référent, ville, client, étape ou aucun ; groupes repliables. **Échelle au choix** : jours, semaines, mois, trimestres, plus « Tout voir » et « Aujourd'hui ».
- **Glisser pour changer une date prévue**, jamais une date réelle. Retarder une date décale du même écart les dates prévues qui suivent, avancer ne décale rien, Alt ne déplace que la date tenue. Chaque geste s'annule (« Annuler », Ctrl+Z).
- **Charge de travail** : une carte de chaleur dans chaque en-tête de groupe (opérations en cours par période), et en pied les jalons de l'équipe (compromis, actes, livraisons).
- **Retards** : date prévue dépassée en hachures rouges avec « +N j » ; dérive par rapport à la première date prévue, retrouvée dans le fil, sans nouvelle colonne.
- **Fait maison, sans dépendance** : aucune bibliothèque gratuite ne fait à la fois les barres découpées, le regroupement et la ligne « aujourd'hui ». Environ 14 à 17 jours en trois étapes.
- **Une seule évolution de la base proposée** : la colonne `date_compromis_prevue` (question 1).

## 1. Ce que le benchmark nous fait reprendre

Outils étudiés : MS Project, Smartsheet, monday.com, Asana, ClickUp, Notion, Linear, TeamGantt, GanttPRO, Wrike, Jira, Procore, Buildertrend, Float, Resource Guru. Plus les recommandations publiées (Storytelling with Data, Stephen Few, SAP Fiori, Carbon, Atlassian, WCAG 2.2) et une étude sur la lecture des Gantt denses (arXiv 2107.00065).

| Retenu pour Capsul | D'où ça vient |
|---|---|
| Une ligne par opération, une barre découpée par étape | « Rollup » de MS Project, jalons sur la barre projet de Linear |
| Réel en plein, prévu en contour, estimé en pointillé ; l'étape en cours est pleine jusqu'à aujourd'hui | Phases confirmées, provisoires et brouillons de Float ; Tufte et Few (couleurs douces, pas de hachures sauf pour l'alerte) |
| Une teinte douce par étape, le rouge réservé au retard, toujours doublé d'un texte ou d'une forme | Storytelling with Data, WCAG 1.4.1 (la couleur ne suffit jamais) |
| Regroupement par champ, groupes repliables avec un résumé | Vue Timeline de Smartsheet, couloirs de Jira |
| Paliers d'échelle, « Tout voir », Ctrl+molette | monday (Auto Fit), Linear (raccourcis) |
| Ouverture sur aujourd'hui, ligne et bouton « Aujourd'hui » | « 3M » de Jira Plans, lookahead de Procore |
| Pas de flèches par défaut : l'enchaînement des étapes se lit à la contiguïté ; un chevauchement est signalé en rouge | Plaintes sur les flèches illisibles (Asana, Smartsheet) ; étude arXiv : 41 % de bonnes réponses avec toutes les flèches, contre 33 % au hasard ; ligne rouge des conflits chez Linear et Jira |
| Glisser encadré : seuil de 5 px, infobulle de la date arrondie, position d'origine visible, Échap, annulation plutôt que confirmation | Atlassian, dnd-kit, Wrike (annulation), NN/g (les confirmations fréquentes sont validées sans lire) |
| Losange pour un jalon, fanion pour une échéance | Conventions des Gantt, LifeLines (Plaisant et Shneiderman) |
| Référence initiale en barre fine sous la barre, montrée sur l'opération sélectionnée, « +N j » en bout de barre | ApexGantt, Syncfusion, Autodesk ; colonne d'écart de TeamGantt |
| Charge en carte de chaleur, chiffre dans chaque case, clic pour mettre la période en évidence | Smartsheet, GanttPRO, Resource Guru, Asana Workload |
| Clic : panneau latéral qui garde la vue | Panneau d'information de Jira et Linear |

Pièges relevés dans les avis, que la maquette évite : flèches illisibles, glisser accidentel en voulant faire défiler, absence d'annulation, décalage automatique surprenant, grille de gauche figée sans réglage, regroupement qui fait perdre les alertes, charge comptée sur une unité absurde.

## 2. Lecture d'une barre

| Segment | Début | Fin |
|---|---|---|
| Sous offre (pointillé gris, « Sous offre depuis N j ») | création de l'opération | aujourd'hui |
| Offre validée | `date_offre_validee` | `date_compromis`, sinon `date_compromis_prevue` (question 1), sinon estimée |
| Compromis | `date_compromis` | `date_acte`, sinon `date_acte_prevue`, sinon estimée |
| Avant travaux (trait fin) | acte | `date_debut_travaux` |
| Travaux | `date_debut_travaux` | `date_fin_travaux`, sinon `date_fin_travaux_prevue`, sinon estimée |
| Décoration | fin des travaux | `date_livraison_prevue`, sinon estimée |

- **Réel, prévu, estimé.** Une étape passée est pleine. L'étape en cours est pleine jusqu'à aujourd'hui, puis en contour jusqu'à sa fin prévue. Une étape à venir est en contour. Une date absente donne un segment estimé en pointillé, d'une durée par défaut (tableau ci-dessous) ; une estimation n'est jamais « en retard » : si elle tombe dans le passé, elle est repoussée à aujourd'hui + 7 jours.
- **`date_debut_travaux` sert deux fois** : prévue tant que l'étape Travaux n'est pas atteinte, réelle ensuite. Le rang de l'étape suffit à les distinguer.
- **Retard** : une date prévue dépassée sans que l'étape soit franchie prolonge le segment jusqu'à aujourd'hui, en hachures rouges, avec « +N j ».
- **Jalons** : acte (losange marine), livraison (losange vert), compromis prévu (losange bleu, en Offre validée). Plein si réel, creux si prévu, pointillé si estimé, rouge si dépassé.
- **Échéance** : limite d'obtention du prêt en fanion, rouge à moins de 7 jours sans accord (même règle que l'écran Aujourd'hui) ; l'accord de prêt en rond vert coché.
- **Chevauchement** : une étape qui commence avant la fin de la précédente (par exemple des travaux prévus avant l'acte prévu), ou une limite de prêt après l'acte prévu : pastille rouge sur la barre et dans la colonne de gauche.
- **Standby** : barre désaturée, pastille « Standby ».

Durées par défaut des segments estimés, à valider (question 3) :

| Segment | Proposé | D'où ça vient |
|---|---|---|
| Offre validée → compromis | 14 jours | Spécification (« environ 2 semaines ») ; usage constaté : 1 à 4 semaines (PAP, SeLoger) |
| Compromis → acte | 90 jours | Usage : 2 à 3 mois (notaires.fr, PAP). Condition de prêt : au moins 1 mois (art. L313-41 du Code de la consommation), 45 à 60 jours en pratique. Offre de prêt acceptée au plus tôt le 11e jour (L313-34). Préemption urbaine : 2 mois (L213-2 du Code de l'urbanisme) |
| Acte → début des travaux | 21 jours | Hypothèse, aucune source |
| Travaux | 60 jours | Rénovation complète d'un appartement : 2 à 3 mois (sources commerciales) |
| Décoration | 30 jours | Hypothèse, aucune source fiable |

## 3. Modifier depuis le Gantt

**Ce qui se glisse** : uniquement les dates prévues de l'étape en cours et des suivantes.

| Date | Poignée | Quand |
|---|---|---|
| Compromis prévu | losange bleu | Offre validée (avec la colonne de la question 1) |
| Acte prévu | losange de l'acte | Compromis |
| Limite d'obtention du prêt | fanion | Compromis, tant que le prêt n'est pas accordé (question 6) |
| Début des travaux | bord gauche des travaux, ou le chantier entier | jusqu'à l'acte |
| Fin des travaux prévue | bord droit des travaux | jusqu'aux travaux |
| Livraison prévue | losange de la livraison | jusqu'à la décoration |

Glisser une date encore estimée la crée. Une date réelle ne se glisse jamais : elle se corrige depuis l'opération.

**Propagation (question 2, option A recommandée).**
- **A. Retarder décale les dates prévues suivantes du même écart, avancer ne décale rien.** Un retard se propage (l'acte repoussé de 3 semaines repousse le chantier, la décoration et la livraison) ; une avance ne fait pas venir l'artisan plus tôt. Alt pendant le glisser ne déplace que la date tenue ; un chevauchement est alors signalé, jamais corrigé en silence. L'infobulle annonce ce qui sera décalé avant de lâcher.
- B. Ne décaler les suivantes que si elles se chevauchent (modèle Asana, que ses utilisateurs trouvent surprenant).
- C. Ne jamais décaler, seulement signaler (planification manuelle de MS Project).

**Garde-fous.** Le glisser démarre après 5 px (un clic ouvre le panneau). Une date ne recule pas avant celle qui la précède (l'acte prévu avant le compromis, par exemple). Échap pendant le glisser remet tout en place. Après le dépôt, un message « Acte prévu : 12 févr. (+14 j), 3 dates suivantes décalées » avec « Annuler » ; Ctrl+Z annule aussi.

**Droits.** Les mêmes que l'opération (`peutModifierOperation`, option 2) : admin, chargé du client, intervenant sur une opération du client, ou client sans chargé actif. Sinon la ligne est en lecture, avec un cadenas et « Rejoindre l'opération pour la modifier » dans le panneau. Les dates d'une opération en standby restent figées (question 5).

**Enregistrement.** Un geste = une écriture (`modifierOperation`, via `ecritureVerifiee`), toutes les dates décalées ensemble : le trigger écrit une seule ligne « informations modifiées » dans le fil, et la référence initiale continue de s'y lire. Affichage immédiat, retour à l'état d'avant avec un message si l'écriture échoue (droits changés, réseau).

**Accessibilité.**
- *Sans glisser (WCAG 2.5.7)* : un clic sur une ligne ou une barre ouvre le panneau des dates, avec un champ date pour chaque date prévue, et la même règle de propagation.
- *Clavier (2.1.1)* : Tab jusqu'à une poignée, flèches ±1 jour, Maj+flèches ±1 semaine, Alt pour la seule date ; Entrée sur une ligne ouvre le panneau, Échap le ferme et rend le focus à la ligne. Structure `treegrid` (groupes repliables, `aria-expanded`), un seul arrêt de tabulation puis les flèches, dans l'application.
- *Annonces* : chaque changement est lu par une zone `aria-live` (« Acte prévu déplacé au 12 février, 3 dates suivantes décalées »).
- *Le reste* : focus visible et jamais caché sous l'en-tête ou la colonne figés (2.4.11), cibles d'au moins 24 px (2.5.8 ; pour un segment trop court, le panneau), infobulles ouvertes aussi au focus et fermées par Échap (1.4.13), contraste de 3:1 pour les barres et liseré blanc entre segments voisins (1.4.11).

## 4. Charge de travail

- **Mesure** : dans l'en-tête de chaque groupe, le nombre d'opérations en cours sur chaque période (de l'offre validée à la livraison prévue), et un point or si un jalon y tombe. Regroupé par référent, c'est la charge de chacun ; par ville ou par étape, l'activité de la ville ou de l'étape.
- **Seuil** : contour rouge au-delà de 5 opérations simultanées pour un référent (question 4), seulement dans le regroupement par référent.
- **Pied du Gantt** : les jalons de l'équipe par période (compromis, actes, livraisons), pour voir les semaines chargées en signatures.
- **Clic sur une case** : met la période en évidence et atténue les opérations qui n'y sont pas actives.
- **Plus tard** : compter aussi les tâches ouvertes du sprint 4, ou pondérer selon l'étape (un chantier pèse plus qu'un compromis).

## 5. Données

- **Lecture** : une requête sur `operations` (statut `en_cours` ou `standby`) avec le nom du client et de la ville, sous la RLS habituelle. `operations_tableau` n'a pas toutes les dates utiles (début et fin des travaux, livraison) : on lit la table, la vue reste inchangée. Pour les droits : le chargé de chaque client et mes interventions (`operation_membres`), comme sur la fiche d'une opération.
- **Référence initiale** : les lignes `modification` du fil (`activites`) des opérations affichées. La première valeur de chaque date prévue (l'ancienne valeur de la première modification si elle n'était pas vide, sinon la nouvelle) est la référence. Une opération reprise de Notion n'a pas d'historique : sa référence est sa date actuelle. Pas de colonne de référence, pas de « nouvelle référence » en première version.
- **Pas de table de dépendances** : l'ordre des étapes est fixe (`ETAPES`), les dépendances sont celles de cet ordre.
- **Migration proposée (question 1)** : `operations.date_compromis_prevue date`. À reporter dans le trigger `c_operations_apres` (fil), `DATES_OPERATION`, `LIBELLES_DATE`, `CHAMPS_MODIFICATION`, la feuille de passage en Offre validée (`jalon('offre_validee').prevues`), le bloc Dates de l'opération, la reprise Notion et les tests (banc pgTAP, `test/operations.ts`), avec son script d'annulation. Sans elle, le segment Offre validée reste estimé (14 jours) et ne se glisse pas.

## 6. Bibliothèque ou fait maison

Toutes les bibliothèques gratuites sérieuses ont été examinées (version, licence, types et code lus dans les paquets installés) : SVAR React Gantt, DHTMLX Gantt (MIT depuis la version 10), Bryntum Gantt et Scheduler (palier gratuit depuis octobre 2026), vis-timeline, react-calendar-timeline, DayPilot Lite, react-modern-gantt, le Gantt de Kibo UI, react-big-schedule, Frappe Gantt, gantt-task-react et ses copies, jsgantt-improved, Mermaid, Google Charts, Syncfusion, planby.

- **Les vraies bibliothèques Gantt réservent l'essentiel à leur version payante.** Chez SVAR, `splitTasks`, `groupBy` et les marqueurs sont dans le paquet MIT mais désactivés par `isCommunity()`. Chez DHTMLX, tâches découpées, regroupement et marqueurs sont PRO. Chez Bryntum Gantt, le glisser des segments est réservé au palier Enterprise.
- **Les frises gratuites font les segments mais pas le reste.** vis-timeline (meilleur compromis) n'a ni flèches, ni grille à plusieurs colonnes, ni clavier, et se style en chaînes HTML. Bryntum Scheduler gratuit n'a pas la ligne « aujourd'hui » ni le regroupement, et son palier gratuit a un mois.
- **Le fait maison colle au modèle** (opération, étapes, jalons, échéances, retards, droits), sans dépendance (le CLAUDE.md signale ce que coûte un paquet npm de plus), avec les classes `cs-*`, les formateurs de `lib/utils/format.ts` et des fonctions pures testables avec `npx tsx`. Coût : environ deux fois le temps d'intégrer vis-timeline. Performance sans enjeu : 80 lignes, environ 1 000 éléments ; on évite seulement de tout redessiner à chaque mouvement du pointeur (seule la ligne glissée l'est).

**Découpage proposé** :

| Étape | Contenu | Estimation |
|---|---|---|
| 1. Consultation | Bascule Colonnes / Liste / Gantt sur `/operations` (`?vue=gantt`, réglages dans l'adresse et le navigateur), échelles, grille figée, barres, jalons, échéances, retards, regroupement, charge, infobulles, panneau en lecture | 6 à 8 jours |
| 2. Modification | Glisser, panneau modifiable, clavier, propagation, annulation, droits, écritures et retour arrière, annonces | 5 à 6 jours |
| 3. Finitions | Référence initiale lue dans le fil, chevauchements, colonne `date_compromis_prevue` si retenue, recette Playwright et accessibilité | 3 jours |

Organisation du code : les règles dans un module pur (`lib/data/gantt.ts` : dates retenues, segments, propagation, chevauchements, charge ; testé par `npx tsx test/gantt.ts`), l'affichage dans `components/operations/gantt/`. Défilement dans le conteneur du Gantt, seul endroit où `sticky` accroche (`<main>` a `overflow-y-auto`).

**Plus tard** : export PDF ou image (sprint ultérieur, comme demandé), tâches du sprint 4 sur la ligne d'une opération dépliée, échelle relative (toutes les opérations alignées sur leur compromis, pour comparer les durées).

## 7. Questions pour toi

1. **Colonne `date_compromis_prevue`** : l'ajouter (recommandé : c'est la date dont l'équipe parle en Offre validée, et elle rend ce segment glissable) ou rester sur une estimation de 14 jours ?
2. **Propagation** : A (recommandé), B ou C (section 3) ?
3. **Durées par défaut** des estimations (section 2) : à valider, avec Lucas pour les travaux et Enzo pour la décoration ?
4. **Charge** : seuil de 5 opérations simultanées par référent ? Mesure en opérations en cours, ou plutôt en jalons par semaine ?
5. **Standby** : dates figées dans le Gantt (recommandé) ou modifiables ?
6. **Limite d'obtention du prêt** : c'est une date du compromis (la changer suppose un avenant). La glisser comme les autres, demander une confirmation (recommandé, seule confirmation de la vue), ou la réserver à la fiche de l'opération ?
7. **Sous offre** : afficher ces opérations (pointillé depuis la création, recommandé) ou les laisser hors du Gantt ?
8. **Achat-revente** : la fin est la revente, sans date prévue en base. Afficher la livraison prévue comme fin, ou ajouter plus tard une `date_revente_prevue` ?

## 8. Limites de la recherche

Le réseau de la session a refusé l'ouverture de nombreux sites (centres d'aide de monday, Asana, Smartsheet ; w3.org, Légifrance, service-public.fr, nngroup.com, svar.dev, bryntum.com). Le benchmark des outils et les recommandations d'interface reposent donc sur les extraits des pages renvoyés par le moteur de recherche, pas sur leur lecture complète ; les délais légaux cités n'ont pas été relus dans leur version en vigueur. Les constats sur les bibliothèques, eux, viennent du registre npm et du code des paquets installés et lus. Pour tout revérifier, autoriser ces domaines dans les réglages réseau de l'environnement.

Sources principales : centres d'aide et notes de version des outils cités (Microsoft, Smartsheet, monday, Asana, ClickUp, Notion, Linear, TeamGantt, Wrike, Atlassian, Procore, Buildertrend, Float, Resource Guru) ; storytellingwithdata.com (simplifier un Gantt) ; Few, *Practical Rules for Using Color in Charts* (2008) ; SAP Fiori « Gantt Chart » ; carbondesignsystem.com ; atlassian.design (Pragmatic drag and drop, accessibilité) ; W3C WCAG 2.2 (1.4.1, 1.4.11, 1.4.13, 2.1.1, 2.4.11, 2.5.7, 2.5.8, F108) et APG (treegrid) ; arXiv 2107.00065 ; Brehmer et al. (2017) ; Plaisant et Shneiderman (1996) ; Code de la construction et de l'habitation L271-1, Code de la consommation L313-34 et L313-41, Code de l'urbanisme L213-2 ; notaires.fr, PAP, SeLoger, ANIL ; npm (`npm view`) et dépôts GitHub de chaque bibliothèque.
