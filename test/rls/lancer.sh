#!/usr/bin/env bash
# Banc de tests local des migrations et des droits (RLS), sans toucher à la production.
#
# Base : l'image Docker supabase/postgres de la même version que la production (17.6.1.155), complétée
# par test/rls/plateforme_locale.sql (auth.uid() et Storage comme sur la plateforme).
#
# Étapes : base vierge -> toutes les migrations de supabase/migrations, dans l'ordre de leur nom, chacune en
# rôle postgres et dans une seule transaction (comme apply_migration) -> pgTAP et aides de test -> données de
# test -> fichiers test/rls/[0-9]*.sql, sous le rôle postgres, sauf ceux dont le nom finit par « _api.sql » :
# ceux-là sont joués dans une session ouverte comme celle de PostgREST (rôle de connexion authenticator).
# Sans fichier désigné, il vérifie aussi que chaque migration postérieure à la migration de base commence par
# ses bornes de verrouillage (lock_timeout et transaction_timeout).
#
# Usage, depuis la racine du dépôt (ou de n'importe où) :
#   test/rls/lancer.sh                      # tout : migrations, données, tous les tests
#   test/rls/lancer.sh --db capsul_moi      # nom de base (une base par personne ou par agent)
#   test/rls/lancer.sh --migrations-seules  # s'arrête après les migrations (vérifie qu'elles passent)
#   test/rls/lancer.sh 03_clients.sql       # seulement ces fichiers de test
#   test/rls/lancer.sh --empreintes         # compare la migration de base aux empreintes de production
# Sortie : résumé « N tests, M échecs » ; code de retour non nul au premier problème.
# Prérequis : Docker (sous macOS, Docker Desktop lancé). Marche avec le bash 3.2 de macOS, sans flock.
# Voir aussi test/rls/essai_sur_existant.sh (migrations du sprint 1 sur des données comme en production).
set -euo pipefail

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ICI/../.." && pwd)"
. "$ICI/commun.sh"

DB="capsul_test"
MIGRATIONS_SEULES=0
EMPREINTES=0
FICHIERS=()

while [ $# -gt 0 ]; do
  case "$1" in
    --db) [ $# -ge 2 ] || echec "--db attend un nom de base."; DB="$2"; shift 2 ;;
    --migrations-seules) MIGRATIONS_SEULES=1; shift ;;
    --empreintes) EMPREINTES=1; shift ;;
    -*) echec "Option inconnue : $1 (voir l'en-tête de test/rls/lancer.sh)." ;;
    *) FICHIERS+=("$(basename "$1")"); shift ;;   # « 03_clients.sql » ou « test/rls/03_clients.sql »
  esac
done
verifier_nom_base "$DB"

pg() { pg_db "$DB" "$@"; }

# 1 à 3. Docker, conteneur, base vierge
demarrer_postgres
creer_base_vierge "$DB"

# 4. Migrations, dans l'ordre
if [ "$EMPREINTES" = 1 ]; then
  appliquer_migration "$DB" "$REPO/supabase/migrations/20261203100000_schema_initial.sql" \
    || echec "ÉCHEC de la migration de base (voir ci-dessus)."
  RELEVE="${TMPDIR:-/tmp}/empreintes-$DB.tsv"
  pg -At -F $'\t' < "$ICI/empreintes.sql" | grep -v '^SET$' | sort > "$RELEVE"
  if [ -f "$ICI/empreintes_production.tsv" ] && diff <(sort "$ICI/empreintes_production.tsv") "$RELEVE"; then
    echo "Migration de base identique à la production ($(wc -l < "$RELEVE" | tr -d ' ') empreintes)."; exit 0
  else
    echo "Écarts avec la production (voir ci-dessus)."; exit 1
  fi
fi
N_MIGRATIONS=0
for m in "$REPO"/supabase/migrations/[0-9]*.sql; do
  [ -f "$m" ] || continue
  appliquer_migration "$DB" "$m" || echec "ÉCHEC de la migration $(basename "$m") (voir ci-dessus) : rien n'en est appliqué."
  N_MIGRATIONS=$((N_MIGRATIONS + 1))
done
echo "Migrations appliquées : $N_MIGRATIONS."
[ "$MIGRATIONS_SEULES" = 1 ] && exit 0

# 5. pgTAP, aides de test et données de test (base de test seulement, jamais en production)
installer_aides_tests "$DB"
admin -d "$DB" < "$ICI/donnees_test.sql"

# 6. Tests
if [ ${#FICHIERS[@]} -eq 0 ]; then
  while IFS= read -r f; do FICHIERS+=("$f"); done < <(cd "$ICI" && ls [0-9]*.sql 2>/dev/null)
  # Bornes de verrouillage : chaque migration postérieure à la migration de base commence (après ses commentaires)
  # par lock_timeout et transaction_timeout. essai_sur_existant.sh, scénarios 8 et 9, les vérifie en situation
  # sur le socle ; ce contrôle les garde dans toutes les migrations, annulations comprises.
  for m in "$REPO"/supabase/migrations/[0-9]*.sql; do
    [ "$(basename "$m")" = "20261203100000_schema_initial.sql" ] && continue
    if [ "$(grep -v -E '^[[:space:]]*(--|$)' "$m" | head -2)" = "set local lock_timeout = '5s';
set local transaction_timeout = '6s';" ]; then
      constat 1 "$(basename "$m") commence par lock_timeout (5 s) et transaction_timeout (6 s)"
    else
      constat 0 "$(basename "$m") commence par lock_timeout (5 s) et transaction_timeout (6 s)"
    fi
  done
fi
for f in ${FICHIERS[@]+"${FICHIERS[@]}"}; do
  if [ ! -f "$ICI/$f" ]; then
    echo "✗ $f : fichier introuvable dans test/rls"
    TOTAL_ECHECS=$((TOTAL_ECHECS + 1))
    continue
  fi
  case "$f" in
    *_api.sql) jouer_tap "$DB" "$f" authenticator < "$ICI/$f" ;;   # session comme celle de PostgREST
    *) jouer_tap "$DB" "$f" < "$ICI/$f" ;;
  esac
done
echo "$TOTAL_TESTS tests, $TOTAL_ECHECS échecs."
[ "$TOTAL_ECHECS" -eq 0 ]
