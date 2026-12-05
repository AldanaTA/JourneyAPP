# Deploying Journey

Every commit merged into `main` is deployed to the production server automatically once CI passes. This page
explains how that works and how to set it up (once). After that, deploying is just merging a pull request.

## How a deploy works

```
 merge to main
      │
      ▼
 CI workflow (.github/workflows/ci.yml) ── fails ──▶ nothing is deployed
      │ passes
      ▼
 Deploy workflow (.github/workflows/deploy.yml), on a GitHub machine
      │  ssh, carried by cloudflared through Cloudflare Access (service token)
      ▼
 Cloudflare Tunnel ──▶ cloudflared container ──▶ the server's SSH (port 22, never opened to the internet)
      │  the deploy key may only run deploy/deploy.sh
      ▼
 deploy/deploy.sh on the server
   1. lock (one deploy at a time)
   2. refuse if tracked files were edited by hand on the server
   3. git fetch; refuse any commit that is not on main
   4. back up Postgres to backups/ (keeps the newest 14)
   5. git checkout <the commit CI tested>
   6. docker compose up -d --build --wait   (waits for every health check)
   7. if anything is unhealthy: check out the previous commit and start it again
   8. delete old images
      │
      ▼
 Deploy workflow checks the public site: / returns 200, /api/v1/auth/me returns 401 (the API answered)
```

**Why it is built this way:**

- **No open ports.** The server is only reachable through the Cloudflare Tunnel, which is an outgoing connection
  from the server. SSH goes through the same tunnel, and Cloudflare Access lets a connection through only if it
  carries the service token.
- **The SSH key can do one thing.** Its line in `authorized_keys` forces `deploy/deploy.sh` to run whatever was
  asked for, and the script accepts only `deploy <40-character sha>` or `status`. A stolen key could redeploy
  a commit of `main`, nothing more.
- **Pull requests never reach the server.** The secrets live in a GitHub *environment* that only `main` can use.
  A pull request that edits the workflows still runs without them. That matters because the repository is
  public and anyone can open a pull request.
- **Exactly what was tested is deployed.** The deploy uses the commit CI ran on, even if `main` has moved on since.
- **A bad deploy undoes itself.** If the new version does not become healthy, the previous one is started again.
  Database migrations cannot be undone that way, which is why a backup is taken before every deploy.

## One-time setup

You need: a shell on the server, the Cloudflare Zero Trust dashboard, and admin rights on the GitHub repository.
Values in `<angle brackets>` are yours to fill in.

### 1. The server

**1.1 The checkout.** Deploys run in the folder where the stack already runs (it holds your `.env`). It must
be a git clone of this repository. The repository is public, so an `https` remote needs no credentials:

```bash
cd <the folder with docker-compose.yml and .env>
git remote -v                     # should be https://github.com/AldanaTA/JourneyAPP.git
git status                        # must show no modified tracked files (see 1.2)
```

> **Keep the same folder.** Docker Compose names everything after the folder (the database volume is
> `<folder>_pgdata`). Deploying from a folder with another name would start with an **empty database**.
> Check with `docker volume ls | grep pgdata`. If you ever move the folder, add `COMPOSE_PROJECT_NAME=<old
> folder name>` to `.env`.

**1.2 No edits by hand.** If `git status` lists modified files, commit those changes to the repository (from
your development machine) or undo them with `git checkout -- <file>`. The deploy refuses to run over them,
because checking out a new commit would silently throw them away. Untracked files (`.env`, `data/`, `backups/`)
are never touched.

**1.3 New settings in `.env`.** The first deploy of this version needs these two lines (see `example.env`):

```bash
REDIS_PASSWORD=<openssl rand -hex 32>
ADMIN_PASSWORD=<a password you will remember: at least 12 characters, not containing "admin">
```

`ADMIN_PASSWORD` is only used if there is no head admin yet, or if it still has the old default password. Sign in
with it once, then you can remove it.

