# La bascule : de Notion à Capsul Studio

Pour Alvin. Ce qu'on fait avant, le vendredi soir (J0) et le lundi, dans l'ordre. Les commandes sont en annexe : c'est Claude qui les lance, depuis ton iMac.

```
Notion  ──lire, importer, ranger les fichiers──▶  recette  ──une seule copie──▶  production
                                                     ▲
                                        Lucas et l'équipe corrigent ici
```

- **La recette fait foi.** Ce que l'équipe y a corrigé, renommé ou supprimé reste tel quel, même si Notion dit autre chose.
- **La production n'est jamais remplie depuis Notion.** Elle reçoit une copie de la recette, en une fois.
- **Rien n'est écrit par surprise.** Chaque étape commence par une simulation, qui compte tout sans rien écrire.
- **Une étape interrompue se relance**, telle quelle, sans doublon.
- **Une copie ratée se défait**, tant que personne ne s'est servi du suivi en production (section 5).

## 1. Avant le jour J

| | Quoi | Qui | État |
|---|---|---|---|
| 1 | Accord de protection des données de Supabase : rien à signer, il fait partie de leurs conditions (vérifié le 29 décembre 2026). En garder une copie en PDF dans SharePoint, et vérifier que la facturation est au nom de Capsul France | Alvin | 2 minutes |
| 2 | Les 300 fichiers de Notion rangés dans la recette | Claude, sur l'iMac | à faire, avec ton accord |
| 3 | Répétition complète sur une base jetable (section 2) | Claude, sur l'iMac | à faire, avec ton accord |
| 4 | Chaque référent prépare ses dossiers ouverts sur la recette | l'équipe | en cours |
| 5 | Secrets de production dans Vercel et Supabase (`docs/v2/sprint-3/README.md`, section 6), avant les migrations : sans eux, les tâches planifiées notent un incident à chaque appel | Alvin | avant J0 |
| 6 | Le code sur `main`, drapeau éteint : personne ne voit de différence | Claude | quand tu le décides |
| 7 | Les 10 migrations en attente appliquées en production : même chose | Claude | quand tu le décides |
| 8 | Date annoncée à l'équipe, trois jours avant au moins ; plus aucun changement de structure dans Notion | Alvin, Lucas | J-3 |

## 2. La répétition, sur une base jetable

Une base Supabase temporaire joue la production. On y fait exactement ce qu'on fera le jour J, avec les vraies données, puis on la supprime. Elle est facturée à l'heure.

| | Quoi |
|---|---|
| 1 | Créer la base jetable, dans l'état de la production d'aujourd'hui |
| 2 | Lui appliquer les 10 migrations en attente |
| 3 | Y mettre les mêmes comptes et les mêmes villes que la production |
| 4 | Copier la recette : simulation, puis pour de vrai. Tous les contrôles au vert, durée notée |
| 5 | Couper une copie en plein milieu, puis la relancer |
| 6 | Défaire la copie, puis la refaire |
| 7 | Supprimer la base jetable et ses clés |

Déjà fait en local le 29 décembre 2026, avec des données inventées aux vraies tailles : voir `docs/v2/sprint-5/README.md`, section 9.

## 3. Le vendredi soir (J0)

| | Quoi | Qui | Ce que tu dois voir |
|---|---|---|---|
| 1 | **Notion en lecture seule** : accès « Peut lire » pour l'équipe, et un bandeau « Utiliser Capsul Studio ». Puis l'export complet, à ranger dans SharePoint | Alvin | Plus personne ne peut y écrire ; l'export arrive par mail |
| 2 | **Dernière lecture de Notion**, import et fichiers dans la recette | Claude | Contrôles au vert, « 0 impossible à reprendre » |
| 3 | **Relecture** des trois rapports : import, corrections, fichiers | Alvin, Lucas | Rien d'inattendu ; sinon on corrige dans la recette |
| 4 | **Recette fermée** : ses comptes désactivés, sauf Lucas et toi, qui n'y écrivez plus. Sans cela, quelqu'un continuerait lundi sur l'ancienne adresse et perdrait ses saisies | Claude, avec ton accord | Les autres y voient « Compte en attente d'activation » |
| 5 | Tu colles les deux clés de la production sur l'iMac (section 6) | Alvin | |
| 6 | **Copie vers la production** : simulation, puis pour de vrai | Claude | Le même nombre de clients, d'opérations, de documents des deux côtés |
| 7 | **Le drapeau s'allume** : `SUIVI_ACTIF = true` dans les variables de production de Vercel, puis redéploiement | Alvin | « Aujourd'hui », « Opérations » et « Clients » dans le menu de studio.capsul-france.com |
| 8 | **Vérification** sur le vrai site : 10 opérations en cours, 5 terminées, 5 clients, quelques documents | Lucas, Alvin | Les mêmes que sur la recette |
| 9 | Tu retires les deux clés de la production de l'iMac | Alvin | |

Si la copie s'arrête, le message dit pourquoi et rien n'est écrit : on corrige, on relance. Si quelqu'un a écrit sur la recette pendant la copie, elle le voit et s'arrête aussi. Un document dont le fichier manque est nommé dans un fichier à part : on l'ajoute de nouveau dans Studio, on met l'ancien à la corbeille, on relance.

