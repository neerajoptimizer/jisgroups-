# GitHub Actions deployment

`.github/workflows/deploy.yml` builds this repository with Node 22 and publishes
tested releases to the existing VPS at `https://jisgroup.in`.

- Pull requests targeting `main`: production build, API compilation, API smoke
  tests, and deployment/rollback tests. No production secrets or deployment.
- Pushes to `main`: the same checks, then upload and deploy the tested artifact.
- Manual **Run workflow**: select `main`. Other branches cannot deploy.
- Blog posts and site settings saved in `/admin` arrive as commits on `main` and deploy the same way.
- The deployment/rollback tests run in their own job, alongside the build.
- Each push to `main` starts building at once, without waiting for an earlier run.
  Only deployments are serialized: a waiting deployment is replaced by a newer one,
  and an active one is never cancelled. A build that finishes after a newer save
  still deploys if it is ahead of the live release, so each save goes live as soon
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
empty). Google Tag Manager now comes from `/admin` → SEO (`content/settings.json`); the workflow's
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

The build artifact contains only `out/`, `build/node/`, and `RELEASE_SHA`.
`out/deployment.json` identifies the deployed Git commit. A SHA-256 checksum is
verified before upload and again on the VPS. Actions are pinned to commit hashes.

`hosting/node/deploy.sh` validates the archive and installs it as a new release:

```text
/var/www/jis-group/releases/<commit>-<run-id>-<attempt>/
/var/www/jis-group/current -> releases/<commit>-<run-id>-<attempt>
```

It locks deployment, atomically switches `current`, restarts `jis-group-api`, and
checks the API plus the site through local Nginx with HTTPS verification. If
activation or these checks fail, it restores the previous release and restarts
the API. Earlier releases are retained. The final workflow step independently
checks the public deployment marker and captcha; external connectivity failures
there report a failed run without undoing a healthy local deployment.

The script leaves `/etc/jis-group.env`, Nginx configuration, systemd configuration,
and TLS certificates untouched. Keep mail, captcha and admin secrets in the existing
server environment file; they do not belong in a build artifact or GitHub build
variables. Changing Nginx or the service unit remains a separate server operation.

Configure the dashboard separately with `ADMIN_USERS`, `ADMIN_SESSION_SECRET`,
`ADMIN_GITHUB_TOKEN`, `ADMIN_GITHUB_REPO`, optional `ADMIN_GITHUB_BRANCH` and `ADMIN_ALLOWED_IPS`.
See [admin setup and legacy account migration](README.md#admin-dashboard). The account generator is
`npm run admin:user -- <username> --role admin|editor [--2fa]`; this is a local operator command,
not a CI step. Runtime accounts can be editors (posts only) or admins (posts, settings and activity).

Dashboard saves use the runtime GitHub token to commit `content/blog/*.md` or `content/settings.json`
and associated images. The public site remains static: visitors see changes after this workflow's
build and deployment succeeds, and the dashboard checks `/deployment.json` to report when they are live.
Keep `ADMIN_GITHUB_BRANCH=main` for this workflow; another branch will not deploy automatically.

The VPS needs Node 22+, Python 3, Bash, curl, tar, coreutils, flock, systemd, the
existing site directories, and a healthy current release. These are already
present on `payplus`.

## Local validation

Run on Linux/WSL with Node 22+ and Python 3:

```bash
npm ci
NEXT_PUBLIC_SITE_URL=https://jisgroup.in npm run build
npm run build:api
npm run test:api
bash -n hosting/node/deploy.sh
npm run test:deploy
```

The API smoke tests do not send messages. Deployment tests use temporary
directories and fake service/network commands; they do not switch the live site.
