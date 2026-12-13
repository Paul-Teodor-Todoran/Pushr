#!/bin/sh
set -eu
umask 077

backup() {
  archive="/backups/pushr-$(date -u +%Y%m%dT%H%M%SZ).dump"
  pg_dump --format=custom --file="$archive.tmp"
  pg_restore --list "$archive.tmp" >/dev/null
  mv "$archive.tmp" "$archive"
  echo "Saved $archive"
}

case "${1:-}" in
  daily)
    while true; do
      backup
      sleep 86400
    done
    ;;
  once) backup ;;
  verify)
    # Only clean up a scratch database that this run successfully created.
    latest=''
    for file in /backups/pushr-*.dump; do
      if [ -f "$file" ]; then latest="$file"; fi
    done
    [ -n "$latest" ] || { echo "No archive found" >&2; exit 1; }
    scratch="pushr_verify_$(date -u +%s)_$$"
    createdb --template=template0 "$scratch"
    trap 'dropdb "$scratch"' EXIT
    pg_restore --exit-on-error --single-transaction --dbname="$scratch" "$latest"
    psql --no-psqlrc --set ON_ERROR_STOP=1 --dbname="$scratch" -c 'SELECT count(*) AS migrations FROM schema_migrations; SELECT count(*) AS sessions FROM workout_sessions;'
    echo "Restored $latest into $scratch"
    ;;
  *) echo "Use daily, once or verify" >&2; exit 2 ;;
esac
