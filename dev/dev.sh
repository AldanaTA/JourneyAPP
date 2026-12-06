#!/usr/bin/env bash
# Starts and stops the dev environment. See dev/README.md.
#
#   dev/dev.sh up [--agents] [--lan]   start everything (--agents: also the agent service; --lan: web from other machines)
#   dev/dev.sh down                    stop everything (the dev database is kept)
#   dev/dev.sh api                     rebuild the API and restart it (after changing journey-app)
#   dev/dev.sh web [--lan]             restart the web server
#   dev/dev.sh status                  what is running, and its memory
#   dev/dev.sh logs [api|db|redis|mailpit|agents|web]
#   dev/dev.sh seed                    add test accounts, content, characters, and campaigns (dev/seed/seed.sql)
#   dev/dev.sh reset                   stop everything and delete the dev database
set -euo pipefail

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$DEV_DIR")"
RUN_DIR="$DEV_DIR/.run"
WEB_DIR="$ROOT_DIR/frontend/journey-frontend"
API_DIR="$ROOT_DIR/journey-app"
JAR="$API_DIR/target/api-rest-v1-0.0.1-SNAPSHOT.jar"
WEB_PID="$RUN_DIR/web.pid"
WEB_LOG="$RUN_DIR/web.log"

# dev.env, then dev/.env (optional, not committed) over it.
ENV_FILES=(--env-file "$DEV_DIR/dev.env")
set -a
# shellcheck disable=SC1091
source "$DEV_DIR/dev.env"
if [[ -f "$DEV_DIR/.env" ]]; then
  ENV_FILES+=(--env-file "$DEV_DIR/.env")
  # shellcheck disable=SC1091
  source "$DEV_DIR/.env"
fi
set +a

say() { echo "[dev] $*"; }
die() { echo "[dev] ERROR: $*" >&2; exit 1; }

compose() { docker compose -f "$DEV_DIR/docker-compose.yml" "${ENV_FILES[@]}" "$@"; }

require_docker() {
  command -v docker >/dev/null 2>&1 || die "Docker is not installed (dev/docker-install.sh installs it)."
  docker info >/dev/null 2>&1 || die "Docker is not running, or this user cannot use it."
}

# Builds the API jar in a Maven container with capped memory. Skipped when the jar is newer than every source
# file, unless "force" is given. Maven's downloads are kept in the journey-dev_m2 volume.
build_api() {
  if [[ "${1:-}" != "force" && -f "$JAR" ]] && [[ -z "$(find "$API_DIR/src" "$API_DIR/pom.xml" -newer "$JAR" -print -quit)" ]]; then
    say "API jar is up to date."
    return
  fi
  say "Building the API jar (a few minutes the first time)..."
  docker run --rm -m 1100m -e MAVEN_OPTS="-Xmx640m" \
    -v journey-dev_m2:/root/.m2 -v "$API_DIR":/w -w /w \
    maven:3.9.9-eclipse-temurin-21 mvn -q -B -DskipTests package
  [[ -f "$JAR" ]] || die "The build finished without $JAR."
}

web_running() { [[ -f "$WEB_PID" ]] && kill -0 "$(cat "$WEB_PID")" 2>/dev/null; }

start_web() {
  local host=127.0.0.1
  [[ "${1:-}" == "--lan" ]] && host=0.0.0.0
  if web_running; then say "Web server already running (dev/dev.sh web restarts it)."; return; fi
  [[ -d "$WEB_DIR/node_modules" ]] || { say "Installing frontend packages..."; (cd "$WEB_DIR" && NODE_OPTIONS="--max-old-space-size=${DEV_WEB_MEMORY_MB}" npm ci); }
  mkdir -p "$RUN_DIR"
  # In its own session (its process id is also its group's), so stopping it also stops the processes it starts.
  # All its output goes to the log, so it does not hold this terminal open.
  (
    cd "$WEB_DIR"
    export NODE_OPTIONS="--max-old-space-size=${DEV_WEB_MEMORY_MB}"
    export API_PROXY_TARGET="http://localhost:${DEV_API_PORT}" AGENT_PROXY_TARGET="http://localhost:${DEV_AGENT_PORT}"
    setsid nohup npx vite --host "$host" --port "$DEV_WEB_PORT" --strictPort >"$WEB_LOG" 2>&1 </dev/null &
    echo $! >"$WEB_PID"
  )
  for _ in {1..30}; do
    curl -fsS -o /dev/null "http://localhost:${DEV_WEB_PORT}/" 2>/dev/null && return
    web_running || { tail -20 "$WEB_LOG"; die "The web server stopped (log above)."; }
    sleep 1
  done
  die "The web server did not answer in time; see dev/dev.sh logs web."
}

