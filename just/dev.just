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
    echo "Press CTRL+C to stop both servers."
    trap 'kill $(jobs -p) 2>/dev/null || true' EXIT SIGINT SIGTERM
    npm run dev:api &
    npm run dev

# Start only the Cloudflare Worker API dev server (http://127.0.0.1:8787)
[group('dev: local')]
dev-api:
    npm run dev:api

# Start only the Vue 3 + Vite frontend dev server (http://localhost:5173)
[group('dev: local')]
dev-web:
    npm run dev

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
