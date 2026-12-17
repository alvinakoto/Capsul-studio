#!/usr/bin/env bash
# Répétition des migrations du sprint 1 sur une base comme la production, sans toucher à la production.
#
# Pourquoi : le banc ordinaire (test/rls/lancer.sh) applique les migrations sur une base vide. Il ne voit donc ni
# l'activation des comptes existants, ni le bloc de contrôle du socle, ni l'effet du durcissement sur des
# fiches et des photos déjà là. Ce script part de la migration de base seule, y insère en supabase_admin des
# données comme celles de la production le 3 décembre 2026 (7 comptes en @capsul-france.com, dont deux au nom
# d'Alvin, fiches, photos et fichiers des deux buckets), puis applique les migrations suivantes comme
# apply_migration : rôle postgres, une transaction par migration.
#
# Scénarios, chacun sur sa base (<préfixe>_<numéro du scénario>) :
#   1. Lucas a été passé admin depuis le dashboard : toutes les migrations passent ; les 7 comptes sont actifs ;
#      chaque propriétaire lit et modifie encore ses fiches et ses photos (envoi, copie, suppression) ; un
#      collègue n'y touche pas ; un compte créé ensuite est inactif, et la requête d'activation de l'en-tête du
#      socle ne l'active qu'une fois son adresse confirmée.
#   2. Lucas n'est pas encore admin : le socle s'annule avec son message et la base reste identique (empreintes
#      du schéma de test/rls/empreintes.sql et contenu des tables) ; une fois Lucas admin, tout passe.
#   3. Un compte gmail inscrit par l'API avant le correctif : le socle s'annule en le nommant, base identique.
#   4. Trois comptes admin (Quentin promu par erreur) : le socle s'annule en les nommant, base identique.
#   5. Adresse changée côté Auth seulement (gmail dans auth.users, domaine dans public.users) : le socle
#      s'annule en la nommant, base identique.
#   6. et 7. Une policy posée à la main depuis le dashboard après le relevé du 3 décembre, sur storage.objects
#      puis sur public.projects : le socle s'annule en la nommant, base identique.
#   8. Une autre session tient un verrou sur storage.objects (service Storage, sauvegarde) : le socle s'annule
#      au bout du lock_timeout de 5 s au lieu d'attendre, base identique.
#   9. Deux sessions tiennent auth.refresh_tokens puis storage.objects, et le socle les attend l'une après
#      l'autre : aucune attente n'atteint le lock_timeout de 5 s, mais le transaction_timeout coupe le socle au
#      bout de 6 s au total ; base identique, et une page de l'application qui attendait derrière lui répond
#      avant les 8 s de son statement_timeout.
#  10. Une connexion retient le socle sur auth.users pendant qu'une page lit des fiches : la page verrouille
#      projects puis attend public.users, que le socle tient, et le socle demande ensuite projects. L'interblocage
#      annule la page (« deadlock detected ») et le socle passe ; la connexion aboutit, la page rechargée répond,
#      les fiches sont inchangées, et l'en-tête du socle compte bien la page parmi les requêtes annulables.
#
# Usage, depuis la racine du dépôt (ou de n'importe où) :
#   test/rls/essai_sur_existant.sh                     # bases capsul_existant_1 à _10
#   test/rls/essai_sur_existant.sh --db capsul_moi     # bases capsul_moi_1 à _10
# Sortie : une ligne par constat, puis « N vérifications, M échecs » ; code de retour non nul en cas d'échec.
# Données toutes fictives : adresses en .test@capsul-france.com, adresses et noms de fiches inventés.
set -euo pipefail

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ICI/../.." && pwd)"
. "$ICI/commun.sh"

PREFIXE="capsul_existant"
while [ $# -gt 0 ]; do
  case "$1" in
    --db) [ $# -ge 2 ] || echec "--db attend un préfixe de nom de base."; PREFIXE="$2"; shift 2 ;;
    *) echec "Argument inconnu : $1 (voir l'en-tête de test/rls/essai_sur_existant.sh)." ;;
  esac
done