stop_web() {
  if web_running; then
    kill -- -"$(cat "$WEB_PID")" 2>/dev/null || kill "$(cat "$WEB_PID")" 2>/dev/null || true
    say "Web server stopped."
  fi
  rm -f "$WEB_PID"
}

show_urls() {
  echo
  echo "  App      http://localhost:${DEV_WEB_PORT}   (sign in as ${ADMIN_USERNAME} / ${ADMIN_PASSWORD})"
  echo "  API      http://localhost:${DEV_API_PORT}/api/v1"
  echo "  Mail     http://localhost:${DEV_MAIL_PORT}"
  echo "  Postgres localhost:${DEV_DB_PORT}  db ${POSTGRES_DB}, user ${POSTGRES_USER} / ${POSTGRES_PASSWORD}"
  compose ps --services --status running 2>/dev/null | grep -qx agents && echo "  Agents   http://localhost:${DEV_AGENT_PORT}"
  echo
}

cmd="${1:-}"
shift || true
case "$cmd" in
  up)
    agents=false lan=""
    for arg in "$@"; do
      case "$arg" in
        --agents) agents=true ;;
        --lan) lan=--lan ;;
        *) die "Unknown option: $arg" ;;
      esac
    done
    require_docker
    # One heavy step at a time: the jar is built before anything else starts.
    build_api
    say "Starting the containers..."
    if $agents; then
      [[ -n "${OPENAI_API_KEY:-}" ]] || say "No OPENAI_API_KEY in dev/.env: the agents start, but AI tools will fail."
      compose --profile agents up -d --wait
    else
      compose up -d --wait
    fi
    say "Starting the web server..."
    start_web $lan
    say "Ready."
    show_urls
    ;;
  down)
    stop_web
    require_docker
    compose --profile agents down
    ;;
  api)
    require_docker
    # Stop the API first, so the build has its memory.
    compose stop api
    build_api force
    compose up -d --wait api
    say "API restarted."
    ;;
  web)
    stop_web
    start_web "${1:-}"
    say "Web server restarted: http://localhost:${DEV_WEB_PORT}"
    ;;
  status)
    require_docker
    compose --profile agents ps
    echo
    docker stats --no-stream --format '{{.Name}}\t{{.MemUsage}}' $(compose --profile agents ps -q) 2>/dev/null || true
    if web_running; then
      echo "web	running (pid $(cat "$WEB_PID")), http://localhost:${DEV_WEB_PORT}"
    else
      echo "web	not running"
    fi
    ;;
  logs)
    if [[ "${1:-}" == "web" ]]; then
      tail -n 100 -f "$WEB_LOG"
    else
      compose --profile agents logs -f --tail 100 "$@"
    fi
    ;;
  seed)
    require_docker
    compose ps --status running --services | grep -qx db || die "The dev database is not running: run dev/dev.sh up first."
    psql_dev() { compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"; }
    [[ "$(psql_dev -Atc "SELECT EXISTS (SELECT 1 FROM pg_tables WHERE tablename = 'users') AND EXISTS (SELECT 1 FROM users WHERE is_head_admin)")" == t ]] \
      || die "The API has not set up the database yet: run dev/dev.sh up first."
    if [[ "$(psql_dev -Atc "SELECT EXISTS (SELECT 1 FROM auth_identities WHERE provider = 'password' AND provider_subject = 'sage')")" == t ]]; then
      say "The dev database already has the test data (dev/dev.sh reset, then up and seed, starts it over)."
      exit 0
    fi
    say "Adding test data..."
    # One transaction: if anything fails, nothing is added.
    psql_dev -q -1 -v ON_ERROR_STOP=1 -v seed_password="$ADMIN_PASSWORD" -f - <"$DEV_DIR/seed/seed.sql"
    # The API caches content in Redis; clear it so the new content shows at once.
    if compose ps --status running --services | grep -qx redis; then compose exec -T redis redis-cli FLUSHALL >/dev/null; fi
    say "Done. Sign in as sage (storyteller), quill (co-storyteller), rowan, mira, tobin (players), helper (admin),"
    say "or blocked (a blocked account), all with the password ${ADMIN_PASSWORD}."
    ;;
  reset)
    read -r -p "Delete the dev database and everything in it? [y/N] " answer
    [[ "$answer" == [yY] ]] || exit 0
    stop_web
    compose --profile agents down -v
    say "Dev database deleted. dev/dev.sh up starts fresh (then dev/dev.sh seed adds the test data)."
    ;;
  *)
    sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
    [[ -z "$cmd" || "$cmd" == "help" || "$cmd" == "-h" || "$cmd" == "--help" ]] || exit 1
    ;;
esac
