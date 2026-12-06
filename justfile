set shell := ["bash", "-euo", "pipefail", "-c"]

# Run all quality assurance gates (lint, typecheck, test)
qa: lint typecheck test

# Run ESLint across all workspaces
lint:
    npm run lint

# Run TypeScript typechecking across all workspaces
typecheck:
    npm run typecheck

# Run unit and integration tests across all workspaces
test:
    npm test

# Build all workspaces
build:
    npm run build

# Format repository files with Prettier
format:
    npm run format

# Start the frontend web dev server
dev-web:
    npm run dev

# Start the Cloudflare Worker API dev server
dev-api:
    npm run dev:api

# Apply local D1 database migrations
db-migrate-local:
    npm run db:migrate:local --workspace=apps/api
