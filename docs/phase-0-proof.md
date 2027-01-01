# Phase 0: Testnet proof

Live end-to-end proof of ShambaShield on Stellar Testnet. Every transaction
below is real and verifiable on the explorer. No real money: the pool holds
a self-issued test asset (SHUSD), and payouts settle through a fake anchor
partner. No Mainnet transaction is part of this proof.

> **Archive note.** The Phase 0 proof transactions below ran on the original
> Testnet contract `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`.
> That contract remains unchanged on Testnet and the read-only proof check
> still verifies it. The live demo API now uses a fresh replacement Testnet
> contract because the original cooperative signing key was lost. Mainnet
> remains untouched and undeployed.

## Current live demo deployment (replacement contract)

Fresh Testnet-only CoverPool with new admin, cooperative, oracle, and SHUSD
test asset keys. It is wired to the live API (`https://shambashield-api.vercel.app`)
and web app (`https://shambashield.vercel.app`). All values are Testnet-only;
the admin is a single demo key, not a multisig, and the contract is not audited.

| Item | Value |
|---|---|
| Pool contract | `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW` |
| Wasm SHA-256 | `316bc1fc072790c6e562552ba9ff79011b724b5077033d2b3d3abe8250af77fb` |
| Deploy tx | `f1069fc67e4c3cc08b83e63f57bd2ad62144a6b8925cd80e0c6a742389c42913` (ledger 6555330) |
| Init tx | `fa9372af4319a094c2234fb499d355ef4da37baca4cab4963af559a89bc55084` (ledger 6555337) |
| Cooperative registration tx | `809b5600160bf4ac483a9df93d3f4434815049c38889ef72758306023b5e7946` (ledger 6555342) |
| Funding tx | `876e2100d9f5a9774204e1fa82c25dd3fef016fa29c1a392e7a25f38e8c67c7c` (ledger 6555343) |
| Pool funding | 500,000 SHUSD |
| USDC (SHUSD test SAC) | `CDJTW2K6LXY6437IMEXL4V2TUP44TAAWUWO4XI3XVIL4P5ZJ436FZ7RP` |
| SHUSD issuer | `GC2HPZD6UO7TH47UTAUEXMAPJNONFHOJFSGIVYWTRCX3JXRGGXOFKF4F` |
| Admin / capital provider / pause guardian / risk challenger | `GBQMQT25ZWFWX4B7LGG7O2KWHSSHWVSONE4KRDKX7IYG5SQ4GF6N6OXD` (single Testnet demo key) |
| Cooperative settlement wallet | `GAAWHJBW42UQ2PYRMAX3V3K3P3YSPWSEGSOSWGLV7Z7NBEURCKWSQ7M7` |
| Keeper | `GC2HPZD6UO7TH47UTAUEXMAPJNONFHOJFSGIVYWTRCX3JXRGGXOFKF4F` |
| Oracle threshold | 2-of-3 |
| Oracle signers | `766eedd94991e9769744dd108c965e7e9b0f64a644e7b415e6d1215b28dc8af6`, `aebab4dd93ebb90f3c6060a3e388e7d1947d765b930fd4570791e5d3a81cf7fd`, `c8fe73c2d94046771db4cbed6dc172e7267fdb69cddbdb973d98d271c2225fcd` |
| Challenge window | 300s (proof value; mainnet policy is 48h) |
| Next batch ID | 1 (one active batch registered) |

First live demo batch registered through the live API with the new cooperative
key: `2027 Long Rains Demo` (off-chain ID
`01a2d0b4-65a2-731a-8024-71e092cbc88f`, on-chain ID 1, grid cell
`chirps-0.05:1830:4344`, 5 farmers, 10 SHUSD payout each, 50 SHUSD liability,
season 2027-01-31 to 2027-05-31 UTC, evaluation 2027-06-15 23:59:59 UTC,
threshold 80.00mm). Register tx:
`4b62357ccc2fed585faa0e10dc75ed94625eaea382089a34b268d786707f1101`
(ledger 6555397); Merkle root:
`e0cdef746d1d92e86a6e88d56c05534461eb1a34b1f94ce90fcb7a90462c2c43`.
The batch is active and has no claims yet. The old Phase 0 proof batches were
removed from the live demo database so the fresh contract starts clean.

The full current record lives in `packages/contracts/deployments/testnet.json`.
The archived original proof record lives in
`packages/contracts/deployments/testnet-phase0-proof.json`.

## Phase 0 proof record (archived original contract)

### Deployment