BASE="$REPO/supabase/migrations/20261203100000_schema_initial.sql"
[ -f "$BASE" ] || echec "Migration de base introuvable : $BASE."
# Le socle se trouve par son nom, quelle que soit sa version (provisoire, puis celle de la production après le
# renommage décrit dans docs/v2/sprint-1/historique-migrations.md, section 6) : un seul fichier doit convenir.
SOCLES=("$REPO"/supabase/migrations/[0-9]*_v2_socle.sql)
if [ ${#SOCLES[@]} -ne 1 ] || [ ! -f "${SOCLES[0]}" ]; then
  TROUVES=""
  for s in "${SOCLES[@]}"; do if [ -f "$s" ]; then TROUVES="$TROUVES $(basename "$s")"; fi; done
  echec "Il faut exactement une migration supabase/migrations/<version>_v2_socle.sql ; trouvé :${TROUVES:- aucune}."
fi
SOCLE="${SOCLES[0]}"
# Toutes les migrations postérieures à la migration de base, dans l'ordre de leur nom (au sprint 1 : socle,
# squelette, droits des clients, RPC).
SUIVANTES=()
for m in "$REPO"/supabase/migrations/[0-9]*.sql; do
  [ "$m" = "$BASE" ] || SUIVANTES+=("$m")
done

# Données comme en production avant la v2, insérées en supabase_admin sur la migration de base.
# Variable psql role_lucas : admin (Lucas déjà promu) ou charge (pas encore).
donnees_production() {
  cat <<'SQL'
begin;

-- Identifiants fixes, pour que les vérifications désignent comptes et fiches sans les chercher. Schéma essai,
-- propre à cette répétition (jamais en production), hors de public et private : les migrations l'ignorent.
create schema essai;
create function essai.uid(p_nom text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v uuid;
begin
  v := case p_nom
    when 'alvin'        then '3a000000-0000-4000-8000-000000000001'  -- compte admin d'Alvin
    when 'alvin_charge' then '3a000000-0000-4000-8000-000000000002'  -- second compte d'Alvin, rôle charge
    when 'lucas'        then '3a000000-0000-4000-8000-000000000003'
    when 'quentin'      then '3a000000-0000-4000-8000-000000000004'
    when 'eloise'       then '3a000000-0000-4000-8000-000000000005'
    when 'florian'      then '3a000000-0000-4000-8000-000000000006'
    when 'jules'        then '3a000000-0000-4000-8000-000000000007'
    when 'enzo'         then '3a000000-0000-4000-8000-000000000008'  -- pas de compte : s'inscrit après la migration
  end;
  if v is null then
    raise exception 'essai.uid : compte inconnu « % »', p_nom;
  end if;
  return v;
end $$;
-- Fiche numéro n (1 à 11)
create function essai.fiche(n integer) returns uuid
language sql immutable set search_path = '' as $$
  select ('3c000000-0000-4000-8000-' || pg_catalog.lpad(n::text, 12, '0'))::uuid
$$;
-- Agir comme un de ces comptes (tests.se_connecter_uid vient de aide_tests.sql, installé après les migrations)
create function essai.se_connecter(p_nom text) returns void
language plpgsql set search_path = '' as $$
begin
  perform tests.se_connecter_uid(essai.uid(p_nom));
end $$;

-- Comptes, créés comme par une inscription d'avant le correctif (trigger on_auth_user_created de la migration
-- de base : ligne public.users au rôle charge), puis rôles posés depuis le dashboard.
insert into auth.users (id, email, raw_user_meta_data, aud, role, created_at) values
  (essai.uid('alvin'),        'alvin.test@capsul-france.com',        '{"full_name":"Alvin TEST"}',   'authenticated', 'authenticated', '2026-06-24'),
  (essai.uid('alvin_charge'), 'alvin.charge.test@capsul-france.com', '{"full_name":"Alvin TEST"}',   'authenticated', 'authenticated', '2026-07-02'),
  (essai.uid('lucas'),        'lucas.test@capsul-france.com',        '{"full_name":"Lucas TEST"}',   'authenticated', 'authenticated', '2026-06-25'),
  (essai.uid('quentin'),      'quentin.test@capsul-france.com',      '{"full_name":"Quentin TEST"}', 'authenticated', 'authenticated', '2026-06-25'),
  (essai.uid('eloise'),       'eloise.test@capsul-france.com',       '{"full_name":"Eloïse TEST"}',  'authenticated', 'authenticated', '2026-07-10'),
  (essai.uid('florian'),      'florian.test@capsul-france.com',      '{"full_name":"Florian TEST"}', 'authenticated', 'authenticated', '2026-09-01'),
  (essai.uid('jules'),        'jules.test@capsul-france.com',        '{"full_name":"Jules TEST"}',   'authenticated', 'authenticated', '2026-09-01');
update public.users set role = 'admin' where id = essai.uid('alvin');
update public.users set role = :'role_lucas' where id = essai.uid('lucas');
update public.users set phone = '+33600000004' where id = essai.uid('quentin');

-- Villes du catalogue (chiffres de test)
insert into public.villes (id, nom, slug, habitants, etudiants, prix_m2_min, prix_m2_max, rendement_moyen_pct, zone_touristique) values
  ('3b000000-0000-4000-8000-000000000001', 'Reims',   'reims',   180000, 30000, 2000, 3200, 6.50, false),
  ('3b000000-0000-4000-8000-000000000002', 'Troyes',  'troyes',   60000,  8000, 1300, 2100, 7.80, false),
  ('3b000000-0000-4000-8000-000000000003', 'Épernay', 'epernay',  22000,  1000, 1800, 2600, 5.90, true);

-- 11 fiches : Quentin 3, Eloïse 2, Florian 2, Jules 1, Lucas 2, Alvin (compte admin) 1, second compte d'Alvin 0
insert into public.projects (id, name, address, city, ville, ville_id, charge_id, prix_achat, travaux, type_bien, status,
                             scenario_type, loyer_cible, vacance_pct)
select essai.fiche(f.n), f.adresse, f.adresse, v.nom, v.nom, v.id, essai.uid(f.compte), f.prix, f.travaux, f.type_bien, f.statut,
       f.scenario, f.loyer, f.vacance
  from (values
    ( 1, 'quentin', '12 rue de l''Essai',       'reims',   150000, 20000, 'T2',     'simulation', 'lmnp_meuble',  750, 5),
    ( 2, 'quentin', '3 allée Fictive',          'troyes',   98000, 15000, 'T3',     'simulation', 'colocation',   420, 8),
    ( 3, 'quentin', '8 place du Banc',          'reims',   210000,     0, 'T4',     'draft',      null,          null, null),
    ( 4, 'eloise',  '20 avenue de la Recette',  'troyes',   98000, 12000, 'T3',     'simulation', 'lmnp_meuble',  690, 5),
    ( 5, 'eloise',  '7 cour du Modèle',         'epernay', 120000, 25000, 'maison', 'draft',      'courte_duree', null, null),
    ( 6, 'florian', '15 boulevard Inventé',     'reims',   175000, 30000, 'T3',     'simulation', 'colocation',   450, 8),
    ( 7, 'florian', '2 impasse du Prototype',   'troyes',   65000,  8000, 'studio', 'draft',      null,          null, null),
    ( 8, 'jules',   '40 quai de l''Exemple',    'reims',   135000, 10000, 'T2',     'draft',      null,          null, null),
    ( 9, 'lucas',   '1 rue du Marchand',        'reims',   240000, 60000, 'immeuble', 'validated', 'lmnp_meuble', 2400, 5),
    (10, 'lucas',   '9 chemin de la Maquette',  'epernay',  89000,  5000, 'T2',     'archived',   'courte_duree', null, null),
    (11, 'alvin',   '30 place de la Démo',      'reims',   160000, 18000, 'T2',     'simulation', 'lmnp_meuble',  720, 5)
  ) as f(n, compte, adresse, ville, prix, travaux, type_bien, statut, scenario, loyer, vacance)
  join public.villes v on v.slug = f.ville;

-- Photos : une couverture et une photo secondaire par fiche, rangées comme lib/supabase/storage.ts
-- (« <id de la fiche>/<type>-<rang>-<horodatage>.jpg »), fichiers déposés par le propriétaire de la fiche.
insert into public.project_images (project_id, storage_path, public_url, nom_fichier, ordre, type)
select p.id, p.id || '/' || t.nom, 'https://exemple.supabase.co/storage/v1/object/public/project-images/' || p.id || '/' || t.nom,
       t.nom, t.ordre, t.type
  from public.projects p
 cross join (values ('cover', 'cover-1-1764750000001.jpg', 0), ('secondary', 'secondary-2-1764750000002.jpg', 1)) as t(type, nom, ordre);
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
select 'project-images', i.storage_path, p.charge_id, p.charge_id::text, '{"mimetype":"image/jpeg","size":240000}'
  from public.project_images i join public.projects p on p.id = i.project_id;
-- Un fichier plus ancien, sans auteur enregistré
update storage.objects set owner = null, owner_id = null
 where bucket_id = 'project-images' and name = essai.fiche(6) || '/secondary-2-1764750000002.jpg';

-- Bucket villes : photo de Reims envoyée par Quentin, carte de Troyes envoyée par Eloïse
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('villes', 'reims/photo-1764750000000.jpg',  essai.uid('quentin'), essai.uid('quentin')::text, '{"mimetype":"image/jpeg","size":300000}'),
  ('villes', 'troyes/carte-1764750000000.png', essai.uid('eloise'),  essai.uid('eloise')::text,  '{"mimetype":"image/png","size":250000}');
update public.villes set photo_path = 'reims/photo-1764750000000.jpg' where slug = 'reims';
update public.villes set carte_path = 'troyes/carte-1764750000000.png', carte_largeur = 1200, carte_hauteur = 900 where slug = 'troyes';

grant usage on schema essai to postgres, anon, authenticated;
grant execute on all functions in schema essai to postgres, anon, authenticated;
commit;
SQL
}

# Base vierge, migration de base seule, puis données. $1 : base ; $2 : rôle de Lucas ; $3 : SQL en plus.
preparer_base() {
  local db="$1" role_lucas="$2" en_plus="${3:-}"
  creer_base_vierge "$db"
  appliquer_migration "$db" "$BASE" || echec "ÉCHEC de la migration de base sur $db."
  donnees_production | admin -d "$db" -v role_lucas="$role_lucas"
  if [ -n "$en_plus" ]; then printf '%s\n' "$en_plus" | admin -d "$db"; fi
}

# État d'une base : empreintes du schéma (test/rls/empreintes.sql : colonnes, contraintes, index, fonctions et
# leurs droits, triggers, RLS, policies, droits de table et de colonne, buckets, extensions) et contenu des
# tables que le socle touche, trié.
etat_base() {
  local db="$1"
  {
    pg_db "$db" -At -F $'\t' < "$ICI/empreintes.sql" | grep -v '^SET$'
    pg_db "$db" -At -F $'\t' <<'SQL'
select 'donnees', 'auth.users', md5(coalesce(string_agg(format('%s %s', t.id, t.email), '|' order by t.id), '')) from auth.users t;
select 'donnees', 'public.users', md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.users t;
select 'donnees', 'public.projects', md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.projects t;
select 'donnees', 'public.project_images', md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.project_images t;
select 'donnees', 'public.villes', md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.villes t;
select 'donnees', 'storage.objects', md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from storage.objects t;
SQL
  } | sort
}

# Applique les migrations postérieures à la migration de base ; s'arrête à la première qui échoue.
appliquer_suivantes() {
  local db="$1" m
  for m in "${SUIVANTES[@]}"; do
    if ! appliquer_migration "$db" "$m"; then
      constat 0 "$(basename "$m") passe sur $db"
      return 1
    fi
  done
  constat 1 "Migrations appliquées une à une sur $db : ${#SUIVANTES[@]} ($(for m in "${SUIVANTES[@]}"; do basename "$m" .sql; done | tr '\n' ' ' | sed 's/ $//'))"
}

# Le socle doit s'annuler avec le message attendu et laisser la base identique. $1 : base ; $2 : message.
socle_annule() {
  local db="$1" attendu="$2" avant apres sortie
  avant="$(etat_base "$db")"
  if sortie="$(appliquer_migration "$db" "$SOCLE" 2>&1)"; then
    constat 0 "Le socle s'annule sur $db"
    return
  fi
  if grep -qF -- "$attendu" <<<"$sortie"; then
    constat 1 "Le socle s'annule avec le message : « $attendu »"
  else
    constat 0 "Le socle s'annule avec le message attendu « $attendu »"
    printf '%s\n' "$sortie" | head -5
  fi
  apres="$(etat_base "$db")"
  if [ "$avant" = "$apres" ]; then
    constat 1 "Base inchangée après l'annulation ($(grep -c . <<<"$avant") empreintes : schéma et contenu des tables)"
  else
    constat 0 "Base inchangée après l'annulation"
    diff <(printf '%s\n' "$avant") <(printf '%s\n' "$apres") | head -20 || true
  fi
}

# Attend, jusqu'à 10 s environ, qu'une requête booléenne vaille vrai ; $1 : base ; $2 : requête. Code de retour non
# nul si elle ne devient jamais vraie.
attendre_que() {
  local db="$1" requete="$2"
  for _ in $(seq 1 50); do
    [ "$(admin -d "$db" -Atc "$requete")" = "t" ] && return 0
    sleep 0.2
  done
  return 1
}

# Vérifications du scénario 1, après les migrations (pgTAP, rôle postgres, transaction annulée à la fin)
verifications_scenario_1() {
  cat <<'SQL'
begin;
set local client_min_messages = warning;
select plan(52);

-- 1. Comptes : tous activés, deux admins, aucune fonction posée par la migration
select is(tests.valeur($$select count(*) filter (where actif) || ' actifs sur ' || count(*) from public.users$$), '7 actifs sur 7',
  'Les 7 comptes existants sont activés par la migration, les deux comptes d''Alvin compris');
select is(tests.valeur($$select string_agg(email, ', ' order by email) from public.users where actif and role = 'admin'$$),
  'alvin.test@capsul-france.com, lucas.test@capsul-france.com', 'Deux admins actifs : le compte admin d''Alvin et Lucas');
select is(tests.valeur($$select count(*) from public.users where fonctions <> '{}'$$), '0',
  'La migration ne pose aucune fonction (étape faite ensuite depuis le dashboard)');

-- 2. Chaque propriétaire lit ses fiches, et seulement elles, et les enregistre comme avant
select essai.se_connecter('quentin');
select is(tests.compter($$select 1 from public.projects$$), '3', 'Quentin lit ses 3 fiches, et seulement elles (tableau de bord)');
select is(tests.executer($$update public.projects set loyer_cible = 980, vacance_pct = 5, scenario_type = 'lmnp_meuble', status = 'simulation'
                           where id = essai.fiche(1)$$), '1', 'Quentin enregistre le simulateur de sa fiche (updateProjectScenario)');
select is(tests.executer($$update public.projects set name = 'Appartement renommé' where id = essai.fiche(3)$$), '1',
  'Quentin renomme sa fiche (updateProjectName)');
select essai.se_connecter('eloise');
select is(tests.compter($$select 1 from public.projects$$), '2', 'Eloïse lit ses 2 fiches, et seulement elles');
select is(tests.executer($$update public.projects set status = 'validated' where id = essai.fiche(4)$$), '1',
  'Eloïse change le statut de sa fiche (updateProjectStatus)');
select essai.se_connecter('florian');
select is(tests.compter($$select 1 from public.projects$$), '2', 'Florian lit ses 2 fiches, et seulement elles');
select is(tests.executer($$update public.projects set travaux = 18000, travaux_estime = true where id = essai.fiche(6)$$), '1',
  'Florian modifie sa fiche (updateProject)');
select essai.se_connecter('jules');
select is(tests.compter($$select 1 from public.projects$$), '1', 'Jules lit sa fiche, et seulement elle');
select is(tests.executer($$update public.projects set notes = 'Visite le 4 décembre' where id = essai.fiche(8)$$), '1', 'Jules modifie sa fiche');
select essai.se_connecter('alvin_charge');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Le second compte d''Alvin, actif et sans fiche, ne lit aucune fiche');
select is(tests.compter($$select 1 from public.villes$$), '3', 'Le second compte d''Alvin lit le catalogue de villes');

-- 3. Admins (compte actif) : toutes les fiches, comme pour un PDF ouvert par son adresse
select essai.se_connecter('lucas');
select is(tests.compter($$select 1 from public.projects$$), '11', 'Lucas, passé admin, lit les 11 fiches de l''équipe');
select is(tests.executer($$update public.projects set notes = 'relue par Lucas' where id = essai.fiche(5)$$), '1',
  'Lucas (admin) modifie une fiche d''Eloïse');
select essai.se_connecter('alvin');
select is(tests.compter($$select 1 from public.projects$$), '11', 'Alvin (compte admin) lit les 11 fiches');

-- 4. Photos : lecture, envoi, modification et suppression par le propriétaire de la fiche (lib/supabase/storage.ts)
select essai.se_connecter('quentin');
select is(tests.compter($$select 1 from public.project_images$$), '6', 'Quentin lit les 6 photos de ses fiches (tableau de bord, fiche PDF)');
select is(tests.compter($$select 1 from storage.objects where bucket_id = 'project-images' and name like essai.fiche(1) || '/%'$$), '2',
  'Quentin liste les fichiers de sa fiche');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
                           values ('project-images', essai.fiche(1) || '/secondary-3-1764800000000.jpg', auth.uid(), auth.uid()::text,
                                   '{"mimetype":"image/jpeg"}')$$), '1',
  'Quentin envoie une photo dans le dossier de sa fiche (uploadPhoto, fichier)');
select is(tests.executer($$insert into public.project_images (project_id, storage_path, nom_fichier, ordre, type)
                           values (essai.fiche(1), essai.fiche(1) || '/secondary-3-1764800000000.jpg', 'secondary-3-1764800000000.jpg', 2, 'secondary')$$), '1',
  'Quentin enregistre la photo envoyée (uploadPhoto, ligne)');
select is(tests.executer($$update public.project_images set legende = 'Séjour' where project_id = essai.fiche(1) and type = 'cover'$$), '1',
  'Quentin modifie une photo de sa fiche');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = essai.fiche(2) || '/secondary-2-1764750000002.jpg' returning name$$), '1',
  'Quentin supprime une photo de sa fiche (deletePhoto, fichier)');
