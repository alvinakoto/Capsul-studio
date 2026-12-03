#!/usr/bin/env bash
# Banc de tests local des migrations et des droits (RLS), sans toucher à la production.
#
# Base : l'image Docker supabase/postgres de la même version que la production (17.6.1.155), complétée
# par test/rls/plateforme_locale.sql (auth.uid() et Storage comme sur la plateforme).
#
# Étapes : base vierge -> toutes les migrations de supabase/migrations (dans l'ordre, rôle postgres,
# comme apply_migration) -> pgTAP et aides de test -> données de test -> fichiers test/rls/[0-9]*.sql.
#
# Usage :
#   test/rls/lancer.sh                      # tout : migrations, données, tous les tests
#   test/rls/lancer.sh --db capsul_moi      # nom de base (une base par personne ou par agent)
#   test/rls/lancer.sh --migrations-seules  # s'arrête après les migrations (vérifie qu'elles passent)
#   test/rls/lancer.sh 03_clients.sql       # seulement ces fichiers de test
#   test/rls/lancer.sh --empreintes         # compare la migration de base aux empreintes de production
# Sortie : résumé « N tests, M échecs » ; code de retour non nul au premier problème.
set -euo pipefail

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ICI/../.." && pwd)"
IMAGE="supabase/postgres:17.6.1.155"
CONTENEUR="capsul-pg"
MODELE="capsul_modele"
DB="capsul_test"
MIGRATIONS_SEULES=0
EMPREINTES=0
FICHIERS=()

while [ $# -gt 0 ]; do
  case "$1" in
    --db) DB="$2"; shift 2 ;;
    --migrations-seules) MIGRATIONS_SEULES=1; shift ;;
    --empreintes) EMPREINTES=1; shift ;;
    *) FICHIERS+=("$1"); shift ;;
  esac
done

# 1. Docker et le conteneur Postgres
if ! docker info >/dev/null 2>&1; then
  (nohup dockerd >/tmp/dockerd-capsul.log 2>&1 &)
  for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE" >/dev/null
if ! docker start "$CONTENEUR" >/dev/null 2>&1; then
  docker run -d --name "$CONTENEUR" -e POSTGRES_PASSWORD=postgres -p 54322:5432 "$IMAGE" >/dev/null
fi
for _ in $(seq 1 60); do docker exec "$CONTENEUR" pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 1; done

admin() { docker exec -i "$CONTENEUR" psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -h localhost "$@"; }
pg()    { docker exec -i "$CONTENEUR" psql -X -q -v ON_ERROR_STOP=1 -U postgres -h localhost -d "$DB" "$@"; }

# 2 et 3 sous verrou : deux lancements simultanés ne copient jamais le modèle en même temps
exec 9>/tmp/capsul-pg-modele.lock
flock 9

# 2. Base modèle : copie de la base « postgres » de l'image (schémas auth, storage, extensions) + plateforme
if [ -z "$(admin -d template1 -Atc "select 1 from pg_database where datname = '$MODELE'")" ]; then
  # pg_cron et pg_net gardent une session ouverte sur « postgres » : on les coupe le temps de la copie
  admin -d template1 -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'postgres' and pid <> pg_backend_pid();" \
                     -c "create database $MODELE with template postgres;" >/dev/null
  admin -d "$MODELE" < "$ICI/plateforme_locale.sql"
fi

# 3. Base de test vierge (propriétaire postgres, comme la base de production)
admin -d template1 -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('$DB', '$MODELE') and pid <> pg_backend_pid();" >/dev/null
admin -d template1 -c "drop database if exists $DB;" 2>/dev/null >/dev/null
admin -d template1 -c "create database $DB with template $MODELE owner postgres;" >/dev/null
flock -u 9

# 4. Migrations, dans l'ordre
if [ "$EMPREINTES" = 1 ]; then
  pg < "$REPO/supabase/migrations/20261203100000_schema_initial.sql"
  pg -At -F $'\t' < "$ICI/empreintes.sql" | grep -v '^SET$' | sort > "/tmp/empreintes-$DB.tsv"
  if [ -f "$ICI/empreintes_production.tsv" ] && diff <(sort "$ICI/empreintes_production.tsv") "/tmp/empreintes-$DB.tsv"; then
    echo "Migration de base identique à la production ($(wc -l < "/tmp/empreintes-$DB.tsv") empreintes)."; exit 0
  else
    echo "Écarts avec la production (voir ci-dessus)."; exit 1
  fi
fi
for m in "$REPO"/supabase/migrations/[0-9]*.sql; do
  if ! pg < "$m" 2>/tmp/migration-$DB.err; then
    echo "ÉCHEC de la migration $(basename "$m") :"; cat /tmp/migration-$DB.err; exit 1
  fi
done
echo "Migrations appliquées : $(ls "$REPO"/supabase/migrations/[0-9]*.sql | wc -l)."
[ "$MIGRATIONS_SEULES" = 1 ] && exit 0

# 5. pgTAP et aides de test (base de test seulement, jamais en production)
admin -d "$DB" -c "create extension if not exists pgtap with schema extensions;" \
               -c "grant usage on schema extensions to anon, authenticated;" \
               -c "grant execute on all functions in schema extensions to anon, authenticated;" >/dev/null
[ -f "$ICI/aide_tests.sql" ] && admin -d "$DB" < "$ICI/aide_tests.sql"
[ -f "$ICI/donnees_test.sql" ] && admin -d "$DB" < "$ICI/donnees_test.sql"

# 6. Tests
if [ ${#FICHIERS[@]} -eq 0 ]; then
  mapfile -t FICHIERS < <(cd "$ICI" && ls [0-9]*.sql 2>/dev/null)
fi
TOTAL=0; ECHECS=0
for f in "${FICHIERS[@]}"; do
  SORTIE="$(pg -At < "$ICI/$f" 2>&1 || true)"
  N_OK=$(grep -c '^ok ' <<<"$SORTIE" || true)
  N_KO=$(grep -c '^not ok ' <<<"$SORTIE" || true)
  ERR=$(grep -E '^(psql:|ERROR|ERREUR)|# Looks like' <<<"$SORTIE" || true)
  TOTAL=$((TOTAL + N_OK + N_KO)); ECHECS=$((ECHECS + N_KO))
  if [ "$N_KO" -gt 0 ] || [ -n "$ERR" ]; then
    echo "✗ $f : $N_OK ok, $N_KO en échec"
    grep -E -A3 '^not ok |^(psql:|ERROR)|# Looks like' <<<"$SORTIE" | head -60
    [ -n "$ERR" ] && [ "$N_KO" -eq 0 ] && ECHECS=$((ECHECS + 1))
  else
    echo "✓ $f : $N_OK ok"
  fi
done
echo "$TOTAL tests, $ECHECS échecs."
[ "$ECHECS" -eq 0 ]