**1.4 The deploy key.** Make a new key pair **on your own computer**, not on the server. It is only for
GitHub to use:

```bash
ssh-keygen -t ed25519 -N "" -C "github-deploy" -f journey_deploy
# journey_deploy      private key -> GitHub secret DEPLOY_SSH_KEY (step 3.2), then delete this file
# journey_deploy.pub  public key  -> the server, below
```

On the server, as the user that owns the checkout (and can run `docker`), add **one line** to
`~/.ssh/authorized_keys`. Use the checkout's full path:

```
command="/full/path/to/JourneyAPP/deploy/deploy.sh",restrict ssh-ed25519 AAAA...the rest of journey_deploy.pub... github-deploy
```

- `command="..."`: whatever the client asks to run, SSH runs this script instead. The request is passed to it in
  `SSH_ORIGINAL_COMMAND`, which the script checks word by word.
- `restrict`: no terminal, no port forwarding, no agent or X11 forwarding. The key cannot be used for a shell
  or as a way into the network.

Your normal SSH keys in the same file are not affected.

**1.5 SSH is running.** `sudo systemctl status ssh` (or `sshd`). Nothing needs to be opened in the router or the
firewall: the tunnel connects to it from inside the server.

**1.6 The server's host key.** GitHub has to know it is talking to *your* server. Print the server's key:

```bash
ssh-keyscan -t ed25519 localhost 2>/dev/null
# localhost ssh-ed25519 AAAAC3Nz...
```

Replace `localhost` with the SSH hostname from step 2.1 (e.g. `ssh-deploy.example.com`). That line is the `DEPLOY_KNOWN_HOSTS` secret, e.g.
`ssh-deploy.example.com ssh-ed25519 AAAAC3Nz...`.

### 2. Cloudflare (Zero Trust dashboard)

Cloudflare renames dashboard pages from time to time. The names below match Cloudflare's docs as of
December 2026. If a label differs, look for the same idea nearby.

**2.1 A route for SSH on the tunnel.** Networking > Tunnels > select your tunnel > **Routes** tab >
**Add route** > **Published application**. (This replaced the old "Public hostnames" list. Your site's route to
`http://caddy:80` is listed here too.)

| Field | Value |
| --- | --- |
| Subdomain | e.g. `ssh-deploy` |
| Domain | your domain |
| Path | leave empty |
| Service URL | `ssh://host.docker.internal:22` |

There is no separate service type: the `ssh://` at the start of the URL is what makes it SSH (your site's route
uses `http://` the same way). Save the route (the button is **Save** or **Add route**).

Cloudflare's SSH guide says `localhost:22` here, but
that assumes `cloudflared` is installed directly on the server. Yours runs in a container, where `localhost` is
the container itself. `host.docker.internal` is the server, made available by `extra_hosts` in
`docker-compose.yml`. The first deploy of this version recreates `cloudflared` with that setting.

> Do this route **after** step 2.3 if you can, or at least right before it. Until the Access application in 2.3
> exists, anyone who finds the hostname reaches your server's SSH login (they would still need a key).

**2.2 A service token.** Access controls > Service credentials > **Service Tokens** > **Create Service
Token**. Name it `github-deploy`, choose a **Service Token Duration** (e.g. 1 year, and note when it expires;
deploys stop working when it does), then **Generate token**. Copy the **Client ID** and **Client Secret** right
away. Cloudflare shows the secret only on the page right after **Generate token** (it may be hidden behind a reveal
or copy button, or shown as the `CF-Access-Client-Secret:` header; new secrets start with `cfast_`). The token's
own page (the one with "Last seen") shows only the Client ID.

> **The secret screen may not appear at all.** Creating the token can go straight to the token's page with no
> secret shown. That is not an error, and a token nobody has the secret for is harmless. Get a secret by
> **rotating** the token on its page (the new secret is shown once; the Client ID and the policy in 2.3 stay the
> same), or by deleting it and creating it again (then select the new token in the policy from 2.3).

