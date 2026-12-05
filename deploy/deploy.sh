#!/usr/bin/env bash
# Deploys one commit of main on this server. GitHub Actions runs it over SSH (see .github/workflows/deploy.yml);
# the deploy user's SSH key can run nothing else (see deploy/README.md). It can also be run by hand:
#
#   deploy/deploy.sh deploy <40-character commit sha>   back up the database, check out that commit, rebuild, check
#   deploy/deploy.sh result <40-character commit sha>   wait for that deploy to finish and report how it went
#   deploy/deploy.sh status                             show the deployed commit and the containers
#
# The deploy itself runs detached from the SSH session, writing to .deploy/logs/; the SSH session only follows the
# log. A deploy can restart the cloudflared container that carries that very SSH connection. When the connection
# drops, the deploy carries on, and the workflow reconnects and asks for the result.
#
# Steps: lock -> check the checkout is clean -> fetch main -> back up Postgres -> check out the commit ->
# docker compose up --build --wait -> on failure, go back to the previous commit -> clean up old images.
#
# Everything runs inside main(), so bash reads the whole script before running it. That matters because step 5
# replaces this very file with the new commit's version while it is running.

set -euo pipefail

main() {
    # When run through SSH with a forced command, the requested command arrives in SSH_ORIGINAL_COMMAND
    # (e.g. "deploy 3f2a...") instead of as arguments. Never pass it to a shell: split it and check each word.
    local args
    if [[ -n "${SSH_ORIGINAL_COMMAND:-}" ]]; then
        read -r -a args <<< "${SSH_ORIGINAL_COMMAND}"
    else
        args=("$@")
    fi
    local action="${args[0]:-}"
    local sha="${args[1]:-}"

    # The repository this script lives in is the deployed checkout (it holds .env, which git ignores).
    local dir
    dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    cd "${dir}"

    case "${action}" in
        status) status; return ;;
        deploy | result) ;;
        *) fail "Unknown command '${action}'. Use: deploy <commit sha> | result <commit sha> | status" ;;
    esac

    # Only a full 40-character hex sha: no branch names, no options, nothing a shell could interpret.
    [[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || fail "Expected a 40-character commit sha, got '${sha}'"
    mkdir -p .deploy/logs

    if [[ "${action}" == "result" ]]; then
        wait_for_result "${sha}"
        return
    fi
    # Called over SSH (or by hand): start the real deploy in the background and follow its log.
    if [[ -z "${DEPLOY_DETACHED:-}" ]]; then
        run_detached "${sha}"
        return
    fi
    # This is the detached deploy. However it ends, record "<sha> <exit code>" for whoever is waiting.
    DEPLOYING_SHA="${sha}"
    trap 'echo "${DEPLOYING_SHA} $?" > .deploy/exit' EXIT

    # 1. One deploy at a time. flock waits up to 10 minutes for a deploy already running to finish.
    exec 9> .deploy/lock
    flock -w 600 9 || fail "Another deploy is still running"

    # 2. Refuse to deploy over changes made by hand to tracked files: checking out would throw them away. Untracked
    #    files (.env, data/, backups/) are never touched by git checkout.
    if ! git diff --quiet HEAD --; then
        git status --short --untracked-files=no
        fail "Files tracked by git were changed on this server (above). Commit them to the repository, or undo them with git checkout -- <file>, then deploy again."
    fi

    # 3. Get the latest main and make sure the commit is on it, so nothing from a pull request or another branch can
    #    be deployed, even by someone holding the deploy key.
    step "Fetching main"
    git fetch --quiet origin main
    git merge-base --is-ancestor "${sha}" origin/main 2>/dev/null \
        || fail "Commit ${sha} is not on main"

    local previous
    previous="$(git rev-parse HEAD)"
    if [[ "${previous}" == "${sha}" ]]; then
        echo "Commit ${sha:0:12} is already checked out; rebuilding anyway."
    fi

    # 4. Back up the database before the new API runs its migrations (Flyway changes the schema on start).
    backup_database "${previous}"

    # 5. Switch the files to the new commit. --detach: the checkout points at that exact commit, not a branch.
    step "Checking out ${sha:0:12} (was ${previous:0:12})"
    git checkout --quiet --detach "${sha}"

    # 6. Rebuild what changed and restart those containers. --wait blocks until every container with a
    #    healthcheck reports healthy (the API, agents, Postgres, Redis), or fails after the timeout.
    if start_stack; then
        echo "${sha}" > .deploy/current
        echo "$(date -u +%FT%TZ) ${sha} deployed (previous ${previous})" >> .deploy/history
        step "Deployed ${sha:0:12}"
    else
        # 7. Roll back: the same steps with the commit that was running before. The database is NOT restored
        #    (that would lose anything users saved since); the backup from step 4 is there if it is needed.
        show_failure
        if [[ "${previous}" != "${sha}" ]]; then
            step "Rolling back to ${previous:0:12}"
            git checkout --quiet --detach "${previous}"
            if start_stack; then
                echo "$(date -u +%FT%TZ) ${sha} FAILED, rolled back to ${previous}" >> .deploy/history
                fail "Deploy of ${sha:0:12} failed; rolled back to ${previous:0:12}, which is running."
            fi
            fail "Deploy of ${sha:0:12} failed, AND the rollback to ${previous:0:12} did not come up healthy. Check: docker compose ps"
        fi
        fail "Deploy of ${sha:0:12} failed (nothing to roll back to)."
    fi

    # 8. Free disk space: every build leaves the previous images behind. Only images and build cache no container
    #    uses are removed; volumes (the database, Redis, Caddy certificates) are never touched.
    step "Cleaning up old images"
    docker image prune -f > /dev/null
    docker builder prune -f --filter "until=168h" > /dev/null
    df -h --output=avail,pcent . | tail -1 | awk '{print "Disk free: " $1 " (" $2 " used)"}'
}

# Starts this script again as the deploy, in its own session (setsid) and immune to hangups (nohup), so it keeps
# running if the SSH connection drops. Then shows its log as it is written, until it exits.
run_detached() {
    local sha="$1" log pid done_sha code
    log=".deploy/logs/$(date -u +%Y%m%d-%H%M%S)-${sha:0:12}.log"
    rm -f .deploy/exit
    DEPLOY_DETACHED=1 nohup setsid "$(pwd)/deploy/deploy.sh" deploy "${sha}" > "${log}" 2>&1 < /dev/null &
    pid=$!
    tail -n +1 -f --pid="${pid}" "${log}"
    read -r done_sha code < .deploy/exit 2>/dev/null || fail "The deploy stopped without recording a result (see ${log})"
    # Keep the 30 newest logs.
    find .deploy/logs -maxdepth 1 -name '*.log' -printf '%T@ %p\n' | sort -rn | tail -n +31 | cut -d' ' -f2- \
        | xargs -r rm --
    return "${code}"
}

# After a dropped connection: waits for the running deploy to finish (it holds the lock), then shows the end of its
# log and exits with its exit code.
wait_for_result() {
    local sha="$1" log done_sha code
    exec 9> .deploy/lock
    flock -w 900 9 || fail "The deploy is still running after 15 minutes"
    log="$(find .deploy/logs -maxdepth 1 -name "*-${sha:0:12}.log" -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)"
    if [[ -n "${log}" ]]; then
        echo "Last lines of ${log}:"
        tail -n 40 "${log}"
    fi
    read -r done_sha code < .deploy/exit 2>/dev/null || fail "No deploy result recorded"
    [[ "${done_sha}" == "${sha}" ]] || fail "The last deploy that finished was ${done_sha}, not ${sha}"
    return "${code}"
}

start_stack() {
    docker compose up -d --build --remove-orphans --wait --wait-timeout 300
}

backup_database() {
    local previous="$1"
    # The container name comes from backend/docker-compose.yml. pg_dump runs inside it, with its own
    # POSTGRES_USER and POSTGRES_DB, so this script never needs to read .env.
    if [[ "$(docker inspect -f '{{.State.Running}}' postgres 2>/dev/null)" != "true" ]]; then
        echo "Postgres is not running yet (first deploy?): no backup taken."
        return
    fi
    step "Backing up the database"
    mkdir -p backups
    chmod 700 backups
    local file
    file="backups/journey-$(date -u +%Y%m%d-%H%M%S)-${previous:0:12}.sql.gz"
    # Write to a temporary name first, so a failed dump never looks like a good backup.
    docker exec postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' | gzip > "${file}.partial"
    mv "${file}.partial" "${file}"
    chmod 600 "${file}"
    echo "Saved ${file} ($(du -h "${file}" | cut -f1))"
    # Keep the 14 newest backups.
    find backups -maxdepth 1 -name 'journey-*.sql.gz' -printf '%T@ %p\n' | sort -rn | tail -n +15 | cut -d' ' -f2- \
        | xargs -r rm --
}

show_failure() {
    echo "::group::Containers"
    docker compose ps -a || true
    echo "::endgroup::"
    # The last log lines of every container that is not healthy or not running.
    local name
    for name in $(docker compose ps -a --format '{{.Name}} {{.State}} {{.Health}}' \
            | awk '$2 != "running" || ($3 != "" && $3 != "healthy") {print $1}'); do
        echo "::group::Last 50 log lines of ${name}"
        docker logs --tail 50 "${name}" 2>&1 || true
        echo "::endgroup::"
    done
}

status() {
    echo "Checked out: $(git rev-parse HEAD) ($(git log -1 --format=%s HEAD | cut -c1-80))"
    [[ -f .deploy/current ]] && echo "Last good deploy: $(cat .deploy/current)"
    [[ -f .deploy/history ]] && { echo "Recent deploys:"; tail -5 .deploy/history; }
    docker compose ps
}

# ::error:: and ::group:: lines are shown specially by GitHub Actions (a red annotation, a collapsible section).
step() { echo "==> $*"; }
fail() { echo "::error::$*" >&2; exit 1; }

main "$@"
exit
