# Pilot data and license checklist

**Status:** Draft. Not legal advice. Confirm with counsel before the pilot.

## Weather data

| Source | Role | License and access | Storage | Status |
| --- | --- | --- | --- | --- |
| CHIRPS daily rainfall | Primary | To confirm | Raw snapshot and SHA-256 | Not confirmed |
| NASA POWER or approved equal | Check | To confirm | Raw response, query, and SHA-256 | Not confirmed |

Rules:

- Confirm that the license allows storage, public hashes, and pilot use.
- Store raw data with a version. Never silently change a prior snapshot.
- Do not put raw third-party data on chain. Put only a hash and the computed result.

## Farmer data

- [ ] Legal basis for processing farmer names, phone numbers, and plot coordinates.
- [ ] Consent text approved by counsel.
- [ ] Encryption keys held in KMS or a secret manager.
- [ ] Retention and deletion rule for draft farmers only.
- [ ] Access limited by organization and role.
- [ ] No farmer PII on chain, in logs, in tests, or in public pages.
- [ ] Data processing agreement with the cooperative and anchor partner.

## Off-chain evidence

- [ ] Weather snapshots kept with versioning.
- [ ] Audit log retention period agreed.
- [ ] Public disclosure package ready: rules, oracle result, payout totals.
- [ ] Incident response contact named.
