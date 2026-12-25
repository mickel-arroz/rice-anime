# rice-anime

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on `mickel-arroz/rice-anime`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Stacked PRs

Specs F1 to F7 are stacked: each branches from the previous spec's branch, never from `main`, and nothing merges until all seven are implemented. Read `docs/agents/stacked-prs.md` before starting a spec or ticket, creating a branch, opening a PR, or closing an issue. Close each issue as soon as its code is pushed to its spec's branch; don't wait for `main`.
