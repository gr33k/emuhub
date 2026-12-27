#!/bin/sh
# Run from the folder containing your EmuHub compose.yml.
set -eu
umask 077
export LC_ALL=C
repo=gr33k420/emuhub
action=${1:-check}
die() { echo "EmuHub: $*" >&2; exit 1; }
compose() { docker compose --env-file .env -f compose.yml "$@"; }
case "$action" in
  start|backup|check|update|listen|wait-for-admin) ;;
  *) die 'Use: sh emuhub.sh [start [server-ip]|check|backup|update|listen]' ;;
esac

[ -z "${DOCKER_HOST-}${EMUHUB_IMAGE-}${COMPOSE_FILE-}${COMPOSE_PROJECT_NAME-}${COMPOSE_ENV_FILES-}" ] ||
  die 'Unset Docker host, project, Compose file and image overrides first.'
case $(docker context inspect --format '{{.Endpoints.docker.Host}}') in
  unix://*) ;;
  *) die 'Use a local Docker engine.' ;;
esac
if [ "$action" = start ]; then
  [ -f compose.yml ] && [ ! -L compose.yml ] || die 'Run this next to your compose.yml.'
  docker compose -f compose.yml up -d
  binding=$(docker compose -f compose.yml port management 3000)
  host=${2:-localhost}
  case "$binding" in
    127.*|\[::1\]:*) host=localhost ;;
    0.0.0.0:*|\[::\]:*) ;;
    *) host=${binding%:*} ;;
  esac
  docker compose -f compose.yml exec -T management node /app/server/first-setup.cjs "$host" "${binding##*:}"
  exit
fi
for f in compose.yml .env; do
  [ -f "$f" ] && [ ! -L "$f" ] || die "Run in the starter folder with a regular $f."
done
for f in config data; do
  [ -d "$f" ] && [ ! -L "$f" ] || die "Expected a local $f folder."
done
for f in *compose.override.y*ml; do
  [ ! -e "$f" ] || die 'Custom Compose overrides need a manual backup and update.'
done
# A foreground listener holds no maintenance lock. Each request gets a fresh
# process, which rechecks the running stack and the official digest list.
confirmed=
if [ "$action" = listen ]; then
  echo 'Waiting for confirmation in Admin. No automatic installs. Ctrl+C to stop.'
  while :; do
    if ! sh "$0" wait-for-admin; then
      echo 'Helper disconnected or update failed. Check the log before retrying.' >&2
      sleep 10
    fi
  done
fi
if [ "$action" = wait-for-admin ]; then
  listener=$(compose ps -q management)
  [ -n "$listener" ] || die 'Start Admin first.'
  # Linux abstract socket: no published port, file, shared volume or queued
  # requests. Bind once in Admin's network namespace, then exit on acceptance.
  confirmed=$(docker exec "$listener" node -e '
    const net = require("node:net");
    const key = require("node:crypto").randomBytes(24).toString("hex");
    let accepted = false;
    const server = net.createServer({allowHalfOpen:true}, socket => {
      let line = "";
      socket.on("error", () => {}).setTimeout(2500, () => socket.destroy());
      socket.on("data", buf => {
        line += buf.toString();
        if (line.length > 240) socket.destroy();
      });
      socket.on("end", () => {
        if (accepted) return socket.destroy();
        if (line === "check") return socket.end(key);
        const [token, ...fields] = line.split(" ");
        if (token !== key || fields.length !== 3) return socket.destroy();
        accepted = true;
        server.close();
        socket.end("accepted");
        console.log(fields.join(" "));
      });
    });
    server.listen("\0emuhub-update-v1");
    setTimeout(() => process.exit(0), 300000).unref();
  ') || die 'Cannot connect to Admin. Check for another listener.'
  [ -n "$confirmed" ] || exit 0
  action=update
fi
lock=.emuhub-maintenance
mkdir "$lock" || die 'Another operation may be running. Check before removing the lock.'
resume=no
cleanup() {
  result=$?
  trap - EXIT HUP INT TERM
  if [ "$resume" = yes ]; then
    echo 'Starting the original services again.' >&2
    docker start "$web" "$admin" >/dev/null || echo 'Check both original services.' >&2
  fi
  rm -f "$lock/hashes" "$lock/mounts" "$lock/images" "$lock/releases" "$lock/next" "$lock/next-images"
  rmdir "$lock" || :
  exit "$result"
}
trap cleanup EXIT
trap 'exit 1' INT HUP TERM

# Match the running stack, including Compose overrides and actual writable mounts.
root=$(pwd -P)
case "$root" in *,*) die 'The Docker backup path must not contain commas.' ;; esac
ref=$(awk '/^[[:space:]]*(export[[:space:]]+)?EMUHUB_IMAGE[[:space:]]*=/ {
  n++; sub(/\r$/, ""); if (sub(/^EMUHUB_IMAGE=/,"")) print
} END { if(n!=1) exit 1 }' .env) || die 'Expected one EMUHUB_IMAGE line in .env.'
case "$ref" in
  "$repo":beta|"$repo":nightly|"$repo":v*|"$repo"@sha256:*) ;;
  *) die 'Expected a released EmuHub tag or digest in .env.' ;;
