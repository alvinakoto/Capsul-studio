-- Annulation de la migration v2_socle (sprint 1 de la v2 : socle). À appliquer par apply_migration sous le nom
-- annulation_socle, en dernier, après annulation_squelette. Ce fichier porte la version de la migration qu'il
-- annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier).
--
-- Quand s'en servir : en dernier recours, quand le socle casse l'application en service (fiches, photos, villes,
-- inscription, connexion) et qu'aucune migration corrective ne peut passer à temps. Elle ramène le schéma
-- exactement à la migration de base 20261203100000_schema_initial.sql : mêmes empreintes que la production du
-- 3 décembre 2026 (test/rls/empreintes.sql), et plus de trigger on_auth_user_email_change sur auth.users (que
-- les empreintes ne couvrent pas).
--
-- ATTENTION : elle rouvre les failles d'avant la v2 que le socle fermait.
--   - Tout compte connecté liste, dépose et supprime n'importe quel fichier du bucket project-images (les photos
--     des fiches de ses collègues), par les policies « to public » d'origine.
--   - Tout compte connecté ajoute et modifie les villes du catalogue.
--   - Une inscription avec n'importe quelle adresse, hors du domaine capsul-france.com et même par appel direct à
--     l'API, crée un compte qui a aussitôt ces droits : il n'y a plus de compte inactif. Un changement d'adresse
--     de connexion n'est plus contrôlé, ni recopié dans users.email.
--   - Un compte désactivé pendant la v2 et resté là (même banni, dès que le bannissement est levé) retrouve ces
--     droits, et un admin désactivé ses droits d'admin (toutes les fiches, tous les comptes) : d'où le garde-fou
--     des comptes inactifs ci-dessous.
--   - L'identifiant d'une fiche redevient modifiable depuis l'API, et une fiche peut de nouveau être créée sous
--     l'identifiant d'un dossier de photos encore occupé.
--   - L'annuaire de l'équipe n'est plus lisible (chacun lit sa ligne de users, les admins toutes) ;
--     handle_new_user retrouve son search_path « public ».
--   Après l'annulation, couper les inscriptions (Authentication, réglage « Allow new users to sign up ») tant que
--   le socle n'est pas rétabli.
--
-- Prérequis :
--   - annulation_rpc_clients, annulation_droits_clients et annulation_squelette appliquées : le script refuse
--     tant qu'un objet de ces migrations existe, en donnant l'ordre des annulations qui restent ;
--   - aucun objet d'une migration plus récente ni posé à la main depuis le dashboard : le script refuse en les
--     nommant (voir les garde-fous) ;
--   - aucune version de l'application en service qui lise users.actif ou users.fonctions (écran d'attente,
--     estAdministrateur, libellé « Admin ») : sans ces colonnes, la lecture de users échoue (42703) pour tout le
--     monde. Redéployer d'abord une version qui ne les lit pas ;
--   - relever avant l'annulation, hors du dépôt (requêtes du README, section 2) : qui est actif et les fonctions
--     de chacun, et les lignes de private.fiches_supprimees. Les comptes inactifs sont bannis comme dit
--     ci-dessous ; une nouvelle application du socle active tous les comptes, vide les fonctions et repart d'une
--     table private.fiches_supprimees vide : on les repose alors d'après ces relevés. Elle laisse les
--     bannissements en place : une fois les comptes redésactivés, on lève celui des comptes qui doivent se
--     reconnecter, un inscrit en attente ou un compte qu'un admin réactive (README, section 9) ; sinon un tel
--     compte, une fois activé, reste banni, et Auth refuse sa connexion.
--
-- Ce qui est perdu :
--   - users.actif (qui est activé, qui est désactivé) et users.fonctions ;
--   - private.fiches_supprimees : le dernier propriétaire de chaque fiche supprimée. Les fichiers restés dans le
--     dossier d'une fiche supprimée ne sont pas touchés (et tout compte connecté peut de nouveau les effacer) ;
--     un compte qui a supprimé une fiche peut de nouveau se supprimer. Si le socle est rétabli sans reposer ces
--     lignes, le dernier propriétaire d'une telle fiche ne peut plus vider son dossier (seuls les admins et
--     l'auteur de chaque fichier le peuvent) ;
--   - le trigger on_auth_user_email_change (auth.users), les triggers b_projects_avant et c_fiche_supprimee
--     (projects), les 12 fonctions du socle, les 19 policies du socle (remplacées par les 16 de la migration de
--     base), les versions durcies de private.is_admin() et de public.handle_new_user() ;
--   - les extensions pg_trgm et unaccent, si plus rien ne s'en sert ; sinon elles restent, avec un avis.
--   Les fonctions des comptes et les lignes de private.fiches_supprimees sont effacées sans refus : elles se
--   reposent à la main d'après les relevés, et les fonctions sont presque toujours posées (étape qui suit le
--   socle), un refus forcerait donc chaque annulation. Un avis les compte (« effacés avec le socle, sans
--   refus »), que apply_migration n'affiche peut-être pas : les relevés sont la vraie garantie.
--   Le droit d'exécution de public sur private.villes_avant_ecriture() et private.villes_propager_nom(), retiré
--   par le socle, est rendu : ce sont des fonctions de trigger, qu'on ne peut pas appeler directement, et le
--   catalogue redevient ainsi identique à celui de la production avant la v2.
--
-- Garde-fous :
--   - refus, sans rien changer, tant qu'un compte est inactif (users.actif = false, compte inscrit en attente
--     d'activation ou désactivé) : l'annulation lui rendrait les droits d'avant la v2 (ses fiches, toutes les
--     villes, tout le bucket project-images). Un admin désactivé redevient même admin, avec toutes les fiches et
--     tous les comptes : la private.is_admin() de la migration de base ne regarde pas actif. Les comptes inactifs
--     sont comptés une première fois avec les autres garde-fous, puis de nouveau juste après le verrouillage de
--     users (section 3 du script) : une désactivation validée entre les deux est vue. Les bannir tous (API
--     d'administration d'Auth, ban_duration : README, section 6) et attendre l'expiration de leurs jetons (une
--     heure par défaut) ; ne jamais les supprimer (on désactive, on ne supprime pas), sauf décision explicite
--     d'Alvin pour un compte qui n'a aucune fiche, n'en a supprimé aucune et n'est pas cité par un export des
--     tables du suivi (comptes_cites.csv). Puis ajouter juste après les deux lignes de bornes la ligne
--       set local capsul.annulation_forcee = 'on';
--     et appliquer ce texte-là (il est alors celui que l'historique enregistre et que l'on copie dans
--     supabase/migrations/), juste après avoir vérifié que ce texte-ci, sans réglage, refuse en nommant
--     exactement les comptes bannis (README, section 4) : sinon un compte a changé d'état depuis la liste des
--     comptes bannis (désactivé, ou réactivé par un admin), et cette liste et les relevés, d'après lesquels se
--     fait le rétablissement, le suivent avant un nouveau contrôle (même section). Le réglage ne fait passer que
--     ce garde-fou. Si Alvin a fait supprimer tous les comptes inactifs, il n'en reste aucun : ce texte-ci passe
--     alors sans réglage, et c'est lui qu'on applique et qu'on copie ; il efface comme toujours, sans refus, les
--     fonctions des comptes et les lignes de private.fiches_supprimees (voir « Ce qui est perdu ») ;
--   - refus, jamais forçable, si l'annulation est jouée une seconde fois, sur une base où le socle n'est pas
--     appliqué, avant les annulations des migrations suivantes, ou en présence d'un objet inattendu :
--       - une policy de projects, project_images, villes, users ou storage.objects qui n'est ni du socle ni de la
--         migration de base, un trigger inconnu sur projects, project_images, villes ou users ;
--       - une fonction, une table, une vue ou une séquence de public ou de private hors de la migration de base et
--         du socle (une fonction qui cite une fonction du socle dans son corps n'enregistre aucune dépendance :
--         cette liste la voit) ;
--       - un objet que PostgreSQL enregistre comme dépendant d'une fonction du socle, de users.actif, de
--         users.fonctions, de private.fiches_supprimees, de son type de ligne ou du type tableau de celui-ci (vue,
--         policy, contrainte, colonne générée, publication qui liste la colonne, colonne ou fonction qui prend ce
--         type...) ;
--       - un objet posé sur users.actif ou users.fonctions, que la suppression des colonnes emporterait sans rien
--         dire : index (colonne, expression ou condition), statistique étendue, contrainte, séquence liée à la
--         colonne. Seuls sont attendus la contrainte users_fonctions_check et le défaut de chaque colonne ;
--       - une table qui hérite de users, ou une colonne d'une autre table dont le type est la ligne de users
--         (directement, en tableau, par un domaine, par un type plage ou multiplage, ou par un type composite qui
--         la contient : type créé par create type, ou type de ligne d'une vue, d'une table, d'une vue matérialisée
--         ou d'une table étrangère, et toute combinaison de ces formes), quel que soit son schéma : la suppression
--         des colonnes leur retirerait aussi actif et fonctions, avec leurs valeurs, sans refus. Une vue
--         matérialisée qui reprend la ligne de users est refusée de même.
--     Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait une
--     fonction du socle, users.actif ou users.fonctions dans son corps, sauf si elle sert à un trigger de
--     projects, project_images, villes ou users (la requête de la section 8 du README les cherche dans le texte
--     des fonctions) ; les objets qui appartiennent à private.fiches_supprimees (index, contraintes), qui
--     disparaissent avec elle comme son contenu ; une vue (non matérialisée) d'un autre schéma que public et
--     private (où toute vue inconnue est refusée) qui reprend la ligne entière de users (select u from
--     public.users u) : elle ne stocke rien et passe, puis rend ses lignes sans actif ni fonctions (seule une
--     colonne de son type de ligne, qui stocke des lignes entières, est refusée).
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_socle, texte de
-- ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier le texte
-- appliqué dans supabase/migrations/ sous la version que la production lui a donnée
-- (<version>_annulation_socle.sql).
--
-- Les étapes 1 à 6 de l'annulation décrites dans l'en-tête du socle sont toutes faites ici, dans un autre ordre,
-- table par table, pour l'ordre des verrous : policies (sections 2, 4, 5, 6 et 8), triggers (5 et 7), fonctions
-- recréées ou supprimées, table et colonnes (8), extensions (9). Un trigger on_auth_user_email_change déjà
-- supprimé seul (cas prévu par l'en-tête du socle si le service Auth change ses colonnes) ne gêne pas.
--
-- Verrous : bornes en tête, comme les migrations, 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour
-- toute la transaction (transaction_timeout) ; au-delà, l'annulation s'arrête sans rien changer : la relancer.
-- Jusqu'à la fin, elle verrouille les tables d'auth, de storage et de realtime (dès la première instruction sur une
-- policy, par supautils 3.4.0, corrigé en 3.4.4, une table après l'autre : connexions et envois de photos
-- attendent), puis project_images, projects, villes et users, dans l'ordre où les pages les prennent (fichiers,
-- photos, fiches, villes, comptes), et compte de nouveau les comptes inactifs juste après :
-- une page qui lit des fiches, des photos ou des fichiers puis users ne se retrouve pas en interblocage avec elle
-- (constaté sur le banc local). L'ordre des tables d'auth et de storage, lui, est celui de supautils : une
-- connexion déjà en cours (sa transaction a mis à jour auth.users et doit encore écrire un jeton ou le journal
-- d'audit), ou un envoi de photo dont le service Storage a lu le bucket et doit encore déposer le fichier dans
-- storage.objects, peut se retrouver en interblocage avec l'annulation (« deadlock detected », constaté sur le
-- banc local), comme avec la migration du socle. PostgreSQL annule alors l'une des deux transactions : la
-- connexion, qui échoue une fois sans rien enregistrer et passe quand on recommence ; ou le dépôt du fichier,
-- première requête de l'envoi : rien n'est enregistré, aucun fichier ne reste dans le dossier, et le nouvel essai
-- passe ; ou l'annulation, qui n'a rien changé : la relancer à l'identique. Laquelle dépend du moment : PostgreSQL
-- annule la première des deux qui constate l'interblocage, une seconde après le début de son attente
-- (deadlock_timeout). Sur le banc local, une connexion dont les deux écritures sont espacées de 2,5 s a échoué, et
-- de 1,5 s l'une ou l'autre ; une vraie connexion écrit son jeton quelques millisecondes après avoir mis à jour
-- auth.users, et ce sera alors sans doute l'annulation (déduction, non mesurée avec le service Auth). Dans les
-- essais du banc local, l'ajout de la ligne project_images, seconde requête de l'envoi, n'a jamais été annulé :
-- aucun fichier n'est resté sans sa ligne.
-- Une suppression de ville par un admin, pendant que l'annulation attend projects, tenue par une autre requête,
-- peut aussi se retrouver en interblocage avec elle (constaté sur le banc local) : l'une des deux échoue une fois,
-- sans rien changer, la suppression, à refaire, ou l'annulation, à relancer à l'identique. Laquelle dépend du
-- moment, comme pour une connexion : sur le banc local, l'annulation a échoué quand la suppression attendait déjà
-- depuis plus d'une seconde au moment où projects s'est libérée, et la suppression sinon.
-- Jouer en heure creuse : une requête anonyme qui attend plus de 3 s (PDF diagnostic, qui lit villes) échoue.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_fonctions_socle constant text[] := array['private.est_membre_actif()', 'private.compte_actif(uuid)',
    'private.aujourdhui()', 'private.en_reprise()', 'private.normaliser(text)', 'private.horodater()',
    'private.fiche_existe(text)', 'private.adresse_autorisee(text)', 'private.adresse_auth_modifiee()',
    'private.dernier_proprietaire(text)', 'private.noter_fiche_supprimee()', 'private.projects_avant()'];
  v_fonctions_base constant text[] := array['private.is_admin()', 'private.villes_avant_ecriture()',
    'private.villes_propager_nom()', 'public.handle_new_user()', 'public.update_updated_at()'];
  -- Policies (table:nom) du socle et de la migration de base ; projects_owner et users_select sont dans les deux.
  v_policies_socle constant text[] := array['storage.objects:project_images_fichiers_lire',
    'storage.objects:project_images_fichiers_ajouter', 'storage.objects:project_images_fichiers_modifier',
    'storage.objects:project_images_fichiers_supprimer', 'storage.objects:villes_fichiers_lire',
    'storage.objects:villes_fichiers_ajouter', 'storage.objects:villes_fichiers_modifier',
    'storage.objects:villes_fichiers_supprimer', 'public.project_images:project_images_lire',
    'public.project_images:project_images_ajouter', 'public.project_images:project_images_modifier',
    'public.project_images:project_images_supprimer', 'public.projects:projects_owner',
    'public.villes:villes_lire_equipe', 'public.villes:villes_lire_anon', 'public.villes:villes_ajouter',
    'public.villes:villes_modifier', 'public.villes:villes_supprimer', 'public.users:users_select'];
  v_policies_base constant text[] := array[
    'storage.objects:Give anon users access to JPG images in folder 1mnl3fw_0',
    'storage.objects:chargés upload et suppression 1mnl3fw_0', 'storage.objects:chargés upload et suppression 1mnl3fw_1',
    'storage.objects:chargés upload et suppression 1mnl3fw_2', 'storage.objects:villes_images_delete',
    'storage.objects:villes_images_insert', 'storage.objects:villes_images_select', 'storage.objects:villes_images_update',
    'public.project_images:project_images_via_project', 'public.projects:projects_owner', 'public.users:users_select',
    'public.villes:villes_delete', 'public.villes:villes_insert', 'public.villes:villes_select',
    'public.villes:villes_select_anon', 'public.villes:villes_update'];
  v_triggers_socle constant text[] := array['public.projects:b_projects_avant', 'public.projects:c_fiche_supprimee',
    'auth.users:on_auth_user_email_change'];
  v_triggers_base constant text[] := array['public.projects:trg_projects_updated_at',
    'public.villes:villes_avant_ecriture', 'public.villes:villes_propager_nom'];
  v_tables_suivi constant text[] := array['public.partenaires', 'public.clients', 'public.contacts',
    'public.client_villes', 'public.operations', 'public.operation_membres', 'public.operation_partenaires',
    'public.modeles_taches', 'public.activites', 'public.taches', 'public.documents', 'public.notifications',
    'public.emails', 'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_droits constant text[] := array['private.est_intervenant_client(uuid)', 'private.peut_voir_client(uuid)',
    'private.peut_modifier_client(uuid)', 'private.peut_voir_confidentiel(uuid)', 'private.peut_modifier_operation(uuid)',
    'private.figer_reprise()', 'private.clients_avant()', 'private.dater()'];
  v_oids_socle oid[];
  v_colonnes smallint[];
  -- Type de ligne de private.fiches_supprimees et son type tableau (une colonne ou une fonction qui prend l'un
  -- d'eux en dépend ; sans ce garde-fou, PostgreSQL refuserait la suppression, mais sans nommer l'objet).
  v_types_fiches constant oid[] := (select pg_catalog.array_remove(array[c.reltype, t.typarray], 0::oid)
                                      from pg_catalog.pg_class c
                                      join pg_catalog.pg_type t on t.oid = c.reltype
                                     where c.oid = pg_catalog.to_regclass('private.fiches_supprimees'));
  v_avant text;
  v_inattendus text;
  v_dependants text;
  v_lies text;
  v_inactifs text;
  v_admins_inactifs integer := 0;
  v_risque text;
begin
  select coalesce(pg_catalog.array_agg(pg_catalog.to_regprocedure(f)::oid)
                    filter (where pg_catalog.to_regprocedure(f) is not null), '{}')
    into v_oids_socle
    from pg_catalog.unnest(v_fonctions_socle) as f;
  select coalesce(pg_catalog.array_agg(a.attnum), '{}')
    into v_colonnes
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.users'::pg_catalog.regclass and a.attname in ('actif', 'fonctions') and not a.attisdropped;

  -- Le socle est-il en place ? (projects_owner et users_select existent aussi sans lui.)
  if pg_catalog.cardinality(v_oids_socle) = 0 and pg_catalog.cardinality(v_colonnes) = 0
     and pg_catalog.to_regclass('private.fiches_supprimees') is null
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where not t.tgisinternal and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_socle))
     and not exists (select 1 from pg_catalog.pg_policy p
                       join pg_catalog.pg_class c on c.oid = p.polrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies_socle)
                        and not n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies_base)) then
    raise exception 'annulation_socle refusée : le socle n''est pas en place (migration v2_socle jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Migrations suivantes encore en place, à annuler d'abord, dans l'ordre.
  select pg_catalog.string_agg(m.nom, ', ' order by m.rang)
    into v_avant
    from (values
      (1, 'annulation_rpc_clients',
       pg_catalog.to_regprocedure('public.creer_client(jsonb, jsonb, uuid[])') is not null
       or pg_catalog.to_regprocedure('public.clients_similaires(text, text[], text[])') is not null),
      (2, 'annulation_droits_clients',
       exists (select 1 from pg_catalog.unnest(v_droits) as f where pg_catalog.to_regprocedure(f) is not null)
       or pg_catalog.has_schema_privilege('service_role', 'private', 'USAGE')),
      (3, 'annulation_squelette',
       exists (select 1 from pg_catalog.unnest(v_tables_suivi) as t where pg_catalog.to_regclass(t) is not null)
       or exists (select 1 from pg_catalog.pg_attribute a
                   where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname = 'client_id'
                     and not a.attisdropped)
       or pg_catalog.to_regprocedure('private.rang_etape(text)') is not null)
    ) as m(rang, nom, en_place)
   where m.en_place;
  if v_avant is not null then
    raise exception 'annulation_socle refusée : des migrations suivantes sont encore en place. Appliquer d''abord, dans cet ordre : %. Rien n''a été changé.', v_avant;
  end if;

  -- Objets inattendus : ni de la migration de base, ni du socle.
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_inattendus
    from (
      -- policies des tables durcies par le socle
      select pg_catalog.format('policy « %s » sur %s.%s', p.polname, n.nspname, c.relname) as objet
        from pg_catalog.pg_policy p
        join pg_catalog.pg_class c on c.oid = p.polrelid
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where (n.nspname, c.relname) in (('public', 'projects'), ('public', 'project_images'), ('public', 'villes'),
                                        ('public', 'users'), ('storage', 'objects'))
         and not n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies_socle || v_policies_base)
      union all
      -- triggers de ces tables
      select pg_catalog.format('trigger %s sur %s.%s', t.tgname, n.nspname, c.relname)
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_class c on c.oid = t.tgrelid
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where not t.tgisinternal
         and n.nspname = 'public' and c.relname in ('projects', 'project_images', 'villes', 'users')
         and not n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_socle || v_triggers_base)
      union all
      -- fonctions de public et private (hors extensions)
      select pg_catalog.format('fonction %s.%s(%s)', p.pronamespace::pg_catalog.regnamespace, p.proname,
                               pg_catalog.pg_get_function_identity_arguments(p.oid))
        from pg_catalog.pg_proc p
       where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
         and not exists (select 1 from pg_catalog.pg_depend e
                          where e.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and e.objid = p.oid and e.deptype = 'e')
         and p.oid <> all (v_oids_socle)
         and p.oid <> all (select pg_catalog.to_regprocedure(f)::oid from pg_catalog.unnest(v_fonctions_base) as f
                            where pg_catalog.to_regprocedure(f) is not null)
      union all
      -- tables, vues et séquences de public et private (hors extensions)
      select pg_catalog.format('relation %s.%s', n.nspname, c.relname)
        from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
         and not exists (select 1 from pg_catalog.pg_depend e
                          where e.classid = 'pg_catalog.pg_class'::pg_catalog.regclass and e.objid = c.oid and e.deptype = 'e')
         and (n.nspname, c.relname) not in (('public', 'config'), ('public', 'project_images'), ('public', 'projects'),
                                            ('public', 'users'), ('public', 'villes'), ('private', 'fiches_supprimees'))
    ) as x;
  if v_inattendus is not null then
    raise exception 'annulation_socle refusée : objets inattendus, ni de la migration de base ni du socle (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;

  -- Objets qui dépendent d'une fonction du socle, de users.actif, de users.fonctions, de private.fiches_supprimees,
  -- de son type de ligne ou du type tableau de celui-ci (vue, policy, contrainte, colonne générée, publication qui
  -- liste la colonne, colonne ou fonction qui prend ce type... : dépendance de type « n »). Sur users.actif et
  -- users.fonctions, aussi ce que PostgreSQL supprimerait avec les colonnes sans rien dire (dépendance de type
  -- « a ») : index, statistique étendue, contrainte, séquence liée à la colonne. Hors de ceux que le script
  -- supprime lui-même : policies et triggers du socle, contrainte users_fonctions_check, défaut de chaque colonne,
  -- contraintes de private.fiches_supprimees. Une vue (ou une vue matérialisée) dépend par sa règle _RETURN : on
  -- nomme la vue. Une autre règle (create rule) se nomme elle-même, avec sa table (« rule r on table users »).
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where (d.deptype = 'n'
          or (d.deptype = 'a' and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = 'public.users'::pg_catalog.regclass and d.refobjsubid = any (v_colonnes)))
     and ((d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.refobjid = any (v_oids_socle))
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = 'public.users'::pg_catalog.regclass and d.refobjsubid = any (v_colonnes))
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = pg_catalog.to_regclass('private.fiches_supprimees'))
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass and d.refobjid = any (v_types_fiches)))
     and not exists (select 1 from pg_catalog.pg_policy p
                       join pg_catalog.pg_class c on c.oid = p.polrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where d.classid = 'pg_catalog.pg_policy'::pg_catalog.regclass and p.oid = d.objid
                        and n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies_socle))
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where d.classid = 'pg_catalog.pg_trigger'::pg_catalog.regclass and t.oid = d.objid
                        and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_socle))
     and not exists (select 1 from pg_catalog.pg_constraint k
                      where d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass and k.oid = d.objid
                        and (k.conrelid = pg_catalog.to_regclass('private.fiches_supprimees')
                             or (k.conrelid = 'public.users'::pg_catalog.regclass and k.conname = 'users_fonctions_check')))
     and not exists (select 1 from pg_catalog.pg_attrdef f
                      where d.classid = 'pg_catalog.pg_attrdef'::pg_catalog.regclass and f.oid = d.objid
                        and f.adrelid = 'public.users'::pg_catalog.regclass and f.adnum = any (v_colonnes)
                        and f.adnum = d.refobjsubid);
  if v_dependants is not null then
    raise exception 'annulation_socle refusée : des objets se servent encore du socle (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_dependants;
  end if;

  -- Tables qui héritent de users, et colonnes d'autres tables dont le type est la ligne de users (directement, en
  -- tableau, par un domaine, par un type plage ou multiplage, ou par un type composite qui la contient : type créé
  -- par create type, ou type de ligne d'une vue, d'une table, d'une vue matérialisée ou d'une table étrangère),
  -- quel que soit leur schéma : la suppression de users.actif et users.fonctions leur retirerait aussi ces colonnes
  -- et leurs valeurs, sans refus et sans dépendance enregistrée sur les colonnes. Une vue ne stocke rien : elle-même
  -- passe, seule une colonne de son type de ligne, qui stocke des lignes entières, est refusée ; une vue
  -- matérialisée stocke ses lignes, elle est refusée.
  with recursive types_lies(oid) as (
    select c.reltype from pg_catalog.pg_class c where c.oid = 'public.users'::pg_catalog.regclass
    union
    select x.oid
      from types_lies l
      cross join lateral (select t.oid from pg_catalog.pg_type t where t.typelem = l.oid or t.typbasetype = l.oid
                          union all
                          select c.reltype from pg_catalog.pg_attribute a
                            join pg_catalog.pg_class c on c.oid = a.attrelid
                           where c.relkind in ('c', 'v', 'm', 'r', 'p', 'f') and c.reltype <> 0
                             and a.atttypid = l.oid and a.attnum > 0 and not a.attisdropped
                          union all
                          select r.rngtypid from pg_catalog.pg_range r where r.rngsubtype = l.oid
                          union all
                          select r.rngmultitypid from pg_catalog.pg_range r where r.rngsubtype = l.oid) as x
  )
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_lies
    from (select pg_catalog.format('table %s.%s (hérite de users)', n.nspname, c.relname) as objet
            from pg_catalog.pg_inherits i
            join pg_catalog.pg_class c on c.oid = i.inhrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where i.inhparent = 'public.users'::pg_catalog.regclass
          union all
          select pg_catalog.format('colonne %s.%s.%s (type %s)', n.nspname, c.relname, a.attname,
                                   pg_catalog.format_type(a.atttypid, a.atttypmod))
            from pg_catalog.pg_attribute a
            join pg_catalog.pg_class c on c.oid = a.attrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where a.atttypid in (select l.oid from types_lies l) and a.attnum > 0 and not a.attisdropped
             and c.relkind in ('r', 'p', 'm', 'f')) as x;
  if v_lies is not null and pg_catalog.cardinality(v_colonnes) > 0 then
    raise exception 'annulation_socle refusée : des tables reprennent les colonnes de users (%). La suppression de users.actif et users.fonctions leur retirerait aussi ces colonnes et leurs valeurs, sans refus. Annuler d''abord la migration qui les a créées, ou les examiner si elles ont été posées à la main. Rien n''a été changé.', v_lies;
  end if;

  -- Comptes inactifs : l'annulation leur rendrait les droits d'avant la v2, et à un admin désactivé ses droits
  -- d'admin (la private.is_admin() de la migration de base ne regarde pas actif). Seul garde-fou forçable. Refus
  -- ici, avant tout verrou ; compte refait sous le verrou de users (section 3), qui donne aussi les avis.
  if 'actif' = any (select a.attname::text from pg_catalog.pg_attribute a
                     where a.attrelid = 'public.users'::pg_catalog.regclass and a.attnum = any (v_colonnes)) then
    execute 'select pg_catalog.string_agg(u.email || case when u.role = ''admin'' then '' (admin)'' else '''' end, '', ''
                                          order by u.email),
                    count(*) filter (where u.role = ''admin'')
               from public.users u where not u.actif'
       into v_inactifs, v_admins_inactifs;
  end if;
  v_risque := 'leurs fiches, toutes les villes, tout le bucket project-images'
              || case when v_admins_inactifs > 0
                      then ' ; un admin désactivé redevient admin, avec toutes les fiches et tous les comptes, car la private.is_admin() de la migration de base ne regarde pas actif'
                      else '' end;
  if v_inactifs is not null and not v_forcee then
    raise exception 'annulation_socle refusée : comptes inactifs (%). L''annulation leur rendrait les droits d''avant la v2 (%). Les bannir tous et attendre l''expiration de leurs jetons, sans les supprimer (sauf décision d''Alvin : README, section 6) ; quand ce refus nomme exactement les comptes bannis de la liste gardée (README, sections 4 et 6), ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_inactifs, v_risque;
  end if;
end $$;

-- 2. Fichiers (storage.objects) : policies d'origine ------------------------------------------------------------

-- Première instruction sur une policy : supautils verrouille ici les tables d'auth et de storage.
drop policy if exists project_images_fichiers_lire on storage.objects;
drop policy if exists project_images_fichiers_ajouter on storage.objects;
drop policy if exists project_images_fichiers_modifier on storage.objects;
drop policy if exists project_images_fichiers_supprimer on storage.objects;
drop policy if exists villes_fichiers_lire on storage.objects;
drop policy if exists villes_fichiers_ajouter on storage.objects;
drop policy if exists villes_fichiers_modifier on storage.objects;
drop policy if exists villes_fichiers_supprimer on storage.objects;

-- Une policy de la migration de base remise à la main depuis le socle (le garde-fou l'a acceptée) est supprimée
-- avant d'être recréée à l'identique ; d'ordinaire il n'y en a aucune et ce bloc ne fait rien.
do $$
declare
  r record;
begin
  for r in
    select p.polname, n.nspname, c.relname
      from pg_catalog.pg_policy p
      join pg_catalog.pg_class c on c.oid = p.polrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname || '.' || c.relname || ':' || p.polname = any (array[
             'storage.objects:Give anon users access to JPG images in folder 1mnl3fw_0',
             'storage.objects:chargés upload et suppression 1mnl3fw_0',
             'storage.objects:chargés upload et suppression 1mnl3fw_1',
             'storage.objects:chargés upload et suppression 1mnl3fw_2', 'storage.objects:villes_images_delete',
             'storage.objects:villes_images_insert', 'storage.objects:villes_images_select',
             'storage.objects:villes_images_update', 'public.project_images:project_images_via_project',
             'public.villes:villes_delete', 'public.villes:villes_insert', 'public.villes:villes_select',
             'public.villes:villes_select_anon', 'public.villes:villes_update'])
  loop
    execute pg_catalog.format('drop policy %I on %I.%I', r.polname, r.nspname, r.relname);
  end loop;
end $$;

-- Texte exact de la migration de base (section « Policies »).
create policy "Give anon users access to JPG images in folder 1mnl3fw_0" on storage.objects as permissive for select to public
  using (((bucket_id = 'project-images'::text) AND (storage.extension(name) = 'jpg'::text) AND (lower((storage.foldername(name))[1]) = 'public'::text) AND (auth.role() = 'anon'::text)));
create policy "chargés upload et suppression 1mnl3fw_0" on storage.objects as permissive for insert to public
  with check (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy "chargés upload et suppression 1mnl3fw_1" on storage.objects as permissive for delete to public
  using (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy "chargés upload et suppression 1mnl3fw_2" on storage.objects as permissive for select to public
  using (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy villes_images_delete on storage.objects as permissive for delete to authenticated
  using ((bucket_id = 'villes'::text));
create policy villes_images_insert on storage.objects as permissive for insert to authenticated
  with check ((bucket_id = 'villes'::text));
create policy villes_images_select on storage.objects as permissive for select to authenticated
  using ((bucket_id = 'villes'::text));
create policy villes_images_update on storage.objects as permissive for update to authenticated
  using ((bucket_id = 'villes'::text))
  with check ((bucket_id = 'villes'::text));

-- 3. Verrous des tables de l'application, dans l'ordre où elle les prend ----------------------------------------

lock table public.project_images, public.projects, public.villes, public.users in access exclusive mode;

-- Comptes inactifs, comptés de nouveau sous ce verrou : une désactivation validée depuis les garde-fous de la
-- section 1 est vue ici, et plus aucune ne peut l'être d'ici la suppression des colonnes. Avis sur ce qui est
-- effacé sans refus, compté au même moment (les fiches ne se suppriment plus : projects est verrouillée).
do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_inactifs text;
  v_admins_inactifs integer := 0;
  v_risque text;
  v_fonctions_posees bigint := 0;
  v_fiches_supprimees bigint := 0;
  v_effaces text;
begin
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.users'::pg_catalog.regclass and a.attname = 'actif' and not a.attisdropped) then
    execute 'select pg_catalog.string_agg(u.email || case when u.role = ''admin'' then '' (admin)'' else '''' end, '', ''
                                          order by u.email),
                    count(*) filter (where u.role = ''admin'')
               from public.users u where not u.actif'
       into v_inactifs, v_admins_inactifs;
  end if;
  v_risque := 'leurs fiches, toutes les villes, tout le bucket project-images'
              || case when v_admins_inactifs > 0
                      then ' ; un admin désactivé redevient admin, avec toutes les fiches et tous les comptes, car la private.is_admin() de la migration de base ne regarde pas actif'
                      else '' end;
  if v_inactifs is not null and not v_forcee then
    raise exception 'annulation_socle refusée : comptes inactifs (%). L''annulation leur rendrait les droits d''avant la v2 (%). Les bannir tous et attendre l''expiration de leurs jetons, sans les supprimer (sauf décision d''Alvin : README, section 6) ; quand ce refus nomme exactement les comptes bannis de la liste gardée (README, sections 4 et 6), ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_inactifs, v_risque;
  elsif v_inactifs is not null then
    raise notice 'annulation_socle forcée : les comptes inactifs (%) retrouvent les droits d''avant la v2 dès qu''ils se connectent (%).', v_inactifs, v_risque;
  end if;

  -- Effacés sans refus, avec un avis : les fonctions des comptes et les lignes de private.fiches_supprimees. Ils
  -- se reposent à la main d'après les relevés faits avant l'annulation.
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.users'::pg_catalog.regclass and a.attname = 'fonctions' and not a.attisdropped) then
    execute 'select count(*) from public.users u where u.fonctions <> ''{}''' into v_fonctions_posees;
  end if;
  if pg_catalog.to_regclass('private.fiches_supprimees') is not null then
    execute 'select count(*) from private.fiches_supprimees' into v_fiches_supprimees;
  end if;
  if v_fonctions_posees > 0 then
    v_effaces := pg_catalog.format('les fonctions de %s compte(s)', v_fonctions_posees);
  end if;
  if v_fiches_supprimees > 0 then
    v_effaces := pg_catalog.concat_ws(', ', v_effaces,
      pg_catalog.format('%s ligne(s) de private.fiches_supprimees (dernier propriétaire d''une fiche supprimée)', v_fiches_supprimees));
  end if;
  if v_effaces is not null then
    raise notice 'annulation_socle : effacés avec le socle, sans refus : %. Ils se reposent d''après les relevés faits avant l''annulation (README, section 2).', v_effaces;
  end if;
