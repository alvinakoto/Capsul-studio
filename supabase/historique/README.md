# Historique des migrations de 2026 (archive)

Ce dossier garde une copie des 12 migrations enregistrées en production entre juillet et novembre 2026 (table `supabase_migrations.schema_migrations`), appliquées à l'époque par `apply_migration`. Elles ne servent plus à construire une base : elles supposent que `projects`, `users`, `project_images` et `config` existent déjà, alors que ces tables ont été créées à la main dans le dashboard. Rejouées sur une base vierge, elles échouent dès la deuxième.

Elles sont remplacées par `supabase/migrations/20261203100000_schema_initial.sql`, qui reproduit tout le schéma de production. **Ne jamais les rejouer**, ni les recopier dans `supabase/migrations/`. Ce dossier est volontairement en dehors de `supabase/migrations/` : ni la CLI Supabase, ni le banc de tests (`test/rls/lancer.sh`), ni les branches ne les lisent.

Ce que contient chaque fichier :
- le nom `<version>_<nom>.sql` de la ligne d'historique ;
- une ligne d'en-tête qui rappelle qu'il s'agit d'une archive ;
- le texte enregistré en production, à l'identique, terminé par un point-virgule.

Deux fichiers sont expurgés, ce que leur en-tête indique : `20261012142317_add_users_phone.sql` (adresses et numéros de téléphone) et `20261013102307_normalize_users_full_name_casing.sql` (adresses et noms complets). Dans ce dernier, le texte d'origine se terminait par un commentaire : un point-virgule seul a été ajouté sur la dernière ligne.

Vérification faite le 3 décembre 2026 : chaque fichier, une fois retirés l'en-tête et ces ajouts, a la même empreinte md5 que le texte de production (expurgé de la même façon).

Le texte d'origine, données personnelles comprises, reste en production : dans `supabase_migrations.schema_migrations` jusqu'à la bascule, puis dans `supabase_migrations.schema_migrations_archive_20261203`. La bascule est décrite dans `docs/v2/sprint-1/historique-migrations.md`.

Ce dossier ne contient que ces 12 fichiers et ce README.