esac
inspect() { docker inspect --format "$2" "$1"; }
web=$(compose ps -q frontend)
admin=$(compose ps -q management)
[ -n "$web" ] && [ -n "$admin" ] || die 'Start both services before maintenance.'
previous=$(inspect "$web" '{{.Image}}')
validate() {
  compose config --hash='*' > "$lock/hashes"
  for service in frontend management; do
    id=$web
    if [ "$service" = management ]; then id=$admin; fi
    hash=$(awk -v s="$service" '$1==s {print $2}' "$lock/hashes")
    [ -n "$hash" ] &&
      [ "$(inspect "$id" '{{.State.Running}} {{.Image}} {{.Config.Image}}')" = "true $previous $ref" ] &&
      [ "$(inspect "$id" '{{index .Config.Labels "com.docker.compose.config-hash"}}')" = "$hash" ] &&
      [ "$(inspect "$id" '{{index .Config.Labels "com.docker.compose.project.config_files"}}')" = "$root/compose.yml" ] ||
      die "Running $service differs from this starter. Check your folder and Compose settings."
    inspect "$id" '{{range .Mounts}}{{println .Destination .Type .RW .Source}}{{end}}' > "$lock/mounts"
    seen_config=no; seen_data=no
    while IFS= read -r mount; do
      case "$mount" in
        "/config bind true $root/config") seen_config=yes ;;
        "/data bind true $root/data") seen_data=yes ;;
        /roms/*" bind false "*) ;;
        '') ;;
        *) die "Unexpected mount on $service. Follow the manual backup guide." ;;
      esac
    done < "$lock/mounts"
    [ "$seen_config:$seen_data" = yes:yes ] || die 'Could not confirm both backup folders.'
  done
}
validate
docker image inspect "$previous" --format '{{range .RepoDigests}}{{println .}}{{end}}' > "$lock/images"
old=$(awk -v prefix="$repo@sha256:" 'index($0,prefix)==1 {print; n++} END {if(n!=1) exit 1}' "$lock/images") ||
  die 'Cannot identify the previous release image for recovery.'
echo "Installed: $ref"

ready() {
  for service in frontend management; do
    port=80
    if [ "$service" = management ]; then port=3000; fi
    tries=0
    until id=$(compose ps -q "$service") && [ -n "$id" ] &&
      [ "$(inspect "$id" '{{.Image}}')" = "$1" ] &&
      docker exec "$id" node -e '
        setTimeout(()=>process.exit(1), 4000);
        require("http").get("http://127.0.0.1:"+process.argv[1]+"/",
          r=>process.exit(r.statusCode===200?0:1)).on("error",()=>process.exit(1))
      ' "$port" >/dev/null 2>&1; do
      tries=$((tries+1))
      [ "$tries" -lt 30 ] || die "$service did not respond. Keep the backup and see the recovery guide."
      sleep 2
    done
  done
  echo 'Web Player and Admin responded.'
}

if [ "$action" != backup ]; then
  # The image digest changes after an update. Keep the track in Compose
  # instead of guessing it from the current tag or its version number.
  track=$(inspect "$admin" '{{range .Config.Env}}{{println .}}{{end}}' |
    awk -F= '$1=="EMUHUB_UPDATE_CHANNEL" {n++; if (NF!=2 || ($2!="beta" && $2!="nightly")) exit 1; print $2}
      END {if(n>1) exit 1; if(!n) print "beta"}') || die 'Invalid Admin update channel.'
  case "$ref:$track" in
    "$repo":beta:nightly|"$repo":nightly:beta) die 'The image tag and Admin update channel must match.' ;;
  esac
  list=compose-releases.txt
  if [ "$track" = nightly ]; then list=nightly-releases.txt; fi
  channel="https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/$list"
  # The only online input is a list of version/digest pairs, never executable code.
  curl -q -fsS --max-time 15 --max-filesize 65536 "$channel" -o "$lock/releases" ||
    curl -q -fsS --max-time 15 --max-filesize 65536 -H 'Accept: application/vnd.github.raw+json' \
      "https://api.github.com/repos/gr33k/emuhub/contents/scripts/release/$list?ref=main" -o "$lock/releases" ||
    die 'Could not check the release list. Nothing stopped.'
  pair=$(awk -v old="$old" -v ref="$ref" -v repo="$repo" -v track="$track" '
    NF!=2 || $1 !~ /^v[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$/ ||
    $2 !~ /^sha256:[0-9a-f]+$/ || length($2)!=71 || tags[$1]++ || digests[$2]++ {bad=1; exit}
    # A moving tag is trusted only when the running digest is on this track.
    {if (repo "@" $2 == old && (ref==old || ref==repo ":" track || repo ":" $1 == ref)) found=1}
    END {if (bad || !found) exit 1; print $1, $2}
  ' "$lock/releases") || die 'Unknown release or invalid release list. Nothing stopped.'
  if [ -n "$confirmed" ]; then
    current=$(awk -v old="$old" -v repo="$repo" 'repo "@" $2 == old {print $1}' "$lock/releases")
    [ "$admin" = "$listener" ] && [ "$confirmed" = "$current $pair" ] ||
      die 'The running stack or release changed. Refresh Admin and confirm again.'
  fi
  target=$repo@${pair#* }
  echo "Available: ${pair%% *}"
  if [ "$target" = "$old" ]; then
    ready "$previous"
    echo 'Already up to date. Nothing restarted.'
    exit 0
  fi
  if [ "$action" = check ]; then
    echo 'Run sh emuhub.sh update to install.'
    exit 0
  fi
fi

echo 'Finish games, transfers and scans first. Both services will pause for a full backup.'
echo 'Keep the backups folder private. It includes credentials, artwork and saves.'
if [ -z "$confirmed" ]; then
  printf 'Continue? [y/N] '
  read -r answer || answer=
  case "$answer" in y|Y|yes|YES) ;; *) echo 'Cancelled.'; exit 0 ;; esac
fi
[ ! -L backups ] || die 'Use a local backups folder, not a link.'
mkdir -p backups
dest=$(mktemp -d "backups/$(date -u +%Y%m%d-%H%M%S)-XXXXXX")
echo "Backup folder: $dest (only complete with a VERIFIED file)"
cp .env compose.yml "$dest/"
printf '%s\n' "$old" > "$dest/previous-image.txt"
if [ "$action" = update ]; then
  echo 'Downloading the release before stopping anything...'
  docker pull "$target"
  new=$(docker image inspect "$target" --format '{{.Id}}')
  sed "s|^EMUHUB_IMAGE=[^$(printf '\r')]*|EMUHUB_IMAGE=$target|" .env > "$lock/next"
  docker compose --env-file "$lock/next" -f compose.yml config --images > "$lock/next-images"
  [ "$(grep -Fxc "$target" "$lock/next-images")" -eq 2 ] || die 'Both services must use EMUHUB_IMAGE.'
fi

unchanged() {
  cmp -s .env "$dest/.env" && cmp -s compose.yml "$dest/compose.yml" ||
    die 'The install files changed during maintenance. Cancelled.'
}
unchanged
validate
# Use the installed image for GNU tar so root-owned saves can be backed up.
# No Docker socket or writable game directories are passed into this container.
archive() {
  docker run --rm --network none --read-only --volumes-from "$web:ro" \
    --mount "type=bind,source=$root/$dest/backup.tar.partial,target=/backup.tar" \
    --entrypoint tar "$previous" -C / "$@"
}
resume=yes
docker stop -t 60 "$web" "$admin" >/dev/null
echo 'Backing up and verifying config and data...'
: > "$dest/backup.tar.partial"
archive -cf /backup.tar config data
echo 'Checking the saved files against the originals...'
archive -df /backup.tar
unchanged
mv "$dest/backup.tar.partial" "$dest/backup.tar"
echo "$old" > "$dest/VERIFIED"
echo "Verified backup: $dest"

if [ "$action" = backup ]; then
  docker start "$web" "$admin" >/dev/null
  resume=no
  ready "$previous"
else
  # Once new code can write data, never automatically start an older schema.
  mv "$lock/next" .env
  resume=no
  compose up -d --no-deps --no-build --pull never frontend management ||
    die "Start failed. Keep $dest and follow the recovery guide."
  ready "$new"
  echo 'Updated. Try a familiar game and check your saves.'
fi