select is(tests.executer($$delete from public.project_images where storage_path = essai.fiche(2) || '/secondary-2-1764750000002.jpg'$$), '1',
  'Quentin supprime la ligne de cette photo (deletePhoto, ligne)');
select essai.se_connecter('florian');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = essai.fiche(6) || '/secondary-2-1764750000002.jpg'$$), '1',
  'Florian supprime un ancien fichier de sa fiche dont l''auteur n''est pas enregistré');

-- 5. Duplication par Eloïse (duplicateProject, puis copierPhotosProjet : storage.copy lit la source et dépose la copie)
select essai.se_connecter('eloise');
select is(tests.executer($$insert into public.projects (id, name, city, ville_id, charge_id, prix_achat, type_bien, status)
                           values ('3c000000-0000-4000-8000-000000000099', 'Copie de fiche', 'Troyes',
                                   (select id from public.villes where slug = 'troyes'), auth.uid(), 98000, 'T3', 'draft')$$), '1',
  'Eloïse duplique sa fiche (nouvelle fiche)');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
                           select 'project-images', '3c000000-0000-4000-8000-000000000099/' || storage.filename(o.name), auth.uid(), auth.uid()::text, o.metadata
                             from storage.objects o where o.bucket_id = 'project-images' and o.name like essai.fiche(4) || '/%'$$), '2',
  'Eloïse copie les 2 fichiers de la fiche source dans le dossier de la copie');