This is a different credential from the tunnel token in your `.env`. The tunnel token lets your server's
`cloudflared` hold the tunnel open. The service token lets GitHub through the Access check in 2.3.

**2.3 Protect the hostname.** Access controls > **Applications** > **Create new application** >
**Self-hosted and private** > **Add public hostname**:

- Domain: the subdomain and domain from 2.1 (e.g. `ssh-deploy` + `<your domain>`).
- Access policies: **create a new policy**:
  - Policy name: e.g. `GitHub deploy`
  - Action: **Service Auth**. This matters: with any other action, Access asks for a person's login, which a
    GitHub job cannot do.
  - Include: the service token selector (**Service Token**), choosing `github-deploy`.
- Save with **Create**.

Now only a connection carrying that token gets through. Everyone else is stopped at Cloudflare and never reaches
your server.

### 3. GitHub (repository Settings)

**3.1 The environment.** Environments > New environment > `production`.

- Deployment branches and tags: **Selected branches** > add `main`. This is what keeps the secrets away from
  pull requests and other branches.
- Optional: **Required reviewers** (yourself). Then each deploy waits for you to click Approve.

**3.2 Environment secrets** (in the `production` environment, not repository secrets):

| Secret | Value |
| --- | --- |
| `DEPLOY_SSH_KEY` | The whole private key file `journey_deploy` (from step 1.4), including the BEGIN/END lines |
| `DEPLOY_KNOWN_HOSTS` | The line from step 1.6 |
| `CF_ACCESS_CLIENT_ID` | The service token's Client ID (step 2.2) |
| `CF_ACCESS_CLIENT_SECRET` | The service token's Client Secret (step 2.2) |

**3.3 Environment variables** (not secret):

| Variable | Value |
| --- | --- |
| `DEPLOY_HOST` | The SSH hostname from 2.1, e.g. `ssh-deploy.example.com` |
| `DEPLOY_USER` | The server user from step 1.4 |
| `APP_URL` | The site's address, e.g. `https://journey.example.com` (no trailing slash) |

**3.4 Protect `main`.** Rules > Rulesets (or Branches) > add a rule for `main`: require a pull request, and
require the status checks `Frontend (lint, type check, build)`, `API (tests)`, `Agent service (lint, import
check)`, and the three `Docker image (...)` checks. Then nothing reaches `main`, and so nothing is deployed,
without passing CI.

**3.5 Pull requests from forks.** Actions > General > "Approval for running fork pull request workflows":
choose **Require approval for all external contributors**. CI only uses GitHub's machines, so this just stops
strangers from using your Actions minutes.

### 4. Try it

From your own computer, with [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
installed, check that the whole path works before GitHub uses it:

```bash
ssh -i journey_deploy \
  -o ProxyCommand="cloudflared access ssh --hostname %h --service-token-id <id> --service-token-secret <secret>" \
  <user>@<ssh hostname> status
```

It should print the checked-out commit and the containers. Then, in GitHub: Actions > Deploy > Run workflow.

## Day to day

- **Deploy:** merge a pull request into `main`. Follow it under Actions; the run links to the site when it is done.
- **Roll back:** Actions > Deploy > Run workflow, and enter the older commit's sha. Only commits on `main` are
  accepted.
- **See what is running:** `deploy/deploy.sh status` on the server (last deploys are in `.deploy/history`).
- **Restore a backup** (this replaces the whole database, and anything saved since the backup is lost):

  ```bash
  docker compose stop api-layer journey-agents
  gunzip -c backups/journey-<date>-<commit>.sql.gz > /tmp/restore.sql
  docker exec -i postgres sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
  docker exec -i postgres sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /tmp/restore.sql
  rm /tmp/restore.sql
  # then deploy the commit the backup was taken under (its name ends with it), so the code matches the schema
  ```

- **Schema changes are one-way.** A rollback runs the old code against the new schema. Adding tables and
  columns is safe that way. When a migration renames or drops something, ship it in two deploys: first code that
  works with both shapes, then the migration.
