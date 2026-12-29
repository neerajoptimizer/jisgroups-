# GitHub Actions deployment

`.github/workflows/deploy.yml` builds this repository with Node 22 and publishes
tested releases to the existing VPS at `https://jisgroup.in`.

- Pull requests targeting `main`: production build, API compilation, API and
  website server tests, and deployment/rollback tests. No production secrets or deployment.
- Pushes to `main`: the same checks, then upload and deploy the tested artifact.
- Manual **Run workflow**: select `main`. Other branches cannot deploy.
- Blog posts and site settings saved in `/admin` do not go through this workflow: they are saved to
  the content database on the server and are live at once. Only code changes are deployed here.
- The deployment/rollback tests run in their own job, alongside the build.
- Each push to `main` starts building at once, without waiting for an earlier run.
  Only deployments are serialized: a waiting deployment is replaced by a newer one,
  and an active one is never cancelled. A build that finishes after a newer push
  still deploys if it is ahead of the live release, so each push goes live as soon
  as its build is ready. A run the live site has already moved past (or whose
  commit left `main`) skips deployment, so production never moves back.

## One-time GitHub configuration

Add these repository secrets under
[Settings → Secrets and variables → Actions](https://github.com/neerajoptimizer/jisgroups-/settings/secrets/actions),
or use secrets on the `production` environment:

| Secret | Value |
| --- | --- |
| `VPS_HOST` | `173.208.168.29` |
| `VPS_USER` | `administrator`, the existing deployment account |
| `VPS_SSH_KEY` | Complete private key for a dedicated GitHub Actions SSH key, without a passphrase |
| `VPS_KNOWN_HOSTS` | Verified OpenSSH known-hosts entry for the IP above |

Optional repository variables: `VPS_PORT` (defaults to `22`) and
`NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` (used only when the dashboard's Google verification field is
empty). Google Tag Manager now comes from `/admin` → SEO (the content database); the workflow's
legacy `NEXT_PUBLIC_GTM_ID` environment value is no longer read by the site. The build origin is fixed
to `https://jisgroup.in`.

Create a separate SSH key in WSL for this workflow and authorize only its public
key on the VPS. For example, when these filenames do not already exist:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/jisgroup_actions -C jisgroup-actions -N ''
{ printf 'restrict '; cat ~/.ssh/jisgroup_actions.pub; } |
  ssh payplus 'umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys'
```

Copy the contents of `~/.ssh/jisgroup_actions` into `VPS_SSH_KEY` using GitHub's
secret editor. Do not commit it. Obtain the known-hosts value through the existing
trusted `payplus` connection:

```bash
ssh payplus "printf '173.208.168.29 '; cut -d ' ' -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub"
```

Paste that complete line into `VPS_KNOWN_HOSTS`. For a nonstandard SSH port, the
first field must instead be `[173.208.168.29]:PORT`. The workflow enforces host-key
verification; it does not trust a fresh unauthenticated `ssh-keyscan` result.

The account must be able to run the deployment script with passwordless sudo;
the existing `administrator` account already has this capability. Treat write
access to `main` and the deployment key as production access. Protect `main`
with the repository's usual review rules. A `production` environment may restrict
deployment branches to `main`; required reviewers are optional if fully automatic
deployment is desired.

Merge the workflow and its supporting files into `main` after adding the secrets.
This checkout's GitHub CLI is not authenticated, so repository secrets and an
Actions run have not been configured or verified from this machine.

## Release behavior

The build artifact contains only `web/` (the Next.js standalone server, assembled
by `npm run build`), `build/node/` (the API), `nginx-routes.conf` and `RELEASE_SHA`.
`web/public/deployment.json` identifies the deployed Git commit. A SHA-256 checksum is
verified before upload and again on the VPS. Actions are pinned to commit hashes.

`hosting/node/deploy.sh` validates the archive and installs it as a new release:

```text
/var/www/jis-group/releases/<commit>-<run-id>-<attempt>/
/var/www/jis-group/current -> releases/<commit>-<run-id>-<attempt>
```

It locks deployment and checks that Node.js loads `node:sqlite` (22.12 or newer)
and that Nginx includes the routes file it installs. It then copies the leads to
`/var/backups/jis-group` ([how to restore them](README.md#copies-of-the-leads)) and stops
if that fails.
It installs the release's systemd units when they are new or changed (then
`daemon-reload` and `enable`), atomically switches `current`, restarts
`jis-group-web` and `jis-group-api`, waits until both answer locally,
installs the release's Nginx routes when they changed (`nginx -t`, then a reload),
and checks the site through local Nginx with HTTPS verification. If activation or
these checks fail, it restores the previous release, units and routes and
restarts the services. Besides the previous release, the five newest earlier ones are kept. The
final workflow step independently checks the public deployment marker, `/healthz`
and captcha; external connectivity failures there report a failed run without
undoing a healthy local deployment.

The script leaves `/etc/jis-group.env`, the Nginx server blocks, the content
database and TLS certificates untouched; the routes file
`/etc/nginx/snippets/jis-group-routes.conf` and the units
`/etc/systemd/system/jis-group-{web,api}.service` come with each release, so change
them in the repository. Keep mail, captcha and admin secrets in the existing server
environment file; they do not belong in a build artifact or GitHub build variables.
Changing a server block remains a separate server operation.

Configure the dashboard separately with `ADMIN_USERS`, `ADMIN_SESSION_SECRET` and optional `ADMIN_ALLOWED_IPS`.
See [admin setup and legacy account migration](README.md#admin-dashboard). The account generator is
`npm run admin:user -- <username> --role admin|editor [--2fa]`; this is a local operator command,
not a CI step. Runtime accounts can be editors (posts only) or admins (posts, settings and activity).

Dashboard saves go to the content database on the VPS and are live at once; they
create no commits and need no GitHub token. Back the database up on the server
([content database](README.md#content-database)).

The VPS needs Node.js 22.12+ at `/usr/bin/node`, Python 3, Bash, curl, tar,
coreutils, findutils, diffutils, flock, systemd, Nginx, the existing site
directories and a healthy current release. See
[moving the VPS from the static site](README.md#moving-the-vps-from-the-static-site-one-time)
for the first deployment with the website server.

## Local validation

Run on Linux/WSL with Node 22+ and Python 3:

```bash
npm ci
NEXT_PUBLIC_SITE_URL=https://jisgroup.in npm run build
npm run build:api
npm run test:api
npm run test:web
bash -n hosting/node/deploy.sh
npm run test:deploy
```

The API smoke tests do not send messages. Deployment tests use temporary
directories and fake service/network commands; they do not switch the live site.
