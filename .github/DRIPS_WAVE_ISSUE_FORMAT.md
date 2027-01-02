# Drips Wave issue format

Use this format for new Drips Wave issues. One issue is one shippable task. Each issue must have no prerequisite issue. Contributors must be able to solve all open issues at the same time.

## Before you create the issue

1. Pick one task and confirm it has no dependency on another open issue.
2. Pick the complexity and points:
   - Trivial: 100 points (`complexity: trivial`, `100 pts`)
   - Medium: 150 points (`complexity: medium`, `150 pts`)
   - High: 200 points (`complexity: high`, `200 pts`)
3. Add labels: `enhancement`, `help wanted`, `Stellar Wave`, the complexity label, the points label, and one `area:` label. Add `good first issue` only when a new contributor can finish it without maintainer access.
4. List the files the issue owns. List the files or modules owned by other open issues that this issue must not change.
5. Use fixture data, inline schemas or test doubles when a feature from another issue is not merged.
6. Keep all work on Stellar Testnet. Never ask for secrets, private keys, seed values, `.env` files or real funds.

The Drips Wave dashboard is the source of truth for approved issues, complexity and points. A GitHub program label starts as Trivial (100 points) until a maintainer sets it in the dashboard.

## Copy this format

```markdown
**Drips Wave:** This issue is scoped for a Drips Wave contributor. Keep changes within the scope and acceptance criteria below.

## Drips Wave metadata

- Program: `Stellar Wave`
- Complexity: `Trivial` / `Medium` / `High`
- Points: `100` / `150` / `200`
- Area: `area: ...`
- The program label is on GitHub. The Drips Wave maintainer dashboard is the source of truth for the actual complexity and points. Issues added through the GitHub label start as Trivial (100 points).

## Current state

What exists on `main` today. Link files and facts. Do not rely on another open issue being merged.

## Goal

One clear result.

## Scope

- What to build or change.
- The files or modules this issue owns.
- Tests and docs to update.

## Parallel work and boundaries

- Owns: files and modules for this issue.
- Does not change: files or modules owned by other open issues.
- No blockers: list why this issue can start now. State which fixture, sample input or existing script it uses.
- Do not wait for another issue. Do not add a new dependency on an open issue.

## Acceptance criteria

- [ ] Clear, testable result.
- [ ] Tests and checks pass: add the repo commands.
- [ ] Docs updated where behavior changes.
- [ ] Testnet only. No secrets, private keys, seed values or real funds.
- [ ] No Mainnet, audit, partner or physical hardware scope.

## Out of scope

List nearby work that is not part of this issue.

## Evidence required

- PR with changed files.
- Test output.
- Public Testnet transaction hashes or a short report when the task changes a Testnet flow.
- Notes on limits and what was not tested.
```

## Rules that keep issues independent

- Do not write "after #N", "wait for #N" or "blocked by #N".
- Do not claim files another open issue owns.
- Put shared helpers in a new file or use fixture inputs instead of editing another issue's code.
- Keep each issue small enough for one pull request.
- Update an issue body if a later change creates a conflict.