select is(tests.executer($$insert into public.project_images (project_id, storage_path, nom_fichier, ordre, type)
                           select '3c000000-0000-4000-8000-000000000099', '3c000000-0000-4000-8000-000000000099/' || i.nom_fichier, i.nom_fichier, i.ordre, i.type
                             from public.project_images i where i.project_id = essai.fiche(4)$$), '2',
  'Eloïse enregistre les photos de la copie');

-- 6. Suppression d'une fiche par Jules (deleteProject) : la ligne, puis les fichiers de son dossier
select essai.se_connecter('jules');
select is(tests.executer($$delete from public.projects where id = essai.fiche(8)$$), '1', 'Jules supprime sa fiche');
select is(tests.compter($$select 1 from public.project_images where project_id = essai.fiche(8)$$), '0',
  'Les lignes de photos de la fiche supprimée suivent en cascade');
select is(tests.executer($$delete from storage.objects where bucket_id = 'project-images' and name like essai.fiche(8) || '/%'$$), '2',
  'Jules supprime ensuite les 2 fichiers de la fiche supprimée');

-- 7. Un collègue ne lit ni ne modifie les fiches et les photos d'un autre
select essai.se_connecter('florian');
select is(tests.compter($$select 1 from public.projects where id = essai.fiche(1)$$), '0', 'Florian ne lit pas une fiche de Quentin');
select is(tests.executer($$update public.projects set name = 'par Florian' where id = essai.fiche(1)$$), '0', 'Florian ne modifie pas une fiche de Quentin');
select is(tests.executer($$delete from public.project_images where project_id = essai.fiche(1)$$), '0',
  'Florian ne supprime pas les photos d''une fiche de Quentin');
