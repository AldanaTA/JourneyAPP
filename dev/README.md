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

## Test data

A new dev database only has the head admin and the rules' built-in tables (skills, damage types, ...). To fill it
with made-up content for testing:

```bash
dev/dev.sh up              # the API must have started once (it creates the tables and the admin)
dev/dev.sh seed            # adds the test data, once; run it again and it does nothing
```

To start over: `dev/dev.sh reset`, `dev/dev.sh up`, `dev/dev.sh seed`.

Every test account uses the dev admin password (`journey-dev-password`):

| Sign in as | Who | Has |
|---|---|---|
| `sage` | storyteller | runs The Ashen Road: its own trait, power, item, creature, and rules book, notes in folders, chat with rolls and whispers |
| `quill` | co-storyteller | of The Ashen Road |
| `rowan` | player | Kestrel Vane (pet, mount, notes) and Wren Mistvale (summons); in both campaigns; the only owner of the Sunken Archive book |
| `mira` | player and storyteller | Isolde Fenmarrow in The Ashen Road; runs Whispering Fen (closed to new players) |
| `tobin` | player | Grum Stonefist (badly hurt in the campaign) and a draft character |
| `helper` | admin (not head admin) | feedback reports to read |
| `blocked` | blocked account | sign-in is refused with a reason |

The compendium gets races, jobs, traits, powers, items, and creatures in Core and Calthora (with every item type,
derived and magic weapons, and creatures that use traits and powers), generated filler so lists are long enough to
scroll and page, and rules chapters with content cards and links. Characters are made to meet the creation rules,
so they can be edited and saved in the app.

The data is in `dev/seed/seed.sql`: content is written by name (`{{creature:Dire Wolf}}` becomes a link), through
small helper functions at the top of the file. It runs in one transaction, so if anything in it fails, nothing is
added. When a migration changes a table the seed writes to, update the seed with it.

## Addresses and sign-in

| | |
|---|---|
| App | http://localhost:5173, sign in as `admin` / `journey-dev-password` |
| Emails (password resets) | http://localhost:8025 |
| API | http://localhost:8081/api/v1 |
| Agents | http://localhost:8801 |
| Postgres | `localhost:5433`, database `journey`, user `journey` / `journey-dev` |

Using VS Code Remote SSH, forward port 5173 (and 8025 for emails) to open them on your own computer.

### Testing on phones and other devices

By default the web server only answers on this machine. To open it from other devices on the same network:

```bash
dev/dev.sh web --lan       # now (or dev/dev.sh up --lan)
dev/dev.sh web --local     # back to this machine only
```

`up`, `web`, and `status` print the address to use on the other device, e.g. `http://192.168.40.105:5173`. To keep it
open every time, put `DEV_WEB_LAN=true` in `dev/.env`; `--local` still overrides it for one run. `up` restarts the web
server when it is running the other way.

Only the web server is opened; it passes API calls on, and signing in works over plain http. The API, database, and
emails stay on this machine, and links in emails (password resets) still point at `localhost`. If another device
cannot connect, check that it is on the same network and that a firewall on this machine allows the port
(`sudo ufw allow 5173/tcp` when ufw is on). Anyone on the network can then reach the app and its test accounts, so use
it on a network you trust.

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
