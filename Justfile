# Justfile for Trycycle v2 Monorepo
# Modular Architecture (lean root orchestrator + safe/gated subfiles under just/)
# Requires Just >= 1.40 (tested with Just 1.59.0)

set shell := ["bash", "-euo", "pipefail", "-c"]
set dotenv-load := true

# Core Toolchain & Workflow Modules
import "just/preflight.just"
import "just/quality.just"
import "just/dev.just"
import "just/vcs.just"

# Display Trycycle operational compass and grouped recipe list
[default]
[group('help')]
default:
    @echo -e "\033[1;36m🧭 TRYCYCLE v2 OPERATIONAL COMPASS:\033[0m"
    @echo "  1. Branch Before Edits -> 'just branch feat/<name>' (never commit feature work to main)"
    @echo "  2. First-Time Setup    -> 'just preflight' & 'just setup'"
    @echo "  3. Local D1 + Auth Env -> 'just dev-env-init' & 'just db-migrate-local'"
    @echo "  4. Dual-Plane Dev      -> 'just dev' (Worker :8787 + Vite PWA :5173)"
    @echo "  5. Fast Parallel QA    -> 'just qa' (lint + format-check + typecheck + test + governance)"
    @echo "  6. Production Build    -> 'just build' (shared + Worker dry-run + Vite PWA)"
    @echo "  7. PR & Review Flow    -> 'just push' -> 'just pr-create <title>' -> Mk1 Eyeball -> 'just pr-merge'"
    @echo ""
    @just --list