select is(tests.executer($$delete from storage.objects where bucket_id = 'project-images' and name like essai.fiche(1) || '/%'$$), '0',
  'Florian ne supprime aucun fichier d''une fiche de Quentin');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', essai.fiche(1) || '/intrus-1764800000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Florian ne dépose pas de fichier dans le dossier d''une fiche de Quentin');

-- 8. Villes, annuaire et PDF diagnostic
select essai.se_connecter('jules');
select is(tests.executer($$update public.villes set surnom = 'Cité des sacres' where slug = 'reims' returning *$$), '1',
  'Jules modifie une ville (écran Villes)');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('villes', 'reims/photo-1764800000000.jpg', auth.uid(), auth.uid()::text)$$), '1',
  'Jules envoie une nouvelle photo de Reims');
select is(tests.executer($$delete from storage.objects where bucket_id = 'villes' and name = 'reims/photo-1764750000000.jpg'$$), '1',
  'Jules supprime l''ancienne photo de Reims, envoyée par Quentin');
select is(tests.compter($$select 1 from public.users$$), '7', 'Jules lit les 7 comptes de l''annuaire');
select is(tests.valeur($$select full_name || ' ' || email || ' ' || phone from public.users where id = essai.uid('quentin')$$),
  'Quentin TEST quentin.test@capsul-france.com +33600000004', 'Le PDF d''une fiche lit le nom, l''adresse et le téléphone de son chargé');
select tests.anonyme();
select is(tests.valeur($$select nom || ' ' || prix_m2_min || ' ' || prix_m2_max || ' ' || rendement_moyen_pct from public.villes where slug = 'reims'$$),
  'Reims 2000 3200 6.50', 'Le PDF diagnostic lit toujours les chiffres de Reims sans compte (R4)');
select matches(tests.compter($$select 1 from public.projects$$), '^(0$|erreur 42501)', 'Sans compte, aucune fiche n''est lisible');

-- 9. Un compte créé après la migration est inactif et ne lit que sa propre ligne ; hors domaine, il est refusé
select tests.revenir();
select is(tests.executer($$insert into auth.users (id, email, raw_user_meta_data, aud, role)
                           values (essai.uid('enzo'), 'enzo.test@capsul-france.com', '{"full_name":"Enzo TEST"}', 'authenticated', 'authenticated')$$), '1',
  'Enzo s''inscrit après la migration avec une adresse @capsul-france.com');
select is(tests.valeur($$select actif::text || ' ' || role || ' ' || fonctions::text from public.users where id = essai.uid('enzo')$$), 'false charge {}',
  'Le compte d''Enzo est créé inactif, chargé, sans fonction');
select essai.se_connecter('enzo');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Enzo, inactif, ne lit aucune fiche');
select is(tests.compter($$select 1 from public.villes$$), '0', 'Enzo, inactif, ne lit aucune ville');
select is(tests.compter($$select 1 from public.users$$), '1', 'Enzo, inactif, ne lit que sa propre ligne de users (écran d''attente)');
select tests.revenir();
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('3a000000-0000-4000-8000-0000000000ff', 'intrus.test@gmail.com', 'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une inscription avec une adresse gmail est refusée après la migration');

-- 10. Activation d'Enzo par la requête de l'en-tête du socle (SQL Editor) : refusée tant que son adresse de
--     connexion n'est pas confirmée, acceptée ensuite
select is(tests.executer($$update public.users u set actif = true, fonctions = '{deco}'
                             from auth.users a
                            where u.id = essai.uid('enzo') and a.id = u.id and a.email = u.email
                              and private.adresse_autorisee(a.email) and a.confirmed_at is not null$$), '0',
  'L''activation d''Enzo ne passe pas tant que son adresse de connexion n''est pas confirmée');
select is(tests.executer($$update auth.users set confirmed_at = now() where id = essai.uid('enzo')$$), '1',
  'Enzo confirme son adresse (lien reçu par mail)');
select is(tests.executer($$update public.users u set actif = true, fonctions = '{deco}'
                             from auth.users a
                            where u.id = essai.uid('enzo') and a.id = u.id and a.email = u.email
                              and private.adresse_autorisee(a.email) and a.confirmed_at is not null$$), '1',
  'L''activation d''Enzo passe une fois son adresse confirmée, dans le domaine et identique à celle de users');

select * from finish();
rollback;
SQL
}

demarrer_postgres

echo "== Scénario 1 : Lucas passé admin, migrations sur des données comme en production"
DB1="${PREFIXE}_1"
preparer_base "$DB1" admin
if appliquer_suivantes "$DB1"; then
  installer_aides_tests "$DB1"
  # Substitution de processus plutôt qu'un tube : jouer_tap doit tourner dans ce shell pour cumuler les totaux.
  jouer_tap "$DB1" "Vérifications après les migrations" < <(verifications_scenario_1)
fi

echo "== Scénario 2 : Lucas pas encore admin, le socle s'annule sans rien changer"
DB2="${PREFIXE}_2"
preparer_base "$DB2" charge
socle_annule "$DB2" "activation annulée : 1 compte(s) admin au lieu de 2. Poser le rôle admin de Lucas depuis le dashboard avant d'appliquer."
admin -d "$DB2" -c "update public.users set role = 'admin' where email = 'lucas.test@capsul-france.com';" >/dev/null
echo "   (Lucas passé admin, comme depuis le dashboard, puis nouvel essai)"
appliquer_suivantes "$DB2" || true

