#!/bin/sh
# Read-only check for bind/volume mounts that hide shipped application code.
set -eu
die() { echo "EmuHub: $*" >&2; exit 1; }
if [ "$#" -eq 0 ]; then
  web=$(docker compose ps -q frontend)
  admin=$(docker compose ps -q management)
  set -- "$web" "$admin"
fi
[ "$#" -eq 2 ] || die 'Usage: sh check-runtime-mounts.sh [frontend-container admin-container]'

first=
failed=0
for container do
  case "$container" in ''|-*|*[!a-zA-Z0-9_.-]*) die 'Expected one container per service.' ;; esac
  # Never print environment variables, host paths or private Compose settings.
  info=$(docker container inspect --format '{{.Id}} {{.State.Running}} {{.Image}}{{range .Mounts}}{{println}}{{.Destination}}{{end}}' "$container")
  header=$(printf '%s\n' "$info" | head -n 1)
  id=${header%% *}
  image=${header##* }
  [ -n "$id" ] && [ "$header" = "$id true $image" ] || die "$container is not running."
  if [ -z "$first" ]; then
    first=$id
    expected=$image
  else
    [ "$id" != "$first" ] || die 'Expected two different containers.'
    [ "$image" = "$expected" ] || die 'Admin and frontend use different images.'
  fi
  if ! printf '%s\n' "$info" | awk '
    NR == 1 { next }
    $0 == "/" || $0 == "/app" || /^\/app\/(server|public|node_modules)(\/|$)/ {
      print "Application mount: " $0
      blocked=1
    }
    END { exit blocked ? 1 : 0 }
  '; then
    echo "$container: application files are masked." >&2
    failed=1
  fi
done
[ "$failed" = 0 ] || die 'Not a stock deployment. Review the listed mounts before updating.'
echo "PASS: both containers use $expected with no mounts over application code."
