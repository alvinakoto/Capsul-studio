# Fonctions communes du banc local des migrations, sourcées par test/rls/lancer.sh et
# test/rls/essai_sur_existant.sh (jamais exécutées seules) : conteneur Postgres, base modèle, bases vierges,
# application d'une migration comme apply_migration, lecture d'un fichier de tests pgTAP.
#
# Compatible avec le bash 3.2 de macOS (ni mapfile ni tableau associatif) et avec une machine sans flock
# (absent de macOS) : le verrou qui sépare deux lancements simultanés n'est pris que si flock existe.
#
# Le script qui source ce fichier définit ICI (dossier test/rls) avant de le faire.

IMAGE="supabase/postgres:17.6.1.155"   # même version que la production
CONTENEUR="capsul-pg"
MODELE="capsul_modele"
VERROU="${TMPDIR:-/tmp}/capsul-pg-modele.lock"
TOTAL_TESTS=0
TOTAL_ECHECS=0

# Arrête le script avec un message sur la sortie d'erreur.
echec() {
  echo "$*" >&2
  exit 1
}

# Un nom de base est interpolé dans du SQL : minuscules, chiffres et _, en commençant par une lettre. Les bases
# du système et la base modèle sont refusées (le banc supprime puis recrée la base demandée).
verifier_nom_base() {
  # Classes écrites en entier : une plage [a-z] dépend de la langue du système.
  case "$1" in
    ''|*[!abcdefghijklmnopqrstuvwxyz0123456789_]*|[!abcdefghijklmnopqrstuvwxyz]*)
      echec "Nom de base invalide : « $1 » (minuscules, chiffres et _, en commençant par une lettre)." ;;
    postgres|template0|template1|"$MODELE") echec "Nom de base réservé : « $1 »." ;;
  esac
}

# Docker, puis le conteneur Postgres. Sous Linux, le démon est démarré s'il ne tourne pas ; sous macOS,
# Docker Desktop doit être lancé à la main. Aucun port n'est publié : tout passe par docker exec (le port
# 54322 est celui de la pile locale de la CLI Supabase, qui peut tourner à côté).
demarrer_postgres() {
  local pret=0
  if ! docker info >/dev/null 2>&1; then
    if command -v dockerd >/dev/null 2>&1; then
      (nohup dockerd >"${TMPDIR:-/tmp}/dockerd-capsul.log" 2>&1 &)
      for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
    fi
    docker info >/dev/null 2>&1 || echec "Docker ne répond pas : lancer Docker Desktop (ou le service docker), puis relancer."
  fi
  docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE" >/dev/null
  if ! docker start "$CONTENEUR" >/dev/null 2>&1; then
    docker run -d --name "$CONTENEUR" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
  fi
  for _ in $(seq 1 60); do
    if docker exec "$CONTENEUR" pg_isready -U postgres -h localhost >/dev/null 2>&1; then pret=1; break; fi
    sleep 1
  done
  [ "$pret" = 1 ] || echec "Postgres ne répond pas dans le conteneur $CONTENEUR (voir docker logs $CONTENEUR)."
}

# psql en supabase_admin (superutilisateur : modèle, données de test) ou en postgres sur une base donnée
# (rôle des migrations et des tests, non superutilisateur comme en production).
admin() { docker exec -i "$CONTENEUR" psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -h localhost "$@"; }
pg_db() { local db="$1"; shift; docker exec -i "$CONTENEUR" psql -X -q -v ON_ERROR_STOP=1 -U postgres -h localhost -d "$db" "$@"; }