echo "== Scénario 3 : compte gmail inscrit par l'API avant le correctif, le socle s'annule sans rien changer"
DB3="${PREFIXE}_3"
preparer_base "$DB3" admin "insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values ('3a000000-0000-4000-8000-000000000009', 'intrus.test@gmail.com', '{\"full_name\":\"Intrus TEST\"}', 'authenticated', 'authenticated');"
socle_annule "$DB3" "activation annulée : comptes hors du domaine capsul-france.com (intrus.test@gmail.com). Les supprimer ou corriger leur adresse avant d'appliquer."

echo "== Scénario 4 : trois comptes admin (Quentin promu par erreur), le socle s'annule sans rien changer"
DB4="${PREFIXE}_4"
preparer_base "$DB4" admin "update public.users set role = 'admin' where email = 'quentin.test@capsul-france.com';"
socle_annule "$DB4" "activation annulée : 3 comptes admin au lieu de 2 (alvin.test@capsul-france.com, lucas.test@capsul-france.com, quentin.test@capsul-france.com). Retirer le rôle admin en trop depuis le dashboard avant d'appliquer."

echo "== Scénario 5 : adresse changée côté Auth seulement, le socle s'annule sans rien changer"
DB5="${PREFIXE}_5"
preparer_base "$DB5" admin "update auth.users set email = 'quentin.test@gmail.com' where email = 'quentin.test@capsul-france.com';"
socle_annule "$DB5" "activation annulée : comptes hors du domaine capsul-france.com (quentin.test@capsul-france.com (auth.users : quentin.test@gmail.com)). Les supprimer ou corriger leur adresse avant d'appliquer."

echo "== Scénario 6 : policy posée à la main sur storage.objects, le socle s'annule sans rien changer"
DB6="${PREFIXE}_6"
preparer_base "$DB6" admin "create policy \"villes mise a jour (dashboard)\" on storage.objects for update to authenticated
  using (bucket_id = 'villes') with check (bucket_id = 'villes');"
socle_annule "$DB6" "durcissement annulé : policies inattendues (storage.objects : villes mise a jour (dashboard))."

echo "== Scénario 7 : policy posée à la main sur public.projects, le socle s'annule sans rien changer"
DB7="${PREFIXE}_7"
preparer_base "$DB7" admin "create policy \"lecture equipe (dashboard)\" on public.projects for select to authenticated using (true);"
socle_annule "$DB7" "durcissement annulé : policies inattendues (public.projects : lecture equipe (dashboard))."

echo "== Scénario 8 : une autre session tient un verrou sur storage.objects, le socle s'annule au bout de 5 s"
DB8="${PREFIXE}_8"
preparer_base "$DB8" admin
AVANT8="$(etat_base "$DB8")"
# Lecteur : une transaction restée ouverte après avoir lu storage.objects, comme le service Storage qui sert une
# image ou une sauvegarde logique. Elle garde son verrou 20 s, bien au-delà du lock_timeout du socle.
docker exec -i "$CONTENEUR" psql -X -q -U postgres -h localhost -d "$DB8" \
  -c "begin; select count(*) from storage.objects; select pg_sleep(20); commit;" >/dev/null 2>&1 &
LECTEUR=$!
VERROU_PRIS=0
for _ in $(seq 1 50); do
  if [ "$(admin -d "$DB8" -Atc "select count(*) from pg_catalog.pg_locks l join pg_catalog.pg_class c on c.oid = l.relation
                                  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                                 where n.nspname = 'storage' and c.relname = 'objects' and l.granted and l.pid <> pg_backend_pid()")" -ge 1 ]; then
    VERROU_PRIS=1; break
  fi
  sleep 0.2
done
constat "$VERROU_PRIS" "Une autre session tient un verrou sur storage.objects"
DEBUT8=$(date +%s)
if SORTIE8="$(appliquer_migration "$DB8" "$SOCLE" 2>&1)"; then
  constat 0 "Le socle s'annule quand un verrou est tenu au-delà de 5 s (il a attendu puis il est passé)"
else
  if grep -qF "canceling statement due to lock timeout" <<<"$SORTIE8"; then
    constat 1 "Le socle s'annule avec le message : « canceling statement due to lock timeout »"
  else
    constat 0 "Le socle s'annule avec le message attendu « canceling statement due to lock timeout »"
    printf '%s\n' "$SORTIE8" | head -5
  fi
fi
DUREE8=$(( $(date +%s) - DEBUT8 ))
if [ "$DUREE8" -le 12 ]; then
  constat 1 "Le socle n'attend pas le verrou au-delà du lock_timeout (${DUREE8} s)"
else
  constat 0 "Le socle n'attend pas le verrou au-delà du lock_timeout (${DUREE8} s)"
fi
admin -d "$DB8" -c "select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
                     where datname = '$DB8' and query like '%pg_sleep(20)%' and pid <> pg_backend_pid();" >/dev/null
wait "$LECTEUR" 2>/dev/null || true
if [ "$AVANT8" = "$(etat_base "$DB8")" ]; then
  constat 1 "Base inchangée après l'annulation ($(grep -c . <<<"$AVANT8") empreintes : schéma et contenu des tables)"
else
  constat 0 "Base inchangée après l'annulation"
fi

echo "== Scénario 9 : deux sessions tiennent deux tables l'une après l'autre, le socle s'annule au bout de 6 s au total"
DB9="${PREFIXE}_9"
preparer_base "$DB9" admin
AVANT9="$(etat_base "$DB9")"
# Service Auth puis service Storage : une transaction lit auth.refresh_tokens, une autre lit storage.objects, et
# chacune garde son verrou. Le socle verrouille public.users dès sa section 2, puis attend la première table ; le
# script la libère au bout de 3 s environ, sous le lock_timeout de 5 s. Le socle attend alors la seconde, qui
# n'atteindrait le lock_timeout qu'au bout de 8 s au total : seul le transaction_timeout l'arrête à 6 s. Les
# instants sont pris depuis le lancement du socle, pour ne pas dépendre de la lenteur de docker exec.
docker exec -i "$CONTENEUR" psql -X -q -U supabase_auth_admin -h localhost -d "$DB9" \
  -c "begin; select count(*) from auth.refresh_tokens; select pg_sleep(60); commit;" >/dev/null 2>&1 &