| Item | Value |
|---|---|
| Pool contract | `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX` |
| Wasm SHA-256 | `316bc1fc072790c6e562552ba9ff79011b724b5077033d2b3d3abe8250af77fb` |
| Deploy tx | `74507f74efe1653d0f385682172a805c7a39d19b18bef1403f9cfbe14553853e` (ledger 6549013, 2027-01-01T01:58:48Z) |
| Init tx | `e10ab3f8fcb60b885e0a63a3bce852a3e33c003218b78f8b744884aba71cf20a` (ledger 6549014, 2027-01-01T01:58:53Z) |
| USDC (SHUSD test SAC) | `CDUG22T5JHJWWHCQHEEQGQFQHL7QVC7S2FWAZUTANRTTY7NNTWWTFZFR` |
| SHUSD issuer | `GBJWPMUIMPGXYBW3SNFXIGHXAUJAAW55EDS7K6JG3WHKBU5VYRATO4QL` |
| Pool funding | 500,000 SHUSD, tx `77b00ed4a08c50c85b876cedbd4916c408522beabecca7d6a4ae36b620490cc7` |
| Cooperative registration | `GB6SYT4ZZ5CZUYYI2RFKYBDQ2WV5LXFJD7LIZBBXGCN4EOWTJUSKZ4OI`, org ref `fe78f9d7a32cb60845657e495bdcf58db588d89f0309ee509a28d52e82e06f1b`, tx `8b25bf61e029fbf7537dbfedae459af927c4c5ee1c0c2243698cd9260d496363` |
| Admin | `GAY3DGGQCYSURL5IALOZ6W5AGZUXZDMO3QXP4L6V7L5Q4VN26QG4LR6W` (2-of-3 multisig account; thresholds low/med/high = 2/2/2) |
| Admin signers | `GAY3DGGQCYSURL5IALOZ6W5AGZUXZDMO3QXP4L6V7L5Q4VN26QG4LR6W`, `GAYCO6VV5INIQAZNVUPD4L3P75P6ANCCMDMN2BRMUIZ5NR3VYXKFFOO5`, `GC7UWD3HB5AHTEHZ2HKPQYM3VKUMW3ZJFRJWHF2JAP72BETWVY4ZPQWU` (setup tx `88a967b1b39d12b815ac37ba37d15c2c2b44f8c32f474e8a297bc7d737353043`) |
| Capital provider | `GBJWPMUIMPGXYBW3SNFXIGHXAUJAAW55EDS7K6JG3WHKBU5VYRATO4QL` |
| Pause guardian | `GCI5QUWOSHYRT3GBJCTKQ6LULVCKGEW5IFDYE36DUV3AQLBXIGE6W4EA` |
| Risk challenger | `GCHRNQLESHF7SEDAEHB2RFDBYBDI5MXCIIASFS5P6ENN5IIMWQUZVZT5` |
| Keeper | `GC2HPZD6UO7TH47UTAUEXMAPJNONFHOJFSGIVYWTRCX3JXRGGXOFKF4F` |
| Oracle threshold | 2-of-3 |
| Oracle signers | `109bc8d8231180b2c4f859941d63dd76b8fce72a9c039efa0b77ecaf9cf1731e`, `d526bde5198bdfe6c2ef11e7df82ee080231b3ea397937e7d24620d5805d68ca`, `a49301dca1e29fec98eab9add9d62e0dbf639a061040e8217a2fae90de3e9204` |
| Challenge window | 300s (proof value; mainnet policy is 48h) |
| Protocols and tools | Protocol 30 "Bell", Stellar CLI `30.0.1`, `soroban-sdk` `30.0.0` |

The archived proof record lives in
`packages/contracts/deployments/testnet-phase0-proof.json`. The original
signing secrets are no longer retained; the on-chain proof stays verifiable
read-only on Testnet. Only public keys are recorded here. All keys and assets
are Testnet-only.

## Proof batches

Two batches, one per grid cell, registered through the API and signed
with the cooperative settlement key:

| Batch | Grid cell | On-chain ID | Register tx | Merkle root |
|---|---|---|---|---|
| Phase 0 drought | `chirps-0.05:1830:4344` | 1 | `0b202f20adb7aad7d02a8bd4a452ea5a015303c0c2edebd55dac8adfc0642303` | `0cd1b3cc14a319681bb065d98c07df6f2034ee7d44ea2b2b0225c4e1e3e1241d` |
| Phase 0 normal | `chirps-0.05:1831:4344` | 2 | `86aedbb9c518b03e4388a5f29f9ac325f468d51dcd0b2e0a9459df5980c8d6a2` | `732b57753efd3dacc4a24e091430004e7e9115175df5a36b72b03dffc445e4b6` |

Season: 2027-01-01 02:14–02:15 UTC, evaluated 02:16 UTC (timezone
`Africa/Nairobi`). Threshold 80.00mm, payout 10 SHUSD per farmer, 5 farmers
per cell. Snapshots under `snapshots/weather/` are synthetic proof inputs:
40.0mm (CHIRPS) / 38.5mm (NASA-POWER) for the drought cell, 120.0mm /
118.5mm for the normal cell. Each batch has a 10 SHUSD payout and a
500,000,000 stroop liability (50 SHUSD total).

## Outcomes

