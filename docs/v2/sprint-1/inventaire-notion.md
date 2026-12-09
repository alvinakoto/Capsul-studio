# Inventaire des colonnes Notion

Lecture du 2026-12-09, par l'API officielle (scripts/reprise-notion/lire.ts), puis inventaire.ts. Destinations : spécification v2, section 10 (scripts/reprise-notion/bases.ts). Version versionnable : aucune donnée de personne, seulement des effectifs et les options des sélections.

| Base | Pages | Repère de la spécification | Corbeille | Colonnes | Écarts avec l'inventaire attendu |
|---|---|---|---|---|---|
| Suivi Projets Client - Capsul | 151 | 151 | 0 | 20 | aucun |
| Clients Recherche Capsul | 69 | 68 | 0 | 14 | aucun |
| Clients Capsul | 107 | 107 | 0 | 12 | aucun |
| Interactions client | 5 | 5 | 0 | 5 | aucun |
| Liste Clients - Assurance de prêt / Fiscalité | 87 | 87 | 0 | 12 | aucun |

## Suivi Projets Client - Capsul (`suivi_projets`)

151 pages hors corbeille (repère : 151).

| Colonne | Type | Remplie | Destination ou écart | Valeurs |
|---|---|---|---|---|
| Adresse du projet | title | 151 / 151 (100 %) | operations.adresse | jusqu'à 34 caractères |
| Budget Décoration | number | 140 / 151 (93 %) | operations.budget_decoration | somme 1 315 170 €, de 0 € à 28 000 €, 10 à zéro |
| Budget Travaux | number | 136 / 151 (90 %) | operations.budget_travaux | somme 3 598 051 €, de 0 € à 140 000 €, 17 à zéro |
| Client | rich_text | 151 / 151 (100 %) | operations.client_id (par rapprochement (clé de nom, mail) ; texte brut gardé dans import_notion) | jusqu'à 34 caractères |
| Date acte authentique | date | 77 / 151 (51 %) | operations.date_acte ou date_acte_prevue (passée : date_acte ; à venir : date_acte_prevue) | du 2024-09-05 au 2027-02-25 |
| Date limite obtention prêt | date | 52 / 151 (34 %) | operations.date_limite_pret (aucune date d'accord inventée) | du 2024-07-27 au 2027-02-10 |
| Date offre validée | date | 21 / 151 (14 %) | operations.date_offre_validee | du 2026-04-21 au 2026-11-23 |
| Date signature compromis | date | 138 / 151 (91 %) | operations.date_compromis | du 2022-11-07 au 2026-11-24 |
| Devis validés | files | 119 / 151 (79 %) | documents (devis) | 234 fichiers (234 hébergés par Notion, 0 liens externes) |
| Etape | status | 151 / 151 (100 %) | operations.etape (avec État, par la table Étape × État de la section 10) | Sous offre : 3, Offre validée : 2, Standby : 0, Compromis : 13, Acte authentique : 4, Travaux : 5, Décoration : 7, Terminé : 117 |
| État | status | 151 / 151 (100 %) | operations.statut, motif_abandon (option « En ccours » (sic) = en cours ; Archivé : abandonnee, motif archive_notion) | En ccours : 34, Terminé : 117, Archivé : 0 |
| Étiquettes | multi_select | 149 / 151 (99 %) | operations.nature, projet_supp (Projet Marchand : marchand ; Projet Immo (clé en main type Capsul, décision d'Alvin du 9 décembre 2026) ou sans étiquette : locatif ; Projet supp. : projet_supp) | Projet supp. : 20, Projet Immo : 128, Projet Marchand : 1 |
| Fiche projet | files | 33 / 151 (22 %) | documents (fiche_projet) (une fiche Studio de même adresse et de même ville est proposée comme fiche liée, non liée par défaut) | 34 fichiers (34 hébergés par Notion, 0 liens externes) |
| Honoraires CAPSUL achat | number | 140 / 151 (93 %) | operations.honoraires_achat_factures (vide : null ; 0 : 0 (la différence compte pour les projets supp.)) | somme 1 276 840 €, de 0 € à 21 390 €, 3 à zéro |
| Montant négocié | number | 128 / 151 (85 %) | operations.prix_achat (prix_affiche moins la valeur absolue de la remise ; remise d'au moins la moitié du prix : vide et anomalie) | somme 1 260 803 €, de 0 € à 47 000 €, 11 à zéro |
| Personne assignées | people | 151 / 151 (100 %) | operations.charge_historique, charge_id (référent), operation_membres, intervenants_historiques (par membres.json ; premier nom : charge_historique ; premier chargé actif : référent) | 10 personnes différentes |
| Prix d'achat | number | 130 / 151 (86 %) | operations.prix_affiche | somme 17 335 100 €, de 0 € à 525 000 €, 1 à zéro |
| Résumé | rich_text | 3 / 151 (2 %) | operations.import_notion (contrôlé vide ; sinon gardé dans import_notion) | jusqu'à 199 caractères |
| Type | select | 148 / 151 (98 %) | operations.type_bien (Lot de deux appartements : lot ; Local : local) | Studio : 25, T2 : 41, T3 : 27, T4 : 17, T5 : 7, Maison : 8, Local : 4, Immeuble : 16, Lot de deux appartements : 3 |
| Ville | select | 150 / 151 (99 %) | operations.ville_id ou ville_autre (Albi : ville_autre ; Autre : à compléter depuis l'adresse) | Reims : 77, Châlons : 4, Troyes : 24, Amiens : 11, Nancy : 1, Epernay : 3, Toulouse : 24, Paris : 3, Autre : 2, Albi : 1 |

## Clients Recherche Capsul (`clients_recherche`)

69 pages hors corbeille (repère : 68).

| Colonne | Type | Remplie | Destination ou écart | Valeurs |
|---|---|---|---|---|
| Attribution | people | 24 / 69 (35 %) | clients.charge_id (vide ou ancien collaborateur : aucun chargé (liste « à attribuer »), le nom reste dans import_notion) | 5 personnes différentes |
| Budget | number | 69 / 69 (100 %) | clients.budget (propriété nombre : aucun texte à interpréter) | somme 12 659 900 €, de 65 000 € à 600 000 € |
| Date d'entrée | date | 67 / 69 (97 %) | clients.date_signature_contrat | du 2025-01-15 au 2026-12-08 |
| E-mail | email | 52 / 69 (75 %) | contacts.email (personne principale, ou une adresse par personne) (en minuscules ; plusieurs adresses (espace, « / », « ; », « , » ou « et ») : réparties entre les personnes, par le prénom lu dans l'adresse puis dans l'ordre, à vérifier (décision d'Alvin du 9 décembre 2026, regles.ts) ; invalide : anomalie bloquante) | 7 champ(s) à plusieurs adresses, découpées |
| État client | status | 69 / 69 (100 %) | clients.statut (Sous offre et Sous projet : libre (déduits des opérations) ; contrôle : une opération en cours ou en standby existe) | Standby : 7, Libre : 10, Sous proposition : 0, Sous offre : 4, Sous projet : 30, OFF : 11, Terminé : 7 |
| Exploitation | multi_select | 41 / 69 (59 %) | clients.exploitations_recherchees (LLD, LCD, RP ; seulement RP : nature à vérifier) | LLD : 30, LCD : 18, RP : 1 |
| Fiche de renseignements | files | 27 / 69 (39 %) | documents (confidentiel, sans opération) | 29 fichiers (29 hébergés par Notion, 0 liens externes) |
| Informations | rich_text | 66 / 69 (96 %) | clients.notes | jusqu'à 1417 caractères |
| Nom | formula | 67 / 69 (97 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom | formula | 69 / 69 (100 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom et nom | title | 69 / 69 (100 %) | clients.nom, contacts (prenom, nom) (nom tel quel ; personnes découpées sur « et », « / », « & », « , » et « + » ; société détectée (SCI, SARL, SAS) : type_client societe, à vérifier) | jusqu'à 31 caractères |
| Projets | relation | 0 / 69 (0 %) | écartée : relation vers l'ancienne base « Projets » de 2024, écartée par la spécification |  |
| Téléphone | phone_number | 16 / 69 (23 %) | contacts.telephone (personne principale) (E.164 ; impossible à normaliser : dans les notes, à vérifier) |  |
| Villes | multi_select | 69 / 69 (100 %) | client_villes, ville_indifferente, villes_hors_catalogue (Peu importe : ville_indifferente ; hors catalogue : villes_hors_catalogue) | Reims : 39, Peu importe : 9, Troyes : 14, Nancy : 6, Toulouse : 23, Amiens : 15, Châlons : 2, Paris : 0, Châlons en Champagne : 0, Niort : 1 |

## Clients Capsul (`clients_capsul`)

107 pages hors corbeille (repère : 107).

| Colonne | Type | Remplie | Destination ou écart | Valeurs |
|---|---|---|---|---|
| Attribution | people | 83 / 107 (78 %) | clients.charge_id (vide ou ancien collaborateur : aucun chargé (liste « à attribuer »), le nom reste dans import_notion) | 6 personnes différentes |
| Budget | number | 107 / 107 (100 %) | clients.budget (propriété nombre : aucun texte à interpréter) | somme 24 010 000 €, de 60 000 € à 1 000 000 € |
| Date d'entrée | date | 92 / 107 (86 %) | clients.date_signature_contrat | du 2022-06-01 au 2025-02-09 |
| E-mail | email | 73 / 107 (68 %) | contacts.email (personne principale, ou une adresse par personne) (en minuscules ; plusieurs adresses (espace, « / », « ; », « , » ou « et ») : réparties entre les personnes, par le prénom lu dans l'adresse puis dans l'ordre, à vérifier (décision d'Alvin du 9 décembre 2026, regles.ts) ; invalide : anomalie bloquante) | 7 champ(s) à plusieurs adresses, découpées |
| État client | status | 107 / 107 (100 %) | écartée : remplacé par une règle : Terminé si toutes les opérations du client sont terminées, sinon Libre | Standby : 14, Libre : 12, Sous proposition : 3, Sous offre : 0, Sous projet : 39, Terminé : 39 |
| Informations | rich_text | 41 / 107 (38 %) | clients.notes | jusqu'à 270 caractères |
| Nom | formula | 105 / 107 (98 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom | formula | 107 / 107 (100 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom et nom | title | 107 / 107 (100 %) | clients.nom, contacts (prenom, nom) (nom tel quel ; personnes découpées sur « et », « / », « & », « , » et « + » ; société détectée (SCI, SARL, SAS) : type_client societe, à vérifier) | jusqu'à 34 caractères |
| Projets | relation | 0 / 107 (0 %) | écartée : relation vers l'ancienne base « Projets » de 2024, écartée par la spécification |  |
| Téléphone | phone_number | 30 / 107 (28 %) | contacts.telephone (personne principale) (E.164 ; impossible à normaliser : dans les notes, à vérifier) |  |
| Villes | select | 97 / 107 (91 %) | client_villes, ville_indifferente, villes_hors_catalogue (une seule ville par client dans cette base) | Reims : 47, Peu importe : 27, Troyes : 11, Nancy : 0, Toulouse : 6, Amiens : 5, Châlons : 1 |

## Interactions client (`interactions`)

5 pages hors corbeille (repère : 5).

| Colonne | Type | Remplie | Destination ou écart | Valeurs |
|---|---|---|---|---|
| Client | relation | 3 / 5 (60 %) | activites.client_id (relation vers « Clients Capsul », par correspondances) | 3 liens |
| Créé par | people | 5 / 5 (100 %) | activites.donnees (auteur gardé en texte (événement sans auteur)) | 4 personnes différentes |
| Date | date | 5 / 5 (100 %) | activites.created_at (événement daté de l'interaction) | du 2023-11-26 au 2025-04-23, 5 avec heure |
| Nom | title | 3 / 5 (60 %) | activites (événement import_notion), texte (avec le texte de la page) | jusqu'à 33 caractères |
| Type | select | 3 / 5 (60 %) | activites.donnees (Appel client, Demande du client) | Appel client : 2, Demande du client : 1 |

## Liste Clients - Assurance de prêt / Fiscalité (`campagne_partenaires_2025`)

87 pages hors corbeille (repère : 87).

| Colonne | Type | Remplie | Destination ou écart | Valeurs |
|---|---|---|---|---|
| Assurance prêt | status | 87 / 87 (100 %) | clients.import_notion.campagne_partenaires_2025.assurance_emprunteur | Pas commencé : 9, Contacté par msg : 19, A répondu : 2, Contacté par mail : 26, Hors jeu : 28, Terminé : 3 |
| Date d'entrée | date | 48 / 87 (55 %) | écartée : copie, Clients Recherche fait foi | du 2023-02-13 au 2025-02-09 |
| E-mail | email | 85 / 87 (98 %) | rapprochement du client (mail identique) (plusieurs adresses : chacune sert au rapprochement (regles.ts)) | 5 champ(s) à plusieurs adresses, découpées ; 1 mail(s) invalide(s) : anomalie bloquante |
| État | status | 87 / 87 (100 %) | clients.import_notion.campagne_partenaires_2025.statut (statut général de la campagne, gardé avec les deux autres (décision d'Alvin du 9 décembre 2026)) | Pas commencé : 62, Contacté par email : 24, Pas intéressé : 0, A répondu : 1 |
| État client | status | 87 / 87 (100 %) | écartée : copie de l'état client, Clients Recherche fait foi | Standby : 0, Libre : 0, Sous proposition : 0, Sous offre : 0, Sous projet : 18, Terminé : 69 |
| Fiscalité | status | 87 / 87 (100 %) | clients.import_notion.campagne_partenaires_2025.expert_comptable | Pas commencé : 47, Contacté par msg : 21, Contacté par mail : 1, Hors-jeu : 8, Terminé : 10 |
| Nom | formula | 86 / 87 (99 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom | formula | 87 / 87 (100 %) | écartée : formule tirée de « Prénom et nom » |  |
| Prénom et nom | title | 87 / 87 (100 %) | rapprochement du client (mêmes règles que les bases clients) | jusqu'à 34 caractères |
| Projets | relation | 0 / 87 (0 %) | écartée : relation vers l'ancienne base « Projets » de 2024, écartée par la spécification |  |
| Téléphone | phone_number | 12 / 87 (14 %) | écartée : sert seulement à vérifier le rapprochement |  |
| Villes | multi_select | 87 / 87 (100 %) | écartée : copie, Clients Recherche fait foi | Reims : 52, Peu importe : 1, Troyes : 16, Nancy : 1, Toulouse : 7, Amiens : 5, Châlons : 3, Epernay : 1, Dijon : 1, Epinal : 1 |
