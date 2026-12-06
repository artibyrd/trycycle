# ==============================================================================
# 1. Parameterized Preflight & Toolchain Gates [core: preflight]
# ==============================================================================

# Verify developer CLI dependencies (node, npm, wrangler, git, gh, all)
[group('core: preflight')]
preflight tool="all":
    #!/usr/bin/env bash
    set -euo pipefail

    check_binary() {
        local name="$1"
        local cmd="$2"
        local install_url="$3"
        local version_cmd="${4:-$cmd --version}"
        if ! command -v "$cmd" &>/dev/null; then
            echo -e "\033[0;31m❌ Missing: $name ('$cmd' not found in PATH)\033[0m"
            echo "   👉 Install guide: $install_url"
            return 1
        fi
        local ver
        ver=$($version_cmd 2>&1 | sed -n '1p' || echo "installed")
        echo -e "\033[0;32m✅ $name:\033[0m $ver"
    }

    check_wrangler() {
        if command -v wrangler &>/dev/null; then
            local ver
            ver=$(wrangler --version 2>&1 | sed -n '1p' || echo "installed")
            echo -e "\033[0;32m✅ Cloudflare Wrangler:\033[0m $ver"
        elif [ -x node_modules/.bin/wrangler ]; then
            local ver
            ver=$(./node_modules/.bin/wrangler --version 2>&1 | sed -n '1p' || echo "local")
            echo -e "\033[0;32m✅ Cloudflare Wrangler (local):\033[0m $ver"
        else
            echo -e "\033[0;31m❌ Missing: Cloudflare Wrangler (run 'just setup')\033[0m"
            return 1
        fi
    }

    case "{{tool}}" in
        node)
            check_binary "Node.js" "node" "https://nodejs.org/" "node -v"
            ;;
        npm)
            check_binary "npm" "npm" "https://nodejs.org/" "npm -v"
            ;;
        wrangler|cloudflare)
            check_wrangler
            ;;
        git)
            check_binary "Git" "git" "https://git-scm.com/"
            ;;
        gh|github)
            check_binary "GitHub CLI" "gh" "https://cli.github.com/"
            ;;
        all)
            echo "=== Trycycle v2 Toolchain Preflight ==="
            check_binary "Node.js" "node" "https://nodejs.org/" "node -v" || true
            check_binary "npm" "npm" "https://nodejs.org/" "npm -v" || true
            check_wrangler || true
            check_binary "Git" "git" "https://git-scm.com/" || true
            check_binary "GitHub CLI" "gh" "https://cli.github.com/" || true
            echo "=== Preflight Validation Complete ==="
            echo -e "\033[1;36m💡 NEXT STEP: Run 'just setup' to install dependencies or 'just qa' to verify all gates.\033[0m"
            ;;
        *)
            echo "❌ Unknown preflight target '{{tool}}'. Valid options: node, npm, wrangler, git, gh, all."
            exit 1
            ;;
    esac

# Install all monorepo workspace dependencies
[group('core: preflight')]
setup: (preflight "node") (preflight "npm")
    npm install
    @echo -e "\033[1;32m✅ Workspace dependencies installed.\033[0m"
    @echo -e "\033[1;36m💡 NEXT STEP: Run 'just dev-env-init && just db-migrate-local' or 'just qa'.\033[0m"

# Verify authentication freshness and local API dev config (gh, wrangler, env, all)
[group('core: preflight')]
auth-check target="all":
    #!/usr/bin/env bash
    set -euo pipefail

    check_auth_gh() {
        if ! command -v gh &>/dev/null; then
            echo -e "\033[0;33m⚠️ GitHub CLI (gh) not installed.\033[0m"
            return 0
        fi
        if gh auth status &>/dev/null; then
            local user
            user=$(gh api user -q .login 2>/dev/null || echo "active")
            echo -e "\033[0;32m✅ GitHub CLI Auth:\033[0m Warm (@$user)"
        else
            echo -e "\033[0;33m⚠️ GitHub CLI Auth:\033[0m Not logged in. Run 'gh auth login'."
        fi
    }

    check_auth_wrangler() {
        if [ -n "${CLOUDFLARE_API_TOKEN:-}" ]; then
            echo -e "\033[0;32m✅ Cloudflare Auth:\033[0m Warm (via CLOUDFLARE_API_TOKEN)"
        elif [ -x node_modules/.bin/wrangler ] && XDG_CONFIG_HOME=apps/api/.wrangler ./node_modules/.bin/wrangler whoami 2>&1 | grep -q "You are logged in"; then
            echo -e "\033[0;32m✅ Cloudflare Wrangler Auth:\033[0m Logged in"
        else
            echo -e "\033[0;33m⚠️ Cloudflare Wrangler Auth:\033[0m Not logged in (fine for local D1 dev; required for remote deploys)."
        fi
    }

    check_local_dev_vars() {
        if [ -f apps/api/.dev.vars ]; then
            echo -e "\033[0;32m✅ apps/api/.dev.vars:\033[0m Present (local Worker secrets configured)"
        else
            echo -e "\033[0;33m⚠️ apps/api/.dev.vars:\033[0m Missing. Run 'just dev-env-init' to bootstrap local dev bypass."
        fi
    }

    case "{{target}}" in
        gh|github) check_auth_gh ;;
        wrangler|cloudflare) check_auth_wrangler ;;
        env) check_local_dev_vars ;;
        all)
            echo "=== Trycycle v2 Auth & Local Env Check ==="
            check_auth_gh
            check_auth_wrangler
            check_local_dev_vars
            ;;
        *)
            echo "❌ Unknown auth-check target '{{target}}'. Valid options: gh, wrangler, env, all."
            exit 1
            ;;
    esac
