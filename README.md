# Journey

**Journey is a tabletop roleplaying game that I designed, and this is the app to play it.** Players read the rules, build characters, and join campaigns. Storytellers prepare and run their sessions in the same place, with live chat and dice rolls.

It runs on any phone, tablet, or computer, and it is self-hosted: one `docker compose up` on a small home server, published to the internet through a Cloudflare Tunnel.

---

## Why I made this

It first started with wanting to make the creation of my game easier, then the idea grew to running my games with my friends, before turning into an application that can help anyone run my game very easily. This of course came with the extra benefit of learning new technologies in the process.

In the process of building this app, I have learned about things like user experience, accessibility, working with agents, how to use an LLM properly, web hosting, modular design and reducing scope creep. In my school projects, things such as user experience and rate limiting weren't even considerations. In this project I had to make sure to get those things right. This is also not my first attempt at making an app like this. The first one succumbed to scope creep, and I lost my motivation for it. For this one I had a very clear vision of what I wanted, what features I needed and wanted, and what I expected from a TTRPG app.

---

## What it does

| Area | What you can do |
| --- | --- |
| **Library** | Read the Core rules and the Calthora setting, search them, and open any trait, power, item, or creature straight from the text. |
| **Compendium** | Browse and filter traits, powers, items, races, jobs, and creatures (by level, cost, category, type, and more). |
| **Characters** | Create characters in a guided or free mode. EXP, job points, skill swaps, and every creation rule are checked for you. Changes are kept locally and saved on Save or autosave. |
| **Campaigns** | Storytellers get prep tools: notes, house rules, their own content, character sheets. Players join with a link and bring a deep copy of their character, after a check of what the campaign allows. |
| **Play** | Live campaign chat with whispers, server-side dice with degrees of success, and a combat log. Tap a skill to roll it; cast powers and use traits, with the costs taken from HP, WP, EP, and MP. |
| **Admin** | Manage users (block with a reason, send reset emails, grant admin rights), edit official content and rules, import rule documents, and read bug reports. |
| **Accessibility** | Light, dark, mint, and high-contrast themes, adjustable text size, reduced motion, screen reader support, and read aloud for rules and content. |

