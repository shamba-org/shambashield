# Security Policy

## Supported versions

Only the `main` branch and the current Stellar Testnet deployments receive fixes. This project is not audited and has no Mainnet deployment. Test assets have no real value.

## Scope

**In scope:**

- Contract logic, access control, payout or reserve rules, and lease, token or state bugs.
- Signature checks, oracle domain binding, replay protection, challenge and settlement logic.
- Secret or seed handling, server auth or API write paths, and dependency vulnerabilities in this repository.
- Web app issues that could affect testnet funds or user data.

**Out of scope:**

- Missing features listed as future work or scoped issues, including audit readiness, licensed insurance partner work, Mainnet, physical hardware and tests that need real funds.
- Known testnet-only limits such as read-only demo sessions, fake anchor, seeded proof data, test keys, simulator-only device behavior and the lack of physical hardware tests.
- Social engineering, denial of service from traffic volume, or third-party hosting and dependency issues without a repository-specific impact.
- Reports that include real user data, private keys or secrets.
- Do not test against accounts, keys or data you do not own. Use Stellar Testnet only.

## Reporting a vulnerability

Do not open a public GitHub issue for a security problem.

1. Go to the **Security** tab of this repository.
2. Click **Report a vulnerability**. This opens GitHub private vulnerability reporting.
3. Describe the affected repository, commit or deployment, impact, steps to reproduce, and a proof of concept with testnet-only data.
4. Do not include private keys, seeds, `.env` values, real user data or other secrets. Redact tokens and addresses where possible.

If the private report form is not available, contact the shamba-org maintainers through GitHub and ask for a private channel before you share details.

## What to expect

- We aim to acknowledge a report within 3 business days.
- We aim to send an initial assessment within 7 business days.
- We will agree on a disclosure plan with you. We do not have a bug bounty.
- We may credit you in the advisory if you want credit.
- Please give us time to fix the issue before public disclosure.
