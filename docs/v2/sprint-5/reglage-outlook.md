# Relier Studio à Outlook, pas à pas

**30 minutes de réglage, une seule fois, puis jusqu'à 2 heures d'attente chez Microsoft.** À faire après la recette des mails
simulés. Je t'accompagne : à chaque étape, dis-moi « fait » ou envoie-moi ce que tu vois.

## Ce que ça change

- Un mail écrit dans Studio partira **de la boîte Outlook de la personne**. Il sera dans ses éléments envoyés, et le client répondra dans Outlook.
- Studio pourra **envoyer, jamais lire**, et seulement depuis les boîtes d'un groupe, « Studio expéditeurs ». C'est Microsoft qui l'impose, pas Studio.
- **Aucun mot de passe** n'est créé ni gardé. Vercel prouve à Microsoft que la demande vient bien de Studio, à chaque envoi.

## Avant de commencer

- Ton compte administrateur Microsoft 365.
- Un Mac sous macOS 15 ou plus récent.
- Les adresses des personnes qui écriront depuis Studio. On commence avec **la tienne seulement**.
- De mon côté : je lis dans le journal de la preview ce que Vercel présente à Microsoft, pendant ta recette simulée. L'émetteur, le sujet et l'audience du tableau de l'étape 1 doivent s'y retrouver à la lettre. Sinon, je corrige le tableau avant que tu commences.

## Étape 1. Créer l'application chez Microsoft (10 min)

Sur `entra.microsoft.com`, avec ton compte administrateur.

1. **Inscriptions d'application**, puis **Nouvelle inscription**. Nom : `Capsul Studio`. Type de compte : **locataire unique**, c'est-à-dire ta société seulement. Rien d'autre à remplir. **Inscrire**.
2. Sur la page qui s'ouvre, copie deux lignes dans un bloc-notes : **ID d'application (client)** et **ID d'annuaire (locataire)**. Ce ne sont pas des secrets.
3. **Autorisations d'API** : supprime la ligne **User.Read**, et **n'ajoute rien**. Une autorisation Mail.Send donnée ici vaudrait pour toutes les boîtes de la société.
4. **Certificats et secrets**, onglet **Informations d'identification fédérées**, **Ajouter des informations d'identification**. Scénario : **Autre émetteur**. Copie ces valeurs à la lettre :

   | Champ | Valeur |
   | --- | --- |
   | Émetteur | `https://oidc.vercel.com/capsul-studio` |
   | Identificateur de sujet (ou « Valeur ») | `owner:capsul-studio:project:capsul-studio:environment:preview` |
   | Nom | `vercel-preview` |
   | Audience (à modifier) | `https://vercel.com/capsul-studio` |

5. Retour au menu : **Applications d'entreprise**, **Capsul Studio**. Copie **ID d'application** et **ID d'objet** de cette page. L'ID d'objet n'est pas le même que sur la page d'avant : c'est celui-ci qu'il faut. Le plus sûr pour y arriver : sur la page de l'inscription, à droite, le lien de la ligne « Application gérée dans l'annuaire local ».

## Étape 2. Donner le droit d'envoyer, à ta boîte seulement (10 min)

1. Installe PowerShell 7.6, l'outil de Microsoft : paquet `osx-arm64` pour un Mac à puce Apple, `osx-x64` pour un Mac Intel (`https://aka.ms/powershell-release?tag=stable`). Double-clic, puis suivre.
2. Ouvre le Terminal, tape `pwsh`, puis :

   ```
   Install-Module ExchangeOnlineManagement -Scope CurrentUser
   ```

   S'il demande une confirmation (« Untrusted repository »), tape `Y`.

3. Je t'envoie le fichier `regler-outlook.ps1`, en `.txt` si l'app refuse de le télécharger (`mv` lui rend son nom). Lance-le (glisse le fichier dans la fenêtre après `pwsh`) :

   ```
   pwsh regler-outlook.ps1
   ```

4. Le navigateur s'ouvre : connecte-toi. Le script demande les deux identifiants de l'étape 1.5, puis les boîtes : **ton adresse seulement**.
5. Il montre ce qu'il va faire. Tape `oui`. À la fin, il doit écrire **« Tout est en place. »**

S'il répond `AADServicePrincipalNotFound`, l'ID d'objet est celui de l'autre page : reprendre l'étape 1.5, puis relancer.

S'il parle de réglages personnalisés en préparation, c'est la première fois que ta société règle ce genre de chose : on attend une heure et on relance. S'il annonce des écarts juste après avoir créé le groupe : cinq minutes. Il reprend où il en était.

## Étape 3. Prévenir Studio (je m'en occupe, avec ton accord)

Quatre variables dans Vercel, sur la preview seulement, puis un redéploiement :

