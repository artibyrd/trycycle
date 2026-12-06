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
    @echo "  1. First-Time Setup    -> 'just preflight' & 'just setup'"
    @echo "  2. Local D1 + Auth Env -> 'just dev-env-init' & 'just db-migrate-local'"
    @echo "  3. Dual-Plane Dev      -> 'just dev' (Worker :8787 + Vite PWA :5173)"
    @echo "  4. Fast Parallel QA    -> 'just qa' (lint + format-check + typecheck + test)"
    @echo "  5. Production Build    -> 'just build' (shared + Worker dry-run + Vite PWA)"
    @echo "  6. Safe Git Inspection -> 'just status' / 'just diff' / 'just log'"
    @echo ""
    @just --list
