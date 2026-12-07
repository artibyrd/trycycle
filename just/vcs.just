# ==============================================================================
# 4. Version Control & PR Workflows [vcs: safe & vcs: gated]
# ==============================================================================

# Compact working-tree git status
[group('vcs: safe')]
status:
    @git status -s

# Diff summary against HEAD
[group('vcs: safe')]
diff:
    @git --no-pager diff --stat

# Compact recent commit history
[group('vcs: safe')]
log n="10":
    @git --no-pager log -n {{n}} --oneline

# Print the currently checked-out branch name
[group('vcs: safe')]
current-branch:
    @git rev-parse --abbrev-ref HEAD

# View open GitHub Pull Request status (if gh is authenticated)
[group('vcs: safe')]
pr-status: (preflight "gh") (auth-check "gh")
    @gh pr status

# Inspect CI check runs on the active or specified Pull Request
[group('vcs: safe')]
pr-checks pr_num="": (preflight "gh") (auth-check "gh")
    @gh pr checks {{pr_num}}

# View details of the active or specified Pull Request
[group('vcs: safe')]
pr-view pr_num="": (preflight "gh") (auth-check "gh")
    @gh pr view {{pr_num}}

# Switch to an existing branch or create a new feature branch
[group('vcs: gated')]
[confirm('Switch to (or create) git branch? [y/N]')]
branch name:
    git checkout {{quote(name)}} 2>/dev/null || git checkout -b {{quote(name)}}
    @echo -e "\033[1;32m✅ Switched to branch '{{name}}'.\033[0m"

# Stage all changes and commit with a Conventional Commit message check
[group('vcs: gated')]
[confirm('Stage all changes and commit on the current branch? [y/N]')]
commit message:
    #!/usr/bin/env bash
    set -euo pipefail
    MSG="{{message}}"
    if ! [[ "$MSG" =~ ^(feat|fix|docs|refactor|test|ci|chore|perf)(\([a-z0-9_-]+\))?!?:[[:space:]].+ ]]; then
        echo "❌ Commit message must follow Conventional Commits: <type>(<optional-scope>): <summary>"
        echo "   Allowed types: feat, fix, docs, refactor, test, ci, chore, perf"
        exit 1
    fi
    if [ -z "$(git status --porcelain)" ]; then
        echo "ℹ️ Working tree is clean — nothing to commit."
        exit 0
    fi
    git add -A
    git commit -m "$MSG"
    echo -e "\033[1;32m✅ Changes committed.\033[0m"
    echo -e "\033[1;36m💡 NEXT STEP: Run 'just qa' or 'just push' then 'just pr-create <title>'.\033[0m"

# Push current branch to origin (non-force)
[group('vcs: gated')]
[confirm('Push current branch to origin? [y/N]')]
push:
    #!/usr/bin/env bash
    set -euo pipefail
    BRANCH=$(git rev-parse --abbrev-ref HEAD)
    git push -u origin "$BRANCH"
    echo -e "\033[1;32m✅ Pushed '$BRANCH' to origin.\033[0m"

# Open a Pull Request on GitHub for the current feature branch
[group('vcs: gated')]
[confirm('Create a GitHub Pull Request for the current branch? [y/N]')]
pr-create title body_file="": (preflight "gh") (auth-check "gh")
    #!/usr/bin/env bash
    set -euo pipefail
    BRANCH=$(git rev-parse --abbrev-ref HEAD)
    if [ "$BRANCH" = "main" ] || [ "$BRANCH" = "master" ]; then
        echo "❌ Refusing to open a PR from '$BRANCH'. Cut a feature branch first ('just branch feat/<name>')."
        exit 1
    fi
    if [ -n "{{body_file}}" ]; then
        gh pr create --title "{{title}}" --body-file "{{body_file}}"
    else
        gh pr create --title "{{title}}" --fill
    fi
    echo -e "\033[1;32m✅ Pull Request created for '$BRANCH'.\033[0m"

# Merge a Pull Request into main after human Mk1 Eyeball sign-off
[group('vcs: gated')]
[confirm('Merge Pull Request into main and delete remote/local branch? [y/N]')]
pr-merge pr_num="": (preflight "gh") (auth-check "gh")
    gh pr merge {{pr_num}} --squash --delete-branch
    @echo -e "\033[1;32m✅ Pull Request merged into main.\033[0m"