| Variable | Valeur |
| --- | --- |
| `MAILS_OUTLOOK` | `essai` |
| `MAILS_BOITE_ESSAI` | ton adresse |
| `GRAPH_TENANT_ID` | ID d'annuaire (étape 1.2) |
| `GRAPH_CLIENT_ID` | ID d'application (étape 1.2) |

En mode essai, **chaque mail part de ta boîte vers ta boîte**, quel que soit le client choisi. Aucun client ne reçoit rien.

## Étape 4. Attendre

Microsoft met 30 minutes à 2 heures à tenir compte de l'étape 2. On fait autre chose.

## Étape 5. Le mail d'essai

Sur la preview, écris à un client, avec une fiche jointe et ta signature. Puis vérifie :

- [ ] le mail arrive chez toi, avec « [Essai] » devant l'objet ;
- [ ] il est dans tes **éléments envoyés** ;
- [ ] la fiche s'ouvre, la signature est belle, sur l'ordinateur et sur l'iPhone ;
- [ ] **contrôle important** : je remplace `MAILS_BOITE_ESSAI` par une boîte hors du groupe. Studio doit répondre « Votre boîte Outlook n'est pas encore reliée ».

## Étape 6. Pour de vrai, après la bascule

1. Dans Vercel, je repasse la preview en `simulation`.
2. Entra, même endroit qu'à l'étape 1.4 : ajoute un second justificatif, identique, avec `vercel-production` comme nom et `owner:capsul-studio:project:capsul-studio:environment:production` comme sujet. Puis **supprime `vercel-preview`** : la preview ne pourra plus rien envoyer.
3. Relance le script avec **toutes les adresses**, séparées par des virgules. Puis attends de nouveau, jusqu'à deux heures : avant, Microsoft peut refuser les nouvelles boîtes.
4. Dans Vercel, en production : `MAILS_OUTLOOK` = `reel`, et les deux identifiants. Pas de `MAILS_BOITE_ESSAI`. Redéploiement. Les pages ouvertes avant refusent d'envoyer et demandent à être rechargées.
5. Crée un seul client d'essai pour toute l'équipe, « ESSAI Capsul », de type « Interne », avec chacun de vous parmi ses personnes, et une adresse Gmail à toi. Chacun met sa signature, puis s'y envoie un premier mail. Regarde-le chez Gmail, et dans Outlook sur un PC si l'un de vous en a un. Passe ensuite ce client en « OFF » : il quitte les listes. Un client ne se supprime pas.

## Plus tard

- **Ajouter ou retirer quelqu'un** : relancer le script avec la nouvelle liste complète. Il montre les entrées et les sorties avant d'agir.
- **Tout arrêter, tout de suite** : dans Vercel, retirer `MAILS_OUTLOOK` et redéployer. Les boutons rouvrent Outlook, comme avant. Pour couper aussi côté Microsoft : Entra, **Applications d'entreprise**, **Capsul Studio**, **Propriétés**, « Activé pour que les utilisateurs se connectent ? » sur **Non**.
- **Tout défaire** : `pwsh regler-outlook.ps1 -Retirer`, puis supprimer l'application dans Entra. Microsoft met jusqu'à deux heures à en tenir compte ; l'arrêt immédiat, c'est la variable de Vercel.

## Si ça ne marche pas

Studio dit toujours quoi faire à la personne qui écrit, et le journal de Vercel garde la raison, sans adresse ni texte.

| Ce que dit Studio | Ce qui se passe | Quoi faire |
| --- | --- | --- |
| « Votre boîte Outlook n'est pas encore reliée à Studio » | La boîte n'est pas dans le groupe, ou Microsoft n'en tient pas encore compte | Vérifier le groupe ; attendre 2 heures après un changement |
| « Votre boîte Outlook est introuvable chez Microsoft » | L'adresse du compte Studio n'est pas le nom de connexion Microsoft de la personne | La corriger dans son compte Studio ; le script donne la bonne |
| « La liaison avec Outlook ne répond pas » | Une valeur de l'étape 1.4 ou de l'étape 3 est mal copiée, ou vient d'être posée | Attendre 10 minutes. Sinon le journal montre ce que Studio présente, à comparer lettre à lettre |
| « Votre boîte Outlook est pleine, ou a atteint sa limite d'envoi du jour » | C'est Microsoft qui le dit, pour cette boîte | Vider la corbeille et les gros mails, ou attendre le lendemain |
| « Microsoft est trop sollicité » | Trop de demandes en même temps | Réessayer dans une minute |
| « Microsoft a refusé une adresse. Vérifiez-les : … » | Une adresse est mal écrite | La corriger sur la fiche du client, ou dans la ligne « Copie » |
| « L'envoi depuis Studio a été réglé autrement » | La page était ouverte avant un changement de `MAILS_OUTLOOK` | La recharger ; le texte est gardé |
| « Impossible de savoir si le mail est parti » | Microsoft n'a pas répondu à temps | Attendre deux minutes, regarder dans ses éléments envoyés, puis dire « il est parti » ou « le reprendre » |