- [x] Drought batch: oracle proposal tx `14ceea853c71a31e17edc60db8fcdb36a0c50116c10bbd95b063d444cffbde45`, rainfall 40.00mm below 80.00mm, challenge deadline 2027-01-01T02:24:13Z.
- [x] Normal batch: oracle proposal tx `8176f9f237c89e4ed1d636e5705c235e8e69695a54244b14d01a0a47a5a01ece`, rainfall 120.00mm above 80.00mm, challenge deadline 2027-01-01T02:24:23Z.
- [x] Drought batch: finalize tx `5ae149d0b3f3378f1bf3e18758e35d0607ba6911865c5293531d12a41953cf84`, status triggered.
- [x] Normal batch: finalize tx `383bf15575596418b61b942e10bcaa870b8b36e4172426a71fc1b02ad37ab232`, status expired.
- [x] Keeper claims: 5 claim txs on the drought batch, all confirmed.
- [x] Cash-outs: 5 fake-anchor cash-outs settled (`fake-anchor-1` to `fake-anchor-5`, all paid after the second status poll).
- [x] Reconcile: chain paid matches database paid, difference zero.

### Claims on the drought batch

Each claim paid 10 SHUSD (100,000,000 stroops) to the enrolled test wallet:

| Wallet | Claim tx | Paid at (UTC) |
|---|---|---|
| `GC7F3EFYZNNY7HOJ5ONE66QAW6V2F2GXBEQMGOCBJHCCQ2BCT5AXCAW4` | `507a7d4d4fd5c1bb36a159b4b3a2af433cab6b7f1ec5fac1b619539ece34967c` | 2027-01-01T02:25:13Z |
| `GBLICAKGQAAS5XBCQMCYGN7OL45TFH7CB3FMG32HEAZQPWJ7VP5SYIAJ` | `e73926b005fa0c4b9709d53ffb38802a314c0ce9933f151ba49af38b9d626d03` | 2027-01-01T02:25:18Z |
| `GCUUXNNKCLIGRRYRCWWUCBGDXZPSLSJB7OTBV3F277DLMGSETF6G4D2C` | `f2958111ee7d4f3ca8b4186cc6cfcdaccb1c819882c3af55984c2cecf7e101e8` | 2027-01-01T02:25:28Z |
| `GDIWEWSYDULF6TUA7GV7HEC2J5VDG2BVY2DGWKCVPWDIRMOKOGDMYD6T` | `c9544f47bd7054b1a1c8f5cfcf53eb01db51662bf4e8515d688375eb83ecc926` | 2027-01-01T02:25:33Z |
| `GBFAZUITO5C2SWTKGOY3MPBHPOQBYMDSHBIJSEY64TD5VF5MOIDDRAYG` | `4fd6183458d140c399bb46b9c97c90bc24aa0cdc50059cf27b641851e78ef3d9` | 2027-01-01T02:25:38Z |

### Daily reconciliation

Recorded by the reconcile job for 2027-01-01:

| Field | Stroops | SHUSD |
|---|---|---|
| Chain pool balance | 4,999,500,000,000 | 499,950 |
| Chain reserved liability | 0 | 0 |
| Chain paid | 500,000,000 | 50 |
| Database paid | 500,000,000 | 50 |
| Database pending | 0 | 0 |
| Difference | 0 | 0 |
| Status | `matched` | |

The normal batch expired, so its 5 enrollments paid nothing. The 5 drought
claims each paid 10 SHUSD, for 50 SHUSD total. All 5 fake-anchor cash-outs
reported `paid`. A final recheck reran the reconcile job and queried the fake
anchor for all five external IDs; all matched.

## Notes

- The contract enforces forward-only seasons (`now < season_start`), so
  historical backtesting runs in E2E with faked clocks, not on Testnet.
- The earlier live proof found and fixed real bugs: soroban-sdk encodes
  `None` as Void and `Some` as the bare value, not vecs; Merkle leaves used
  a preview batch ID while the contract verified the on-chain ID, so leaves
  now bind the off-chain batch UUID instead.
- This run caught and corrected a CHIRPS snapshot metadata mismatch: the
  2027-01-01 snapshot files used `datasetVersion` `CHIRPS-DAILY`, while the
  worker adapter requires `CHIRPS-2.0`. The files now carry the expected
  `CHIRPS-2.0` tag.
- A manual keeper run and the worker's scheduled keeper run overlapped
  during claims. A late failure write overwrote one already-confirmed claim
  row in the database. Replaying the five `claim_paid` chain events repaired
  the row before reconciliation. The claim store now refuses late
  `saveClaimSubmitted` and `recordClaimFailure` writes on confirmed claims,
  and marks only enrolled rows as exceptions. Regression test:
  `apps/worker/test/claim-store.integration.test.ts`.
- The admin account is now a 2-of-3 Stellar multisig account. Contract admin
  calls check the account's medium threshold (2), so they need two of the
  three signer keys. The setup tx is listed in the deployment table. The
  contract already used this account as admin, so no redeploy was needed.
- The live proof exercised the trigger and expiry paths and payouts. The
  challenge, dispute, and admin-resolve paths, bad oracle signatures, and
  insufficient signer failures are covered by contract and worker tests, not
  by a live Testnet run.
- Test wallets were funded Testnet accounts with SHUSD trustlines. Real
  farmer wallet onboarding was not part of the live proof. Failed claim
  retries have automated API tests.
- The local oracle signer URL must include `/sign`; the worker posts the
  signature request directly to `ORACLE_SIGNER_n_URL`.
- Testnet RPC was intermittently flaky during the proof; steps were
  retried or replayed from chain events to a confirmed result.