---

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>phone · tablet · desktop] -->|HTTPS| CF[Cloudflare<br/>Tunnel]
    CF --> CD[cloudflared]
    CD --> CA[Caddy<br/>reverse proxy]
    CA -->|/*| FE[Frontend<br/>React SPA on nginx]
    CA -->|/api/*| API[Journey API<br/>Spring Boot]
    CA -->|/agents/*| AG[Agent service<br/>FastAPI]
    API --> PG[(PostgreSQL)]
    API --> RD[(Redis)]
    AG --> PG
    AG -->|document extraction| OAI[OpenAI API]
    API -->|SMTP| RS[Resend]
```

Everything runs in Docker on one host. The root `docker-compose.yml` `include`s each service's own compose file, so the whole stack starts with one command, and each part can still be started on its own.

| Service | Folder | Role |
| --- | --- | --- |
| **Frontend** | `frontend/journey-frontend` | React single-page app, built with Vite and served as static files by nginx. |
| **Journey API** | `journey-app` | Spring Boot REST API: accounts, characters, campaigns, compendium, rules, chat (Server-Sent Events), admin. |
| **Agent service** | `agent-services` | FastAPI service that turns rule documents (`.docx`, `.pdf`, `.txt`, `.zip`) into database content. Admin only. |
| **Database** | `backend` | PostgreSQL 16. The schema is Flyway migrations in the API (`journey-app/src/main/resources/db/migration`, `V1__…` to `V17__…`). |
| **Cache & messaging** | `journey-app` | Redis for caching, rate limits, and fanning out chat messages. |
| **Edge** | repository root | Caddy (routing, real client IPs) and cloudflared (the tunnel). |

### Why this architecture

**One origin behind Caddy.** The app, the API, and the agent service share one domain (`/`, `/api`, `/agents`). This means:
- no CORS setup;
- the refresh token can live in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/v1/auth`, which page scripts cannot read;
- Caddy passes the visitor's real IP (from Cloudflare) on to the API, so rate limits apply per visitor instead of to everyone behind the proxy.

**Cloudflare Tunnel instead of open ports.** The server only makes an outbound connection, so nothing is exposed on the home network and Cloudflare handles HTTPS. The tunnel cuts off any request that takes longer than 100 seconds, which is why the long AI imports run as background jobs that the page checks on.

**A typed Java API for the rules engine.** Character creation has many interlocking rules: EXP budgets, job points, level caps, content sources, campaign permissions. Spring Boot provides:
- validation and transactions;
- security: JWT access tokens that are also checked against the database, so sign-out and blocking take effect at once;
- refresh-token rotation with reuse detection.

JPA handles simple entities. `JdbcTemplate` is used where plain SQL is clearer, such as rules, search, and character copies.

**PostgreSQL does real work, not just storage.** Rules data is very relational, so the database enforces:
- constraints, enums, and check rules;
- deferrable foreign keys for safe campaign deletion;
- SQL functions, such as `copy_character`, which deep-copies a character into a campaign.

The schema is a set of plain, numbered, re-runnable SQL files, so every change is readable and reviewable.

**Redis for things that must be shared between API instances:**
- the compendium and rules cache;
- per-IP and per-account rate limits;
- pub/sub, so a chat message sent to one API instance reaches players connected to another.

**A separate Python service for document imports.** Parsing Word and PDF files and calling a language model is easier in Python. Keeping it separate isolates a slow, memory-hungry, admin-only workload from the API players use. It shares the API's JWT secret and database, so admins sign in once and it checks the same tokens.

**A frontend that saves on purpose.**
- The character editor keeps a local draft (zustand) and only calls the API on Save or a periodic autosave, instead of on every click.
- Pages are lazy-loaded, so phones download only what they open.
- Themes are CSS variables over Tailwind's palette, so every screen follows the theme without per-component theme code.

**Built for a small server.** The host has about 2 GB of free memory:
- every container has memory limits;
- the database pool is small;
- logs rotate;
- heavy builds run one at a time.

**Observable.** Every request gets an ID that appears in its log lines (with the user's ID, never their email). Errors return a reference users can include in a bug report, and every service logs its changes and failures under its own name.

---

## Tech stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, zustand, React Router, react-markdown, TanStack Virtual, Web Speech API (read aloud) |
| **API** | Java 21, Spring Boot 4 (Web MVC, Security with OAuth2 resource server/JWT, Data JPA, Validation, Mail, Cache, Actuator), Hibernate, springdoc OpenAPI, Maven |
| **Agent service** | Python 3.12, FastAPI, Uvicorn, Pydantic, psycopg 3, python-docx, pypdf, PyJWT, httpx, OpenAI SDK |
| **Data** | PostgreSQL 16, Redis 7 |
| **Infrastructure** | Docker & Docker Compose, Caddy, Cloudflare Tunnel, nginx, Resend (SMTP email) |

---

## How I used Claude

I built Journey with **Claude Code** (Anthropic's coding agent, in VS Code) as a pair programmer for large parts of the project:
- the character editor and viewer;
- campaigns (schema, API, storyteller and player views, live chat);
- the admin tools;
- the move to production.

**How we worked:**

- **The design is mine.** The rough UI layout and the architecture were mainly my own design. For example: the tabs and screens of the character editor, the storyteller's prep and play modes, the split into an API, an import service, and a proxy behind a tunnel. I used Claude to ask questions about what would work for my objective, such as how to run it on a small server, keep chat in sync, or host it securely, and then decided. I also brought new tools into the stack when the project needed them. One example is zustand, for the app's state: the character editor's local drafts, the reference data, and the campaign chat.
- **I learned it by hand first.** The very first feature, powers, I built completely manually: the database table, the import, the API, and the screens. Only once I understood how every layer fit together did I start using an LLM, to speed up the work that was repetitive from there on (traits, items, races, jobs, and creatures follow the same pattern).
- **I set the direction; Claude did the legwork.** I described features the way a player would ("tapping a skill should roll it in the campaign chat", "a player should get a warning before an import removes content"). Claude read the existing code first and implemented the change across the schema, API, and frontend.
- **Product decisions stayed with me.** When a choice was mine to make, Claude asked instead of guessing. Examples: whether campaign characters are deep or shallow copies, a separate join code for co-storytellers, confirming email changes by link, where bug reports go, which themes to offer. I answered, and it built that.
- **It tested its own work.** For backend changes, Claude started throwaway stacks (Postgres, Redis, Mailpit, the API) with strict memory limits for my small VM. It ran scripted end-to-end checks, such as a blocked user's token stopping at once, or a reset email arriving with the right sender, then shut the stack down. For UI work it ran type checks and lint, and took headless browser screenshots of each theme.
- **It found real problems along the way.** Among them:
  - a Caddy image tag that doesn't exist;
  - a tunnel token that never reached the container;
  - settings in the root `.env` that never reached the API;
  - every visitor sharing one rate limit behind the proxy;
  - imports that would hit Cloudflare's 100-second limit;
  - deleting in-use content returning a bare 500.
- **It explained, I decided what shipped.** Claude summarized each change, including what it had not tested. It wrote the commit messages and listed the migrations to run. I ran migrations on the live database, reviewed the changes, and made the commits myself. Nothing was committed blindly: before every commit I tested the changes by hand in the running app on three devices (a PC, an iPad, and an iPhone) to see that they did what I wanted.

Claude helped write the code. It is not part of the running app: the only AI at runtime is the rule-document importer, which uses the OpenAI API and is available to admins only.

---

## Project structure

```
JourneyAPP/
├── docker-compose.yml        # the whole stack (includes each service's compose file)
├── Caddyfile                 # routing: /, /api, /agents
├── example.env               # every setting, documented
├── backend/                  # PostgreSQL
├── journey-app/              # Spring Boot API (+ db/migration: the schema, run by Flyway)
├── agent-services/           # FastAPI document importers
├── frontend/journey-frontend # React app (+ Dockerfile, nginx.conf)
└── dev/                      # helper scripts and local tools
```

---

## Running it

```bash
cp example.env .env            # fill in the database, JWT secret, admin password, mail, and tunnel settings
docker compose up -d --build   # starts everything
```

The API creates and updates the database itself: when it starts, Flyway runs every migration in `journey-app/src/main/resources/db/migration` that this database has not run yet, once, in order. To change the schema, add a new `V<next>__what_changed.sql` file; never edit one that has already run.

On the first start, the API also creates the head admin (username `ADMIN_USERNAME`, default `admin`) with the password in `ADMIN_PASSWORD`, and refuses to start without one. After that, `ADMIN_PASSWORD` is ignored and can be removed from `.env`. Each service can also be started on its own from its folder, with that folder's `.env`.

### Deploying

Merging into `main` deploys automatically once CI passes: GitHub connects to the server over SSH through the Cloudflare Tunnel, and [`deploy/deploy.sh`](deploy/deploy.sh) backs up the database, checks out the tested commit, rebuilds, and rolls back if the new version is not healthy. How it works and the one-time setup: [deploy/README.md](deploy/README.md).

### Checks (CI)

Every push to `main` and every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on GitHub:

- **Frontend:** ESLint, the TypeScript type check, and the production build.
- **API:** `./mvnw verify` against a real Postgres and a password-protected Redis. Starting the app runs every migration on an empty database and checks the entities match the tables.
- **Agent service:** `ruff check` (rules in `agent-services/ruff.toml`) and an import of the app with every route.
- **Docker images:** each of the three images is built (not pushed), so a broken Dockerfile shows up before a deploy.

To run the same checks locally: `npm run lint && npm run build` in `frontend/journey-frontend`, `./mvnw verify` in `journey-app` (with a database and Redis), and `ruff check .` in `agent-services`.

---

## The Future

The project is launched but I am planning on not only maintaining support but adding new features in the future, such as a store where users can shop for official or other users' content, more tools for storytellers, and more accessibility features, so I hope whoever is reading this looks forward to that.

### Scaling out

Journey runs on one host today, but it was split into services so each part can move to its own machine when it needs to. Most of the work for that is already done: the cache, rate limits, and live chat go through Redis, so several API instances can run side by side, and every connection between services is a setting in `.env`. The remaining steps are small:

- **Make the proxy configurable.** The Caddyfile points at Docker service names (`api-layer`, `journey-agents`, `frontend`). Reading those addresses from environment variables lets Caddy forward to other hosts, or balance across several API instances, without editing the file.
- **Move stored images to shared storage.** Imported rule images are written by the agent service and served by the API from the same folder. Moving them to object storage (S3-compatible, such as Cloudflare R2 or MinIO) lets those two services run anywhere, and lets the API serve images from any instance.
- **Keep import jobs outside the agent service.** Import jobs are tracked in the agent service's memory, so it runs as a single instance. Storing jobs in Redis or Postgres would allow several workers, and imports would survive a restart.
- **Secure the data services for the network.** Once Postgres and Redis are on their own hosts, they need a private network and TLS (both already require a password).
- **Keep one domain for the app.** The browser should keep talking to a single domain (sign-in uses a strict same-site cookie), so Caddy stays the one entry point while the services behind it spread out.

None of this changes how the app works for players; it only changes where each piece runs.