Les modèles de mails et les signatures de chacun sont copiés aussi. Les mails de la recette, simulés, ne le sont pas, ni les fiches parties avec eux.

La copie dit aussi ce qu'elle laisse de côté : une ville ou une fiche d'analyse créée sur la recette, un compte dont la fonction diffère. Elle range sur l'iMac une photo complète du suivi, à garder dans SharePoint avec l'export de Notion.

## 4. Le lundi

- **7 h 30** : chacun reçoit son premier mail du matin.
- **9 h 30** : 30 minutes de prise en main, sur téléphone.
- Dans la semaine, chaque chargé :
  - prend ses clients « à attribuer » et complète les dates qui manquent ;
  - **rattache ses fiches d'analyse** : la copie donne la liste de celles qui sont à la même adresse qu'une opération ouverte (14 opérations sur 34 au 29 décembre 2026). Rien n'est relié tout seul : une fiche rattachée devient lisible par toute l'équipe.

## 5. Si ça ne va pas

- **Une erreur vue le soir, à la vérification** : on défait la copie (une commande, avec ton accord), on corrige la recette, on recopie. La commande refuse dès que quelqu'un s'est servi du suivi en production : rien de saisi ne peut se perdre.
- **Jusqu'au lundi 9 h** : on éteint le drapeau (`SUIVI_ACTIF`), on redéploie, on rouvre Notion en écriture. L'application redevient celle de vendredi, et Studio n'envoie plus aucun mail. Les données copiées restent en production, invisibles ; la même commande les retire avant de recommencer un autre jour.
- **Après** : les saisies du lundi seraient perdues, on corrige donc dans Studio.
- Les fiches d'analyse, les photos et les PDF ne sont jamais touchés par la bascule.

## 6. Les clés

Toujours collées par toi, dans le fichier `.env.local` du dossier `capsul-studio-reprise` de l'iMac. Jamais dans une conversation.

| Clé | Quand | Où la trouver |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` : clé secrète de la **recette** | avant les fichiers de Notion | Supabase, branche recette, Settings, API Keys |
| `DATABASE_URL_REPETITION`, `SUPABASE_SERVICE_ROLE_KEY_REPETITION` : la **base jetable** | la répétition, puis à retirer | Supabase, la base jetable : Connect, puis Settings, API Keys |
| `DATABASE_URL_PRODUCTION`, `SUPABASE_SERVICE_ROLE_KEY_PRODUCTION` : la **production** | le soir de J0 seulement, puis à retirer | Supabase, projet capsul-studio : Connect, puis Settings, API Keys |

- Dans « Connect », prendre « Direct connection » ou « Session pooler », jamais « Transaction pooler », et remplacer `[YOUR-PASSWORD]` par le mot de passe de la base. S'il n'est plus connu : Settings, Database, « Reset database password ». L'application ne s'en sert pas.
- Les scripts disent tout de suite si une clé ou une adresse est mal collée, publique, ou celle d'un autre projet.

## 7. Après la bascule

- **Les mails depuis Studio** : tant qu'Outlook n'est pas relié, les boutons « Mail » ouvrent Outlook, comme avant. Le réglage se fait quand tu veux, avant ou après (`docs/v2/sprint-5/reglage-outlook.md`).
- **Une fois par mois**, la sauvegarde des documents : les sauvegardes de Supabase ne contiennent pas les fichiers. Une commande à lancer dans le Terminal, vers un dossier réservé aux admins ; elle demande la clé, ne l'enregistre pas, et ne copie que ce qui est nouveau.
- **La recette** garde de vraies données de clients : la vider ou la supprimer quand la production a fait ses preuves, avec ton accord.
- **Notion** reste en lecture seule trois mois, puis ses bases sont archivées et l'export rangé dans SharePoint.

## Annexe : les commandes

Depuis `~/Desktop/capsul-studio-reprise`, à jour de la branche de travail.

```bash
# Fichiers de Notion (avant J0), et étape 2 du jour J
npx tsx scripts/reprise-notion/lire.ts
npx tsx scripts/reprise-notion/rapprocher.ts                             # nouveaux cas à trancher, décisions déjà prises comprises
npx tsx scripts/reprise-notion/importer.ts --cible recette               # simulation ; --appliquer pour écrire
npx tsx scripts/reprise-notion/fichiers.ts --cible recette               # simulation ; --appliquer pour ranger

# Répétition (section 2), puis étape 6 du jour J
npx tsx scripts/reprise-notion/copier-vers-production.ts --repetition <référence de la base jetable>   # simulation ; --appliquer
npx tsx scripts/reprise-notion/copier-vers-production.ts                 # simulation ; --appliquer pour écrire

# Défaire une copie (section 5), avec les mêmes clés
npx tsx scripts/reprise-notion/retirer-copie.ts                          # simulation ; --appliquer, et --repetition <référence> sur la base jetable

# Chaque mois (Alvin, dans le Terminal)
npx tsx scripts/sauvegarder-documents.ts <dossier>
```

Le détail de chaque script : `scripts/reprise-notion/README.md`.
