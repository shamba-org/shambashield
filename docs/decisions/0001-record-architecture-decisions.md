# ADR 0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

ShambaShield moves money for drought payouts. Choices about custody, trigger math, data, and the contract are hard to change after a season starts.

## Decision

Record each decision that changes money, custody, data, or contract rules in this folder. Use one short Markdown file per decision.

Each record needs:

- Status: proposed, accepted, or replaced.
- Date.
- Context: the problem and limits.
- Decision: what we chose.
- Consequences: what becomes easier and what becomes harder.
- Alternatives: what we rejected.

## Initial decisions to record next

1. One public monorepo for the hackathon and pilot.
2. One immutable `CoverPool` contract per season and asset.
3. Integer USDC stroops and `mm_x100` rainfall units.
4. Three oracle signers with a threshold of two and a 48-hour challenge window.
5. Pin the Stellar Hacks: Full Orbit toolchain versions in one place.
