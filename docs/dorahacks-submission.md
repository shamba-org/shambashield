# DoraHacks BUIDL submission draft

Only the DoraHacks account owner can create or update the BUIDL. Submit it
before the deadline: 2027-01-01 17:00 UTC (check the deadline in your timezone).
Copy the fields below into the ShambaShield BUIDL. Update any field if the
final repo changes.

## Name

ShambaShield

## Tagline

Satellite-triggered drought payouts for smallholder farmer cooperatives on Stellar.

## Links

- Repository: https://github.com/shamba-org/shambashield
- Proof record: https://github.com/shamba-org/shambashield/blob/main/docs/phase-0-proof.md
- Current live demo contract (Testnet): https://stellar.expert/explorer/testnet/contract/CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW
- Archived Phase 0 proof contract (Testnet): https://stellar.expert/explorer/testnet/contract/CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX
- Deploy tx: https://stellar.expert/explorer/testnet/tx/74507f74efe1653d0f385682172a805c7a39d19b18bef1403f9cfbe14553853e
- Drought batch finalize tx: https://stellar.expert/explorer/testnet/tx/5ae149d0b3f3378f1bf3e18758e35d0607ba6911865c5293531d12a41953cf84
- Normal batch finalize tx: https://stellar.expert/explorer/testnet/tx/383bf15575596418b61b942e10bcaa870b8b36e4172426a71fc1b02ad37ab232
- Public transparency screenshot: https://github.com/shamba-org/shambashield/blob/main/docs/screenshots/public-transparency.png
- Drought batch screenshot: https://github.com/shamba-org/shambashield/blob/main/docs/screenshots/public-drought-batch.png

## Short description

ShambaShield uses satellite rainfall data to trigger drought payouts to
smallholder farmer cooperatives on Stellar. Cooperatives enroll members in one
batch and pay one premium. A Soroban contract holds the pool and pays each
farmer when rainfall is below the agreed threshold. Farmers do not fill claim
forms.

## Full description

Smallholder farmers lose income when a season is too dry. Slow claim forms and
manual loss checks delay help, and many farmers have no paper proof of loss.

ShambaShield is drought cover for farmer cooperatives. A cooperative enrolls its
members in one cover batch and pays one premium. CHIRPS daily rainfall and an
independent NASA-POWER check feed the oracle. Two of three oracle signers
approve one observation, and a public challenge window runs before the result is
final. The Soroban `CoverPool` contract checks the Merkle payout list and pays
each covered Stellar account in USDC. An anchor partner turns USDC into mobile
money.

The first pilot targets one country, one region, one cooperative, one season,
one peril (drought), and 100 to 500 farmers.

## What works today

- `CoverPool` Soroban contract with pool accounting, premium funding, oracle
  proposals, challenge and resolve paths, Merkle claims, and pause controls.
- Fastify API with invite-code sign-in, farmer CSV import, draft batches,
  wallet-signed batch registration, and public transparency routes.
- Worker jobs for weather snapshots, oracle signing, finalize, chain sync,
  claims, cash-out through an HTTP anchor adapter, reconciliation, and alerts.
- Next.js web app for cooperatives, operations, and public batch records.
- Live demo on a fresh Testnet-only replacement contract
  `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW`: new admin,
  cooperative, oracle, and test SHUSD keys; 500,000 test SHUSD funded; one
  active batch (`2027 Long Rains Demo`) registered through the live API with
  5 farmers and 50 SHUSD liability.
- Completed Phase 0 proof on Stellar Testnet (archived original contract
  `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`):
  - Drought batch 1 triggered and paid 5 confirmed claims (10 test SHUSD each).
  - Normal batch 2 expired and paid 0.
  - 5 fake-anchor cash-outs reported paid; daily reconciliation matched with
    difference 0.
  - Admin account is a 2-of-3 Stellar multisig (thresholds 2/2/2).

## How judges can verify

Read `docs/phase-0-proof.md` for every transaction hash. Then run:

```bash
pnpm install --frozen-lockfile
pnpm verify:proof
```

The script checks all 16 archived Phase 0 proof transactions on Testnet and
reads the original contract to confirm the pool balance, both batch outcomes,
and the admin multisig. It needs no keys, no database, and no local services.

## Stellar integration

- Stellar Testnet, Protocol 30 "Bell", Stellar CLI `30.0.1`, `soroban-sdk` `30.0.0`.
- Soroban smart contract for the pool, rules, and payouts.
- Stellar Asset Contract (SAC) for the test SHUSD payout asset.
- Stellar multisig for the admin account.
- Ed25519 oracle signatures checked by the contract.
- USDC is the intended Mainnet payout asset; the Testnet proof uses test SHUSD.

## Honest limits

- Contract is not independently audited.
- Testnet proof uses synthetic weather snapshots, test-only keys, test SHUSD, and
  a fake anchor partner. It does not show a real anchor or mobile-money payout.
- Challenge, dispute, and admin-resolve paths, bad oracle signatures, and
  insufficient signer failures have automated tests, not a live Testnet run.
- Real farmer wallet onboarding and trustline setup are not part of the live
  proof.
- Mainnet is not deployed. No real farmer data or real money is used.
- The web submission flow has not been run live against Testnet yet.

## Demo video

No demo video is recorded. The repository README and `docs/phase-0-proof.md`
provide explorer links and a one-command proof check for judges.
