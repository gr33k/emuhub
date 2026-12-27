#!/bin/sh
# Isolated contract tests; no Docker daemon or network access.
set -eu
umask 077
base=$(CDPATH='' cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'if [ -f log ]; then tail -6 log; fi; rm -rf "$work"' EXIT
cd -P "$work"
mkdir config data bin
export PATH="$work/bin:$PATH"
unset EMUHUB_IMAGE COMPOSE_PROJECT_NAME COMPOSE_FILE DOCKER_HOST COMPOSE_ENV_FILES
export prev=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export next=sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export repo=gr33k420/emuhub
printf 'v1.0.0 %s\nv1.0.1 %s\n' "$prev" "$next" > releases
printf 'EMUHUB_IMAGE=%s:v1.0.0\r\nKEEP=1\r\n' "$repo" > original
touch compose.yml

cat >bin/curl <<'CURL'
#!/bin/sh
for arg do out=$arg; done
echo "$*" >>feeds
cp releases "$out"
CURL
cat >bin/docker <<'DOCKER'
#!/bin/sh
set -eu
echo "$*" >>calls
case "$1" in
  context) echo unix:///local ;;
  compose)
    shift 5
    case "$1 $2" in
      'ps -q') echo "$3" ;;
      'config --hash=*') printf 'frontend hash\nmanagement hash\n' ;;
      'config --images') printf '%s\n' "$repo@$next" "$repo@$next" ;;
      'up -d') [ "${fault-}" != start ] && touch switched ;;
      *) exit 10 ;;
    esac ;;
  inspect)
    case "$3" in
      *Config.Env*) if [ -n "${track-}" ]; then echo "EMUHUB_UPDATE_CHANNEL=$track"; fi ;;
      *State.Running*) echo "true old $repo:${installed_tag-v1.0.0}" ;;
      *config-hash*) echo hash ;;
      *config_files*) echo "$PWD/compose.yml" ;;
      *Mounts*) printf '/config bind true %s/config\n/data bind true %s/data\n' "$PWD" "$PWD"
        if [ "${fault-}" = mounts ]; then echo '/unknown bind true /unknown'; fi ;;
      *Image*) if [ -f switched ]; then echo new; else echo old; fi ;;
      *) exit 11 ;;
    esac ;;
  image) if [ "$3" = old ]; then echo "$repo@$prev"; else echo new; fi ;;
  run)
    case "$*" in
      *' -cf '*) printf sample > "$(find backups -name backup.tar.partial | tail -1)" ;;
      *' -df '*) [ "${fault-}" != backup ] ;;
      *) exit 12 ;;
    esac ;;
  pull) [ "$2" = "$repo@$next" ] && [ "${fault-}" != pull ] ;;
  exec) if [ -n "${offer-}" ]; then echo "$offer"; fi ;;
  start|stop) : ;;
  *) exit 13 ;;
esac
DOCKER
chmod +x bin/*
run_case() {
  cp original .env
  : >calls
  rm -f switched
  export fault=$1
  printf '%s\n' "${2-y}" | sh "$base/emuhub.sh" update >log 2>&1
}
must_fail() {
  if run_case "$1"; then echo "Expected refusal: $1"; exit 1; fi
}
unchanged() {
  cmp .env original
  if grep -qE '^(stop |compose .* up )' calls; then exit 1; fi
}
run_case cancel n
unchanged
if offer="v1.0.0 v1.0.1 $prev" sh "$base/emuhub.sh" wait-for-admin >log 2>&1; then exit 1; fi
unchanged
if grep -q '^pull ' calls; then exit 1; fi
if fault=backup offer="v1.0.0 v1.0.1 $next" sh "$base/emuhub.sh" wait-for-admin >log 2>&1; then exit 1; fi
grep -q '^start frontend management' calls
test ! -f switched
cmp original .env
must_fail mounts
unchanged
must_fail pull
unchanged
cp releases good
printf 'v1.0.2 invalid\n' >>releases
must_fail badlist
unchanged
head -1 good >releases
run_case current
unchanged
cp good releases
must_fail backup
grep -q '^start frontend management' calls
cmp original .env
test -z "$(find backups -name VERIFIED)"
must_fail start
if grep -q '^start ' calls; then exit 1; fi
run_case success
printf 'EMUHUB_IMAGE=%s@%s\r\nKEEP=1\r\n' "$repo" "$next" >expected
cmp expected .env
test -f switched
grep -q 'up -d --no-deps --no-build --pull never frontend management' calls
test "$(find backups -name VERIFIED | wc -l)" -eq 2
export installed_tag=beta
printf 'EMUHUB_IMAGE=%s:beta\r\nKEEP=1\r\n' "$repo" >original
head -1 good >releases
run_case beta_current
unchanged
tail -1 good >releases
must_fail beta_unknown_digest
unchanged
cp good releases
run_case beta_update
cmp expected .env
test -f switched
grep -Fxq "pull $repo@$next" calls
export installed_tag=nightly
printf 'EMUHUB_IMAGE=%s:nightly\r\nKEEP=1\r\n' "$repo" >original
must_fail channel_mismatch
unchanged
export track=nightly
run_case nightly_update
cmp expected .env
tail -1 feeds |grep -q 'nightly-releases.txt'
export track=other
must_fail invalid_track
unchanged
unset track
export installed_tag=latest
printf 'EMUHUB_IMAGE=%s:latest\n' "$repo" >original
must_fail unapproved_tag
unchanged
rm -f log
echo 'PASS: cancel, mounts, pull, malformed list, current, verify failure, start failure, update, beta current/unknown/update, unapproved tag'