SESSION_AUTH9=$!
docker exec -i "$CONTENEUR" psql -X -q -U supabase_storage_admin -h localhost -d "$DB9" \
  -c "begin; select count(*) from storage.objects; select pg_sleep(60); commit;" >/dev/null 2>&1 &
SESSION_STORAGE9=$!
VERROUS9=0
for _ in $(seq 1 50); do
  if [ "$(admin -d "$DB9" -Atc "select count(distinct l.relation) from pg_catalog.pg_locks l
                                 where l.granted and l.pid <> pg_backend_pid()
                                   and l.relation in ('auth.refresh_tokens'::regclass, 'storage.objects'::regclass)")" -ge 2 ]; then
    VERROUS9=1; break
  fi
  sleep 0.2
done
constat "$VERROUS9" "Deux autres sessions tiennent auth.refresh_tokens et storage.objects"
SORTIE_SOCLE9="$(mktemp "${TMPDIR:-/tmp}/capsul-socle9.XXXXXX")"
SORTIE_PAGE9="$(mktemp "${TMPDIR:-/tmp}/capsul-page9.XXXXXX")"
DEBUT9=$(date +%s)
( if appliquer_migration "$DB9" "$SOCLE" >"$SORTIE_SOCLE9" 2>&1; then echo "socle passé" >>"$SORTIE_SOCLE9"; fi ) &
SOCLE9=$!
sleep 0.5
# Une page de l'application pendant ce temps : session comme celle de PostgREST, compte de Quentin, statement_timeout
# de 8 s (celui du rôle authenticated). Elle lit users, que le socle verrouille.
docker exec -i "$CONTENEUR" psql -X -q -At -U authenticator -h localhost -d "$DB9" \
  -c "begin" \
  -c "select set_config('role', 'authenticated', true), set_config('request.jwt.claims', '{\"sub\":\"3a000000-0000-4000-8000-000000000004\",\"role\":\"authenticated\"}', true)" \
  -c "set local statement_timeout = '8s'" \
  -c "select full_name from public.users where id = '3a000000-0000-4000-8000-000000000004'" \
  -c "commit" >"$SORTIE_PAGE9" 2>&1 &
PAGE9=$!
sleep 2.5
# Le service Auth termine sa transaction : le socle obtient auth.refresh_tokens et attend storage.objects.
admin -d "$DB9" -c "select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
                     where datname = '$DB9' and usename = 'supabase_auth_admin' and query like '%pg_sleep(60)%';" >/dev/null
wait "$SOCLE9" 2>/dev/null || true
DUREE9=$(( $(date +%s) - DEBUT9 ))
wait "$PAGE9" 2>/dev/null || true
if grep -qF "terminating connection due to transaction timeout" "$SORTIE_SOCLE9"; then
  constat 1 "Le socle s'annule avec le message : « terminating connection due to transaction timeout »"
else
  constat 0 "Le socle s'annule avec le message attendu « terminating connection due to transaction timeout »"
  head -5 "$SORTIE_SOCLE9"
fi
if [ "$DUREE9" -le 7 ]; then
  constat 1 "Le socle ne retient pas ses verrous au-delà du transaction_timeout de 6 s (${DUREE9} s)"
else
  constat 0 "Le socle ne retient pas ses verrous au-delà du transaction_timeout de 6 s (${DUREE9} s)"
fi
if grep -qx "Quentin TEST" "$SORTIE_PAGE9"; then
  constat 1 "La page qui attendait derrière le socle répond avant son statement_timeout de 8 s"
else
  constat 0 "La page qui attendait derrière le socle répond avant son statement_timeout de 8 s"
  head -3 "$SORTIE_PAGE9"
fi
admin -d "$DB9" -c "select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
                     where datname = '$DB9' and query like '%pg_sleep(60)%' and pid <> pg_backend_pid();" >/dev/null
wait "$SESSION_AUTH9" "$SESSION_STORAGE9" 2>/dev/null || true
rm -f "$SORTIE_SOCLE9" "$SORTIE_PAGE9"
if [ "$AVANT9" = "$(etat_base "$DB9")" ]; then
  constat 1 "Base inchangée après l'annulation ($(grep -c . <<<"$AVANT9") empreintes : schéma et contenu des tables)"
else
  constat 0 "Base inchangée après l'annulation"
fi

echo "== Scénario 10 : interblocage entre le socle et une page qui lit des fiches, la page échoue une fois"
DB10="${PREFIXE}_10"
preparer_base "$DB10" admin
QUENTIN10="3a000000-0000-4000-8000-000000000004"
FICHES10="select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.projects t"
FICHES_AVANT10="$(admin -d "$DB10" -Atc "$FICHES10")"
# Verrous de cette base seulement : deux bases copiées du même modèle ont les mêmes identifiants de tables.
CETTE_BASE10="l.database = (select d.oid from pg_catalog.pg_database d where d.datname = pg_catalog.current_database())"
SORTIE_CONTROLE10="$(mktemp "${TMPDIR:-/tmp}/capsul-controle10.XXXXXX")"
SORTIE_AUTH10="$(mktemp "${TMPDIR:-/tmp}/capsul-auth10.XXXXXX")"
SORTIE_SOCLE10="$(mktemp "${TMPDIR:-/tmp}/capsul-socle10.XXXXXX")"
SORTIE_PAGE10="$(mktemp "${TMPDIR:-/tmp}/capsul-page10.XXXXXX")"
PIDS10=()
# Page de Quentin : session comme celle de PostgREST, qui lit ses fiches (tableau de bord).
PAGE_QUENTIN10=(-c "begin"
  -c "select set_config('role', 'authenticated', true), set_config('request.jwt.claims', '{\"sub\":\"$QUENTIN10\",\"role\":\"authenticated\"}', true)"
  -c "select 'fiches lues : ' || count(*) from public.projects"
  -c "commit")
