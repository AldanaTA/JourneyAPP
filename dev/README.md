# Dev environment

`dev/dev.sh` runs the whole app on this machine for development, kept as light as possible:

| Part | Runs as | Memory cap |
|---|---|---|
| Postgres | `postgres:16-alpine` container, small buffers | 256 MB |
| Redis | `redis:7-alpine` container, nothing saved to disk | 64 MB |
| Mailpit | catches every email the API sends | 48 MB |
| API | the jar from `journey-app/target`, in a JRE-only container | 640 MB (heap 320 MB) |
| Agents (optional) | `agent-services/app`, reloaded on every change | 320 MB |
| Web | the Vite dev server, on this machine (changes show at once) | 512 MB |

It is separate from the root `docker-compose.yml`: its own containers (`journey-dev-*`), its own database, and its
own ports, so it can run next to the full stack. Every container is reachable only from this machine (127.0.0.1).

## Use

```bash
dev/dev.sh up              # start everything; then open http://localhost:5173
dev/dev.sh up --agents     # also the agent service (rules importing and AI tools)
dev/dev.sh down            # stop everything; the dev database is kept
```

After changing the code:

- **Frontend:** nothing to do, the page updates on its own.
- **API (`journey-app`):** `dev/dev.sh api` stops the API, rebuilds the jar, and starts it again. `up` also
  rebuilds the jar when a file in `journey-app/src` or `pom.xml` is newer than it.
- **Agents:** nothing to do, they reload on their own. After changing `requirements.txt`, run
  `docker compose -f dev/docker-compose.yml --env-file dev/dev.env build agents` and `dev/dev.sh up --agents`.

Other commands:

```bash
dev/dev.sh status          # what is running, and how much memory each part uses
dev/dev.sh logs api        # follow one part's log: api, db, redis, mailpit, agents or web
dev/dev.sh web             # restart the web server
dev/dev.sh reset           # stop everything and delete the dev database (asks first)
```

## Addresses and sign-in

| | |
|---|---|
| App | http://localhost:5173, sign in as `admin` / `journey-dev-password` |
| Emails (password resets) | http://localhost:8025 |
| API | http://localhost:8081/api/v1 |
| Agents | http://localhost:8801 |
| Postgres | `localhost:5433`, database `journey`, user `journey` / `journey-dev` |

Using VS Code Remote SSH, forward port 5173 (and 8025 for emails) to open them on your own computer. To open the
app from another machine on the network instead, start it with `dev/dev.sh up --lan` (only the web server is
exposed; it passes API calls on).

## Settings

`dev/dev.env` holds the dev settings: ports, dev-only passwords, and the memory for the web server. To change one
without editing it, or to give the agents an OpenAI key, put the line in `dev/.env` (not committed), for example:

```
OPENAI_API_KEY=sk-...
DEV_WEB_PORT=5174
```

## Notes

- The first `up` builds the API jar in a Maven container (capped at 1.1 GB) before anything else starts, and keeps
  Maven's downloads in the `journey-dev_m2` volume, so later builds are faster.
- Redis keeps nothing on disk: chat history and caches start empty after a restart.
- Rate limits are off in dev (`RATE_LIMIT_ENABLED` in `dev/dev.env`).
- Images (rules) are stored in `data/assets`, the same folder the full stack uses.