# Base vierge : copie de la base modèle, propriétaire postgres comme la base de production. Le modèle est la
# base « postgres » de l'image (schémas auth, storage, extensions) complétée par plateforme_locale.sql ; il est
# reconstruit quand ce fichier change (sa signature est gardée en commentaire de la base modèle).
creer_base_vierge() {
  local db="$1" verrou=0 signature actuelle
  verifier_nom_base "$db"
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$VERROU"
    flock 9
    verrou=1
  fi
  signature="plateforme_locale.sql $(cksum < "$ICI/plateforme_locale.sql" | awk '{print $1 "-" $2}')"
  actuelle="$(admin -d template1 -Atc "select coalesce((select coalesce(pg_catalog.shobj_description(oid, 'pg_database'), 'sans signature') from pg_catalog.pg_database where datname = '$MODELE'), 'absent')")"
  if [ "$actuelle" != "$signature" ]; then
    # pg_cron et pg_net gardent une session ouverte sur « postgres » : on les coupe le temps de la copie
    admin -d template1 -c "set client_min_messages = warning;" \
                       -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('postgres', '$MODELE') and pid <> pg_backend_pid();" \
                       -c "drop database if exists $MODELE with (force);" \
                       -c "create database $MODELE with template postgres;" >/dev/null
    admin -d "$MODELE" < "$ICI/plateforme_locale.sql"
    admin -d template1 -c "comment on database $MODELE is '$signature';" >/dev/null
  fi
  admin -d template1 -c "set client_min_messages = warning;" \
                     -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$MODELE' and pid <> pg_backend_pid();" \
                     -c "drop database if exists $db with (force);" \
                     -c "create database $db with template $MODELE owner postgres;" >/dev/null
  if [ "$verrou" = 1 ]; then flock -u 9; fi
}

# Applique un fichier de migration comme apply_migration : rôle postgres, une seule transaction. En cas
# d'erreur, rien n'est appliqué, le message de Postgres est affiché et la fonction échoue.
appliquer_migration() {
  local db="$1" fichier="$2" sortie
  if ! sortie="$(pg_db "$db" -1 -f - < "$fichier" 2>&1)"; then
    printf '%s\n' "$sortie" >&2
    return 1
  fi
}

# pgTAP et aides de test (schéma tests) : base de test seulement, jamais en production.
installer_aides_tests() {
  local db="$1"
  admin -d "$db" -c "create extension if not exists pgtap with schema extensions;" \
                 -c "grant usage on schema extensions to anon, authenticated;" \
                 -c "grant execute on all functions in schema extensions to anon, authenticated;" >/dev/null
  admin -d "$db" < "$ICI/aide_tests.sql"
}

# Constat hors pgTAP (scénarios de essai_sur_existant.sh) : $1 vaut 1 si le constat est bon, $2 est son libellé.
constat() {
  TOTAL_TESTS=$((TOTAL_TESTS + 1))
  if [ "$1" = 1 ]; then
    echo "✓ $2"
  else
    echo "✗ $2"
    TOTAL_ECHECS=$((TOTAL_ECHECS + 1))
  fi
}

# Joue des tests pgTAP lus sur l'entrée standard et affiche « ✓ libellé : N ok » ou le détail des échecs. Une
# erreur SQL ou un nombre de tests différent du plan compte comme un échec. $3 : rôle de connexion, postgres par
# défaut ; authenticator pour une session ouverte comme celle de PostgREST (connexion locale en trust dans le
# conteneur, aucun mot de passe).
# Cumule TOTAL_TESTS et TOTAL_ECHECS : appeler avec une redirection (< fichier, < <(commande)), jamais au bout
# d'un tube, qui la ferait tourner dans un sous-shell et perdrait les totaux.
jouer_tap() {
  local db="$1" libelle="$2" connexion="${3:-postgres}" sortie n_ok n_ko erreurs
  sortie="$(docker exec -i "$CONTENEUR" psql -X -q -v ON_ERROR_STOP=1 -U "$connexion" -h localhost -d "$db" -At 2>&1 || true)"
  n_ok=$(grep -c '^ok ' <<<"$sortie" || true)
  n_ko=$(grep -c '^not ok ' <<<"$sortie" || true)
  erreurs=$(grep -E '^(psql:|ERROR|ERREUR)|# Looks like' <<<"$sortie" || true)
  TOTAL_TESTS=$((TOTAL_TESTS + n_ok + n_ko))
  TOTAL_ECHECS=$((TOTAL_ECHECS + n_ko))
  if [ "$n_ko" -gt 0 ] || [ -n "$erreurs" ]; then
    echo "✗ $libelle : $n_ok ok, $n_ko en échec"
    grep -E -A3 '^not ok |^(psql:|ERROR)|# Looks like' <<<"$sortie" | head -60
    if [ -n "$erreurs" ] && [ "$n_ko" -eq 0 ]; then TOTAL_ECHECS=$((TOTAL_ECHECS + 1)); fi
  else
    echo "✓ $libelle : $n_ok ok"
  fi
}