# Enchaînement réglé par les verrous, jamais par des délais :
#   1. une session de contrôle prend le verrou consultatif 4210 ;
#   2. une connexion de Quentin (service Auth) met à jour auth.users, puis attend ce verrou avant de valider ;
#   3. le socle verrouille public.users (section 2), puis attend auth.users pour créer on_auth_user_email_change ;
#   4. la page de Quentin verrouille projects ; l'ancienne policy projects_owner appelle private.is_admin() pour
#      les fiches de ses collègues, qui lit public.users : la page attend le socle ;
#   5. dès que la page attend, la session de contrôle relâche son verrou : la connexion se termine et le socle
#      demande projects (drop policy projects_owner), que la page tient. La page vérifie le cycle une seconde
#      après le début de son attente (deadlock_timeout), avant le socle : c'est elle qui est annulée.
admin -d "$DB10" >"$SORTIE_CONTROLE10" 2>&1 <<'SQL' &
select pg_catalog.pg_advisory_lock(4210);
do $$
declare
  v_debut timestamptz := pg_catalog.clock_timestamp();
begin
  while not exists (select 1 from pg_catalog.pg_locks l
                     where l.database = (select d.oid from pg_catalog.pg_database d
                                          where d.datname = pg_catalog.current_database())
                       and l.relation = 'public.users'::regclass and not l.granted) loop
    if pg_catalog.clock_timestamp() - v_debut > interval '15 seconds' then
      raise exception 'la page n''a jamais attendu public.users';
    end if;
    perform pg_catalog.pg_sleep(0.01);
  end loop;
end $$;
select pg_catalog.pg_advisory_unlock(4210);
SQL
PIDS10+=($!)
PRET10=0
if attendre_que "$DB10" "select exists (select 1 from pg_catalog.pg_locks l
                                         where $CETTE_BASE10 and l.locktype = 'advisory' and l.objid = 4210 and l.granted)"; then
  docker exec -i "$CONTENEUR" psql -X -q -At -U supabase_auth_admin -h localhost -d "$DB10" \
    -c "begin; update auth.users set last_sign_in_at = now() where id = '$QUENTIN10'; select pg_catalog.pg_advisory_lock(4210); commit;" \
    >"$SORTIE_AUTH10" 2>&1 &
  PIDS10+=($!)
  if attendre_que "$DB10" "select exists (select 1 from pg_catalog.pg_locks l
                                           where $CETTE_BASE10 and l.locktype = 'advisory' and l.objid = 4210 and not l.granted)"; then
    ( if appliquer_migration "$DB10" "$SOCLE" >"$SORTIE_SOCLE10" 2>&1; then echo "socle passé" >>"$SORTIE_SOCLE10"; fi ) &
    PIDS10+=($!)
    if attendre_que "$DB10" "select exists (select 1 from pg_catalog.pg_locks l
                                             where $CETTE_BASE10 and l.relation = 'auth.users'::regclass and not l.granted)
                               and exists (select 1 from pg_catalog.pg_locks l
                                             where $CETTE_BASE10 and l.relation = 'public.users'::regclass and l.granted
                                               and l.mode = 'AccessExclusiveLock')"; then
      PRET10=1
    fi
  fi
fi
constat "$PRET10" "Une connexion de Quentin tient auth.users, et le socle, qui verrouille déjà public.users, l'attend"
if [ "$PRET10" = 1 ]; then
  docker exec -i "$CONTENEUR" psql -X -q -At -U authenticator -h localhost -d "$DB10" "${PAGE_QUENTIN10[@]}" >"$SORTIE_PAGE10" 2>&1 || true
else
  # Rien ne doit rester en attente après un constat raté.
  admin -d "$DB10" -c "select pg_catalog.pg_terminate_backend(pid) from pg_catalog.pg_stat_activity
                       where datname = '$DB10' and pid <> pg_backend_pid();" >/dev/null
fi
wait ${PIDS10[@]+"${PIDS10[@]}"} 2>/dev/null || true
if grep -qF "deadlock detected" "$SORTIE_PAGE10" && grep -qx "socle passé" "$SORTIE_SOCLE10"; then
  constat 1 "L'interblocage annule la page (« deadlock detected »), pas le socle, qui passe"
else
  constat 0 "L'interblocage annule la page (« deadlock detected »), pas le socle, qui passe"
  head -3 "$SORTIE_PAGE10"; head -5 "$SORTIE_SOCLE10"; head -3 "$SORTIE_CONTROLE10"
fi
if [ "$(admin -d "$DB10" -Atc "select last_sign_in_at is not null from auth.users where id = '$QUENTIN10'")" = "t" ]; then
  constat 1 "La connexion de Quentin aboutit"
else
  constat 0 "La connexion de Quentin aboutit"
  head -3 "$SORTIE_AUTH10"
fi
# Sortie gardée entière, puis cherchée : au bout d'un tube, grep -q peut interrompre psql et pipefail compterait
# alors un échec.
RECHARGEE10="$(docker exec -i "$CONTENEUR" psql -X -q -At -U authenticator -h localhost -d "$DB10" "${PAGE_QUENTIN10[@]}" 2>&1 || true)"
if grep -qx "fiches lues : 3" <<<"$RECHARGEE10"; then
  constat 1 "La même page, rechargée après le socle, lit les 3 fiches de Quentin"
else
  constat 0 "La même page, rechargée après le socle, lit les 3 fiches de Quentin"
fi
if [ "$FICHES_AVANT10" = "$(admin -d "$DB10" -Atc "$FICHES10")" ]; then
  constat 1 "Fiches inchangées (contenu de public.projects)"
else
  constat 0 "Fiches inchangées (contenu de public.projects)"
fi
rm -f "$SORTIE_CONTROLE10" "$SORTIE_AUTH10" "$SORTIE_SOCLE10" "$SORTIE_PAGE10"
# L'en-tête du socle doit décrire ce scénario : la page compte parmi les requêtes qu'un interblocage peut annuler.
# Lignes de commentaire mises bout à bout, pour ne pas dépendre de la coupure des lignes.
EN_TETE10="$(awk '!/^--/ { exit } { sub(/^--[ \t]*/, ""); printf "%s ", $0 }' "$SOCLE" | tr -s ' ')"
if grep -qF "soit la requête de l'autre session : une page, un enregistrement, une connexion ou un envoi de photo échoue" \
     <<<"$EN_TETE10"; then
  constat 1 "L'en-tête du socle compte la page parmi les requêtes qu'un interblocage peut annuler"
else
  constat 0 "L'en-tête du socle compte la page parmi les requêtes qu'un interblocage peut annuler"
fi

echo "$TOTAL_TESTS vérifications, $TOTAL_ECHECS échecs."
[ "$TOTAL_ECHECS" -eq 0 ]
