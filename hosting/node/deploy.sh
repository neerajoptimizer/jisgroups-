#!/usr/bin/env bash
# Install a tested artifact; the existing Nginx, systemd unit and secrets stay on the VPS.
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022

readonly SITE_ROOT=/var/www/jis-group
readonly ENV_FILE=/etc/jis-group.env
readonly SYSTEMCTL=/usr/bin/systemctl
readonly CURL=/usr/bin/curl
readonly NODE=/usr/bin/node
readonly CHOWN=/usr/bin/chown
readonly SLEEP=/usr/bin/sleep
readonly REQUIRE_ROOT=1

fail() { printf 'Deployment failed: %s\n' "$*" >&2; exit 1; }

[[ $# == 3 ]] || fail 'Usage: deploy.sh <commit-sha>-<run-id>-<attempt> </absolute/artifact.tar.gz> <sha256>'
release_id=$1
archive=$2
checksum=$3
[[ $release_id =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]] || fail 'Invalid release identifier.'
[[ $checksum =~ ^[a-f0-9]{64}$ ]] || fail 'Invalid artifact checksum.'
[[ $archive == /* && -f $archive && ! -L $archive ]] || fail 'Artifact must be an absolute regular file.'
(( REQUIRE_ROOT == 0 || EUID == 0 )) || fail 'Run this script with sudo.'
[[ -d $SITE_ROOT && ! -L $SITE_ROOT && -d $SITE_ROOT/releases && ! -L $SITE_ROOT/releases ]] || fail 'VPS release directories are not initialized.'
[[ -f $ENV_FILE ]] || fail 'The VPS runtime environment file is missing.'
[[ -L $SITE_ROOT/current ]] || fail 'An existing current release is required for rollback.'

# Serializes deployments even when more than one workflow or operator connects.
exec 9>"$SITE_ROOT/.deploy.lock"
flock -w 300 9 || fail 'Another deployment still holds the release lock.'
previous=$(readlink -f -- "$SITE_ROOT/current")
[[ $previous == "$SITE_ROOT/releases/"* && -d $previous ]] || fail 'Current release points outside the release directory.'
release="$SITE_ROOT/releases/$release_id"
[[ ! -e $release && ! -L $release ]] || fail 'This release already exists; rerun with a new attempt number.'
commit_sha=${release_id:0:40}
staging=''
next_link="$SITE_ROOT/.current-$release_id"
rollback_link="$SITE_ROOT/.rollback-$release_id"
switched=0
committed=0

api_ready() {
    "$SYSTEMCTL" is-active --quiet jis-group-api &&
        "$CURL" --noproxy '*' --fail --silent --show-error --connect-timeout 2 --max-time 5 \
            http://127.0.0.1:3410/healthz |
        python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("ok") is True else 1)'
}

# A reachable admin handler may be signed out, not configured yet, or IP-restricted.
# Require its known JSON response so an HTML 404 from a stale Nginx route cannot pass.
admin_ready() {
    "$CURL" --noproxy '*' --silent --show-error --connect-timeout 2 --max-time 5 \
        --resolve jisgroup.in:443:127.0.0.1 --write-out '\n%{http_code}' https://jisgroup.in/api/admin/me |
        python3 -c '
import json, sys
body, _, status = sys.stdin.read().rpartition("\n")
expected = {
    "401": "Your session has ended. Please sign in again.",
    "503": "The admin dashboard is not set up on this server (ADMIN_USERS, ADMIN_SESSION_SECRET).",
    "403": "The admin dashboard cannot be used from this network.",
}
try:
    data = json.loads(body)
except ValueError:
    sys.exit(1)
sys.exit(0 if status in expected and isinstance(data, dict) and data.get("error") == expected[status] else 1)
'
}

finish() {
    result=$?
    trap - EXIT
    trap '' INT TERM HUP
    set +e
    if (( switched == 1 && committed == 0 )); then
        printf 'Restoring previous release: %s\n' "$previous" >&2
        restored=0
        if ln -s -- "$previous" "$rollback_link" &&
            mv -Tf -- "$rollback_link" "$SITE_ROOT/current" &&
            "$SYSTEMCTL" restart jis-group-api; then
            for attempt in $(seq 1 20); do
                if api_ready >/dev/null 2>&1; then restored=1; break; fi
                "$SLEEP" 1
            done
        fi
        if (( restored == 0 )); then
            printf 'CRITICAL: Rollback could not restore a healthy API. Check the current symlink and jis-group-api.\n' >&2
        fi
        result=1
    fi
    [[ ! -L $next_link ]] || unlink -- "$next_link"
    [[ ! -L $rollback_link ]] || unlink -- "$rollback_link"
    if [[ -n $staging && $staging == "$SITE_ROOT/.staging-$release_id."* && -d $staging && ! -L $staging ]]; then
        rm -rf -- "$staging"
    fi
    exit "$result"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Work from a root-owned copy so the uploaded file cannot change after checksum verification.
staging=$(mktemp -d "$SITE_ROOT/.staging-$release_id.XXXXXX")
chmod 700 "$staging"
install -m 600 -- "$archive" "$staging/artifact.tar.gz"
printf '%s  %s\n' "$checksum" "$staging/artifact.tar.gz" | sha256sum --check --status || fail 'Artifact checksum mismatch.'

# Extract regular files ourselves. Reject links, special files, traversal, duplicate paths,
# unexpected roots, excessive size, and artifacts built from a different commit.
python3 - "$staging/artifact.tar.gz" "$staging/site" "$commit_sha" <<'PY'
import json
import pathlib
import shutil
import sys
import tarfile

archive, destination, expected_sha = sys.argv[1:]
destination = pathlib.Path(destination)
destination.mkdir(mode=0o755)
with tarfile.open(archive, "r:gz") as source:
    members = source.getmembers()
    if len(members) > 50000 or sum(member.size for member in members) > 1024**3:
        raise ValueError("Artifact exceeds release size limits")
    paths = set()
    checked = []
    for member in members:
        name = member.name.rstrip("/")
        if name.startswith("./"):
            name = name[2:]
        pieces = name.split("/")
        allowed = name in {"out", "build", "build/node", "RELEASE_SHA"} or name.startswith(("out/", "build/node/"))
        if not allowed or any(part in {"", ".", ".."} or part.startswith(".") for part in pieces):
            raise ValueError(f"Unsafe artifact path: {member.name!r}")
        if name in paths or not (member.isfile() or member.isdir()) or member.size < 0:
            raise ValueError(f"Invalid or duplicate artifact entry: {member.name!r}")
        if name in {"out", "build", "build/node"} and not member.isdir():
            raise ValueError(f"Expected directory: {name}")
        paths.add(name)
        checked.append((member, destination.joinpath(*pieces)))
    for member, target in checked:
        if member.isdir():
            target.mkdir(mode=0o755, parents=True, exist_ok=True)
        else:
            target.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            with source.extractfile(member) as incoming, target.open("xb") as outgoing:
                shutil.copyfileobj(incoming, outgoing)
            target.chmod(0o644)

for required in ["out/index.html", "out/deployment.json", "build/node/hosting/node/server.js", "RELEASE_SHA"]:
    if not (destination / required).is_file():
        raise ValueError(f"Missing required release file: {required}")
if (destination / "RELEASE_SHA").read_text().strip() != expected_sha:
    raise ValueError("RELEASE_SHA does not match the requested commit")
if json.loads((destination / "out/deployment.json").read_text()).get("sha") != expected_sha:
    raise ValueError("Public deployment marker does not match the requested commit")
PY

"$NODE" --check "$staging/site/build/node/hosting/node/server.js"
"$CHOWN" -R root:root "$staging/site"
mv -- "$staging/site" "$release"
ln -s -- "$release" "$next_link"
# Set before rename so a signal at the switch boundary also restores the prior release.
switched=1
mv -Tf -- "$next_link" "$SITE_ROOT/current"
"$SYSTEMCTL" restart jis-group-api

ready=0
for attempt in $(seq 1 20); do
    if api_ready >/dev/null 2>&1 &&
        "$CURL" --noproxy '*' --fail --silent --show-error --connect-timeout 2 --max-time 5 \
            --resolve jisgroup.in:443:127.0.0.1 -H 'Cache-Control: no-cache' https://jisgroup.in/deployment.json |
            python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("sha") == sys.argv[1] else 1)' "$commit_sha" &&
        "$CURL" --noproxy '*' --fail --silent --show-error --connect-timeout 2 --max-time 5 \
            --resolve jisgroup.in:443:127.0.0.1 --output /dev/null https://jisgroup.in/ &&
        "$CURL" --noproxy '*' --fail --silent --show-error --connect-timeout 2 --max-time 5 \
            --resolve jisgroup.in:443:127.0.0.1 https://jisgroup.in/api/captcha |
            python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("provider") in {"math", "recaptcha"} else 1)' &&
        admin_ready; then
        ready=1
        break
    fi
    "$SLEEP" 1
done
(( ready == 1 )) || fail 'Release readiness failed; rolling back.'
committed=1
printf 'Deployed %s to https://jisgroup.in (previous release retained: %s)\n' "$release_id" "$previous"
