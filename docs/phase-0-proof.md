# Phase 0: Testnet proof

Live end-to-end proof of ShambaShield on Stellar Testnet. Every transaction
below is real and verifiable on the explorer. No real money: the pool holds
a self-issued test asset, and payouts settle through a fake anchor partner.

## Deployment

| Item | Value |
|---|---|
| Pool contract | `CB5PUJRJ7SHLA3HU5UI6K3G2CRS62EY6HSRYYIFT4BUKYIG7PV2WJQ4Z` |
| Wasm SHA-256 | `316bc1fc072790c6e562552ba9ff79011b724b5077033d2b3d3abe8250af77fb` |
| Deploy tx | `a68372282e9dcde0d30746b9603a56907899168aeff55ce80f57bbdb8e8e0492` |
| Init tx | `34ee447de886546a791d3a3fafada02ae496af7716151d3dc591df77820a3362` |
| USDC (SHUSD test SAC) | `CB4KQJX2VR6CWE4AMW5DQGNW7SKHOLQN7ZP6S2RN5Y3QRPV3ITNSKQGJ` |
| SHUSD issuer | `GBRQNP7DNOC7MCW6YGECCNEOXSC3O5RWZVXCXMIEUDXLOYJQO6FGHWXF` |
| Pool funding | 500,000 SHUSD, tx `5c889b7e3cd23a883b9834b134f79d9a180d3ecad3ff0a485b524c85903b8f56` |
| Admin | `GB5Z2IZU5WMTRIX3YMD6HX656WHKRQY2KZDOKFPMNJ7LEE75PRFIDMLL` |
| Capital provider | `GBRQNP7DNOC7MCW6YGECCNEOXSC3O5RWZVXCXMIEUDXLOYJQO6FGHWXF` |
| Pause guardian | `GAOR7DZX6ATT3WKUE4X7ACAXEMSHNHQ6B62DWPPE5YAIJLRIDJGGL7SK` |
| Risk challenger | `GDYXTB7K4RP3PGWZGG6ZUI764ZA53AFENGNLJMBHRT5NSYAFSUPB37LK` (operator wallet) |
| Keeper | `GCS4SEWLPNKPVBBSNF5NFWXPORUDN75QU2AR23J5LW2S2IGVZLNZ5OXV` |
| Oracle threshold | 2-of-3 |
| Challenge window | 300s (proof value; mainnet policy is 48h) |

The full record lives in `packages/contracts/deployments/testnet.json`.
Secrets stay in the Stellar identity store on the deploy machine
(`shamba-admin`, `shamba-capital`, `shamba-guardian`, `shamba-keeper`,
`shamba-oracle-1/2/3`); only public keys are recorded here.

## Proof batches

Two batches, one per grid cell, registered through the API and signed
with the cooperative settlement key:

| Batch | Grid cell | On-chain ID | Register tx |
|---|---|---|---|
| Phase 0 drought | `chirps-0.05:1830:4344` | 1 | `ea56f9480048e6a975ed30546031f79b0ce8235bae7c81be3229ebbfbac8b581` |
| Phase 0 normal | `chirps-0.05:1831:4344` | 2 | `33ef08c1de2b6016dfed37e75a535775175dae2db90bf56cf71f1c8fc4131834` |

Season: 2027-01-01 01:39–01:44 UTC, evaluated 01:49 UTC. Threshold 80.00mm,
payout 10 SHUSD per farmer, 5 farmers per cell. Snapshots under
`snapshots/weather/` are synthetic proof inputs: 40.0mm (CHIRPS) /
38.5mm (NASA-POWER) for the drought cell, 120.0mm / 118.5mm for the
normal cell.

## Outcomes

_Filled in as the live flow completes._

- [ ] Drought batch: oracle proposal tx, rainfall below 80.00mm.
- [ ] Normal batch: oracle proposal tx, rainfall above 80.00mm.
- [ ] Drought batch: finalize tx, status triggered.
- [ ] Normal batch: finalize tx, status expired.
- [ ] Keeper claims: 5 claim txs on the drought batch.
- [ ] Cash-outs: 5 fake-anchor cash-outs settled.
- [ ] Reconcile: chain paid matches database paid.

## Notes

- The contract enforces forward-only seasons (`now < season_start`), so
  historical backtesting runs in E2E with faked clocks, not on Testnet.
- The live proof found and fixed real bugs: soroban-sdk encodes `None`
  as Void and `Some` as the bare value, not vecs; Merkle leaves used a
  preview batch ID while the contract verified the on-chain ID, so
  leaves now bind the off-chain batch UUID instead.
- Testnet RPC was flaky during the proof (intermittent `fetch failed`
  reads); every step retried to a confirmed result.
