# ==============================================================================
# 2. Quality Assurance, Testing & Build Gates [qa: safe & qa: write]
# ==============================================================================

# Run ESLint across all workspaces (read-only)
[group('qa: safe')]
lint:
    npm run lint

# Verify Prettier formatting across the repository without modifying files
[group('qa: safe')]
format-check:
    npm run format:check

# Run TypeScript typechecking across shared, api, and web (read-only)
[group('qa: safe')]
typecheck:
    npm run typecheck

# Run Vitest suite (target: all, shared, api, web)
[group('qa: safe')]
test target="all":
    #!/usr/bin/env bash
    set -euo pipefail
    case "{{target}}" in
        all)    npm test ;;
        shared) npm run test --workspace=packages/shared ;;
        api)    npm run test --workspace=apps/api ;;
        web)    npm run test --workspace=apps/web ;;
        *)
            echo "❌ Unknown test target '{{target}}'. Valid options: all, shared, api, web."
            exit 1
            ;;
    esac

# Run Vitest in interactive watch mode for TDD loops (target: shared, api, web)
[group('qa: safe')]
test-watch target="shared":
    #!/usr/bin/env bash
    set -euo pipefail
    case "{{target}}" in
        shared) npx --workspace=packages/shared vitest ;;
        api)    npx --workspace=apps/api vitest ;;
        web)    npx --workspace=apps/web vitest ;;
        *)
            echo "❌ Unknown watch target '{{target}}'. Valid options: shared, api, web."
            exit 1
            ;;
    esac

# Run fast (<0.3s) repository governance checks (AGENTS.md ceiling, path leaks, Justfile default)
[group('qa: safe')]
check-governance:
    python3 -B -m unittest discover -s tests/governance -v

# Full parallel read-only QA gate (lint + format-check + typecheck + test + governance)
[group('qa: safe')]
[parallel]
qa: lint format-check typecheck test check-governance
    @echo ""
    @echo -e "\033[1;32m🎉 All Trycycle v2 QA gates passed cleanly in parallel!\033[0m"
    @echo -e "\033[1;36m💡 NEXT STEP: Run 'just build' to verify production bundles or 'just status' before committing.\033[0m"

alias check := qa

# Build all workspaces (shared tsc, Worker dry-run bundle, Vite PWA bundle)
[group('qa: safe')]
build:
    npm run build
    @echo -e "\033[1;32m✅ All workspace builds succeeded.\033[0m"

# Auto-format all repository files with Prettier
[group('qa: write')]
format:
    npm run format
    @echo -e "\033[1;32m✅ Repository formatted with Prettier.\033[0m"

# Auto-fix ESLint issues and format files with Prettier
[group('qa: write')]
lint-fix:
    npx eslint . --fix
    npm run format
    @echo -e "\033[1;32m✅ ESLint auto-fixes and Prettier formatting applied.\033[0m"
    @echo -e "\033[1;36m💡 NEXT STEP: Run 'just qa' to confirm everything passes cleanly.\033[0m"
