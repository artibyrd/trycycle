# ==============================================================================
# 3. Local Development Stack & Cloudflare D1 Database [dev: local & dev: db]
# ==============================================================================

# Launch dual-plane local dev stack (Worker API :8787 + Vite PWA :5173)
[group('dev: local')]
dev:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "================================================================="
    echo "  🚀 Starting Trycycle v2 Dual-Plane Local Dev Stack"
    echo "================================================================="
    echo "  ⚙️  Cloudflare Worker API: http://127.0.0.1:8787"
    echo "  🌐 Vue 3 + Vite PWA:      http://localhost:5173 (proxies /api)"
    echo "================================================================="
    if [ ! -f apps/api/.dev.vars ]; then
        echo -e "\033[0;33m⚠️  Note: apps/api/.dev.vars not found. Run 'just dev-env-init' to enable local auth bypass.\033[0m"
    fi
    echo "Press CTRL+C to stop both servers cleanly."

    STOPPED=0
    API_PID=""
    WEB_PID=""

    terminate_tree() {
        local pid="$1"
        local sig="${2:-TERM}"
        [ -n "$pid" ] || return 0
        if command -v pkill &>/dev/null; then
            pkill "-${sig}" -P "$pid" 2>/dev/null || true
        fi
        kill "-${sig}" "$pid" 2>/dev/null || true
    }

    wait_with_timeout() {
        local pid="$1"
        local ticks=30
        [ -n "$pid" ] || return 0
        while kill -0 "$pid" 2>/dev/null && [ "$ticks" -gt 0 ]; do
            sleep 0.1
            ticks=$((ticks - 1))
        done
        if kill -0 "$pid" 2>/dev/null; then
            terminate_tree "$pid" KILL
        fi
        wait "$pid" 2>/dev/null || true
    }

    cleanup() {
        if [ "$STOPPED" -eq 1 ]; then
            return 0
        fi
        STOPPED=1
        echo ""
        echo -e "\033[1;33m🛑 Stopping Trycycle v2 dev servers...\033[0m"
        terminate_tree "$WEB_PID" TERM
        terminate_tree "$API_PID" TERM
        wait_with_timeout "$WEB_PID"
        wait_with_timeout "$API_PID"
        echo -e "\033[1;32m✅ Both dev servers stopped cleanly.\033[0m"
    }

    on_signal() {
        cleanup
        exit 0
    }

    trap on_signal INT TERM
    trap cleanup EXIT

    # Run binaries directly without interactive TTY mode so CTRL+C shuts down
    # cleanly without npm error spam or Wrangler raw-TTY escape leaks.
    (
        cd apps/api
        exec env WRANGLER_SEND_METRICS=false XDG_CONFIG_HOME=.wrangler \
            ../../node_modules/.bin/wrangler dev --port 8787 --show-interactive-dev-session=false
    ) </dev/null &
    API_PID=$!

    (
        cd apps/web
        exec ../../node_modules/.bin/vite --port 5173
    ) </dev/null &
    WEB_PID=$!

    set +e
    wait -n "$API_PID" "$WEB_PID"
    STATUS=$?
    set -e

    if [ "$STOPPED" -eq 0 ]; then
        echo -e "\033[0;31m⚠️  A dev server exited unexpectedly (status ${STATUS}); stopping remaining server...\033[0m"
        cleanup
        exit "$STATUS"
    fi
    exit 0

# Start only the Cloudflare Worker API dev server (http://127.0.0.1:8787)
[group('dev: local')]
dev-api:
    #!/usr/bin/env bash
    set -euo pipefail
    PID=""
    on_signal() {
        echo ""
        echo -e "\033[1;33m🛑 Stopping Cloudflare Worker API...\033[0m"
        if [ -n "$PID" ]; then
            pkill -TERM -P "$PID" 2>/dev/null || true
            kill -TERM "$PID" 2>/dev/null || true
            wait "$PID" 2>/dev/null || true
        fi
        echo -e "\033[1;32m✅ Worker API stopped cleanly.\033[0m"
        exit 0
    }
    trap on_signal INT TERM
    (
        cd apps/api
        exec env WRANGLER_SEND_METRICS=false XDG_CONFIG_HOME=.wrangler \
            ../../node_modules/.bin/wrangler dev --port 8787 --show-interactive-dev-session=false
    ) </dev/null &
    PID=$!
    wait "$PID"

# Start only the Vue 3 + Vite frontend dev server (http://localhost:5173)
[group('dev: local')]
dev-web:
    #!/usr/bin/env bash
    set -euo pipefail
    PID=""
    on_signal() {
        echo ""
        echo -e "\033[1;33m🛑 Stopping Vite dev server...\033[0m"
        if [ -n "$PID" ]; then
            pkill -TERM -P "$PID" 2>/dev/null || true
            kill -TERM "$PID" 2>/dev/null || true
            wait "$PID" 2>/dev/null || true
        fi
        echo -e "\033[1;32m✅ Vite dev server stopped cleanly.\033[0m"
        exit 0
    }
    trap on_signal INT TERM
    (
        cd apps/web
        exec ../../node_modules/.bin/vite --port 5173
    ) </dev/null &
    PID=$!
    wait "$PID"

# Preview the built production Vite PWA bundle locally
[group('dev: local')]
preview:
    npm run preview --workspace=apps/web

# Bootstrap gitignored apps/api/.dev.vars for local dev bypass (refuses to overwrite)
[group('dev: db')]
dev-env-init:
    #!/usr/bin/env bash
    set -euo pipefail
    TARGET="apps/api/.dev.vars"
    if [ -f "$TARGET" ]; then
        echo -e "\033[0;33m⚠️  $TARGET already exists — leaving untouched.\033[0m"
        exit 0
    fi
    if command -v openssl &>/dev/null; then
        SECRET=$(openssl rand -hex 32)
    else
        SECRET="local-dev-secret-change-me-at-least-32-chars"
    fi
    cat <<EOF > "$TARGET"
    ENVIRONMENT=local
    DEV_AUTH_BYPASS=true
    BETTER_AUTH_SECRET=${SECRET}
    EOF
    echo -e "\033[1;32m✅ Created gitignored $TARGET for local development.\033[0m"
    echo -e "\033[1;36m💡 NEXT STEP: Run 'just db-migrate-local' then 'just dev'.\033[0m"

# Apply SQL migrations to the local Cloudflare D1 SQLite database
[group('dev: db')]
db-migrate-local:
    npm run db:migrate:local --workspace=apps/api
    @echo -e "\033[1;32m✅ Local D1 migrations applied.\033[0m"
    @echo -e "\033[1;36m💡 NEXT STEP: Run 'just dev' to launch API + Web locally.\033[0m"

# Run a quick SQL query against the local D1 database (e.g. just db-query "SELECT * FROM projects;")
[group('dev: db')]
db-query sql:
    npx --workspace=apps/api wrangler d1 execute DB --local --command "{{sql}}"

# Wipe local D1 state and re-apply all migrations from scratch
[group('dev: db')]
[confirm('⚠️ This deletes local D1 SQLite data under apps/api/.wrangler/state/v3/d1 and re-runs migrations. Continue? [y/N]')]
db-reset-local:
    rm -rf apps/api/.wrangler/state/v3/d1
    npm run db:migrate:local --workspace=apps/api
    @echo -e "\033[1;32m✅ Local D1 database reset and migrated cleanly.\033[0m"