end $$;

-- 4. Photos (project_images) --------------------------------------------------------------------------------

drop policy if exists project_images_lire on public.project_images;
drop policy if exists project_images_ajouter on public.project_images;
drop policy if exists project_images_modifier on public.project_images;
drop policy if exists project_images_supprimer on public.project_images;
create policy project_images_via_project on public.project_images as permissive for all to public
  using ((project_id IN ( SELECT projects.id
   FROM public.projects)));

-- 5. Fiches (projects) ------------------------------------------------------------------------------------------

drop trigger if exists b_projects_avant on public.projects;
drop trigger if exists c_fiche_supprimee on public.projects;
drop policy if exists projects_owner on public.projects;
create policy projects_owner on public.projects as permissive for all to authenticated
  using (((charge_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)))
  with check (((charge_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

-- 6. Villes -------------------------------------------------------------------------------------------------------

drop policy if exists villes_lire_equipe on public.villes;
drop policy if exists villes_lire_anon on public.villes;
drop policy if exists villes_ajouter on public.villes;
drop policy if exists villes_modifier on public.villes;
drop policy if exists villes_supprimer on public.villes;
create policy villes_delete on public.villes as permissive for delete to authenticated
  using (( SELECT private.is_admin() AS is_admin));
create policy villes_insert on public.villes as permissive for insert to authenticated
  with check ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy villes_select on public.villes as permissive for select to authenticated
  using (true);
create policy villes_select_anon on public.villes as permissive for select to anon
  using (true);
create policy villes_update on public.villes as permissive for update to authenticated
  using ((( SELECT auth.uid() AS uid) IS NOT NULL))
  with check ((( SELECT auth.uid() AS uid) IS NOT NULL));

-- 7. Inscription et adresse de connexion (auth.users) ---------------------------------------------------------

drop trigger if exists on_auth_user_email_change on auth.users;

-- 8. Comptes (users), fonctions du socle et dernier propriétaire des fiches supprimées ------------------------

drop policy if exists users_select on public.users;
create policy users_select on public.users as permissive for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

-- Texte exact de la migration de base (section « Fonctions ») ; create or replace garde les droits d'exécution.
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and role = 'admin'
  );
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.users (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'charge'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$function$
;

drop function if exists private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
  private.en_reprise(), private.normaliser(text), private.horodater(), private.fiche_existe(text),
  private.adresse_autorisee(text), private.adresse_auth_modifiee(), private.dernier_proprietaire(text),
  private.noter_fiche_supprimee(), private.projects_avant();
drop table if exists private.fiches_supprimees;
alter table public.users drop column if exists actif, drop column if exists fonctions;

-- 9. Extensions, si plus rien ne s'en sert ----------------------------------------------------------------------

-- Gardées, avec un avis, si un objet en dépend encore (index, vue...) ou si une fonction hors extension cite
-- l'une de leurs fonctions (dépendance que PostgreSQL n'enregistre pas pour un corps de fonction).
do $$
declare
  v_extension text;
  v_motif text;
  v_oid oid;
  v_utilisateurs text;
begin
  foreach v_extension in array array['unaccent', 'pg_trgm'] loop
    select e.oid into v_oid from pg_catalog.pg_extension e where e.extname = v_extension;
    if v_oid is null then
      continue;
    end if;
    v_motif := case v_extension when 'unaccent' then 'unaccent'
                                else '(similarity|_trgm|show_limit|set_limit|extensions\.%)' end;
    select pg_catalog.string_agg(distinct x.objet, ', ')
      into v_utilisateurs
      from (
        -- objets hors extension qui dépendent d'un membre de l'extension (les éléments d'une famille
        -- d'opérateurs de l'extension en font partie : ils dépendent d'un de ses membres en « a » ou « i »).
        -- Une vue (ou une vue matérialisée) dépend par sa règle _RETURN : on nomme la vue, comme les garde-fous.
        select case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                     and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                    then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                           (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                    else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end as objet
          from pg_catalog.pg_depend m
          join pg_catalog.pg_depend d on d.refclassid = m.classid and d.refobjid = m.objid
         where m.refclassid = 'pg_catalog.pg_extension'::pg_catalog.regclass and m.refobjid = v_oid and m.deptype = 'e'
           and d.deptype in ('n', 'a')
           and not exists (select 1 from pg_catalog.pg_depend e
                            where e.classid = d.classid and e.objid = d.objid and e.deptype = 'e')
           and not exists (select 1 from pg_catalog.pg_depend o
                             join pg_catalog.pg_depend e on e.classid = o.refclassid and e.objid = o.refobjid
                                                        and e.deptype = 'e'
                            where o.classid = d.classid and o.objid = d.objid and o.deptype in ('a', 'i'))
        union all
        -- autre extension qui demande celle-ci
        select pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid)
          from pg_catalog.pg_depend d
         where d.refclassid = 'pg_catalog.pg_extension'::pg_catalog.regclass and d.refobjid = v_oid and d.deptype = 'n'
        union all
        -- fonction hors extension dont le corps cite l'extension
        select pg_catalog.format('fonction %s', p.oid::pg_catalog.regprocedure)
          from pg_catalog.pg_proc p
         where p.prosrc ~* v_motif
           and p.pronamespace not in ('pg_catalog'::pg_catalog.regnamespace, 'information_schema'::pg_catalog.regnamespace)
           and not exists (select 1 from pg_catalog.pg_depend e
                            where e.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and e.objid = p.oid
                              and e.deptype = 'e')
      ) as x;
    if v_utilisateurs is null then
      execute pg_catalog.format('drop extension %I', v_extension);
    else
      raise notice 'annulation_socle : extension % gardée, elle sert encore à %.', v_extension, v_utilisateurs;
    end if;
  end loop;
end $$;

-- 10. Droits d'exécution d'origine des fonctions de trigger des villes -------------------------------------

grant execute on function private.villes_avant_ecriture(), private.villes_propager_nom() to public;

-- 11. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_attendues constant text[] := array[
    'storage.objects:Give anon users access to JPG images in folder 1mnl3fw_0',
    'storage.objects:chargés upload et suppression 1mnl3fw_0', 'storage.objects:chargés upload et suppression 1mnl3fw_1',
    'storage.objects:chargés upload et suppression 1mnl3fw_2', 'storage.objects:villes_images_delete',
    'storage.objects:villes_images_insert', 'storage.objects:villes_images_select', 'storage.objects:villes_images_update',
    'public.project_images:project_images_via_project', 'public.projects:projects_owner', 'public.users:users_select',
    'public.villes:villes_delete', 'public.villes:villes_insert', 'public.villes:villes_select',
    'public.villes:villes_select_anon', 'public.villes:villes_update'];
  v_presentes text[];
  v_restes text;
begin
  select coalesce(pg_catalog.array_agg(n.nspname || '.' || c.relname || ':' || p.polname order by 1), '{}')
    into v_presentes
    from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where (n.nspname, c.relname) in (('public', 'projects'), ('public', 'project_images'), ('public', 'villes'),
                                    ('public', 'users'), ('storage', 'objects'));
  if not (v_presentes @> v_attendues and v_presentes <@ v_attendues) then
    raise exception 'annulation_socle annulée : les policies ne sont pas celles de la migration de base (%). Rien n''a été changé.',
      pg_catalog.array_to_string(v_presentes, ', ');
  end if;

  select pg_catalog.string_agg(x.objet, ', ')
    into v_restes
    from (select pg_catalog.format('fonction %s', p.oid::pg_catalog.regprocedure) as objet
            from pg_catalog.pg_proc p
           where p.pronamespace = 'private'::pg_catalog.regnamespace
             and p.proname not in ('is_admin', 'villes_avant_ecriture', 'villes_propager_nom')
          union all
          select pg_catalog.format('relation private.%s', c.relname)
            from pg_catalog.pg_class c
           where c.relnamespace = 'private'::pg_catalog.regnamespace
          union all
          select pg_catalog.format('colonne users.%s', a.attname)
            from pg_catalog.pg_attribute a
           where a.attrelid = 'public.users'::pg_catalog.regclass and a.attname in ('actif', 'fonctions')
             and not a.attisdropped
          union all
          select pg_catalog.format('trigger %s sur %s', t.tgname, t.tgrelid::pg_catalog.regclass)
            from pg_catalog.pg_trigger t
           where not t.tgisinternal
             and ((t.tgrelid = 'public.projects'::pg_catalog.regclass and t.tgname <> 'trg_projects_updated_at')
                  or (t.tgrelid = 'auth.users'::pg_catalog.regclass and t.tgname = 'on_auth_user_email_change'))) as x;
  if v_restes is not null then
    raise exception 'annulation_socle annulée : il reste %. Rien n''a été changé.', v_restes;
  end if;
end $$;
