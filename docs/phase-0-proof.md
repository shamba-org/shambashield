# Phase 0: Testnet proof

Live end-to-end proof of ShambaShield on Stellar Testnet. Every transaction
below is real and verifiable on the explorer. No real money: the pool holds
a self-issued test asset, and payouts settle through a fake anchor partner.

## Deployment

| Item | Value |
|---|---|
| Pool contract | `CBE6XQCO5YRXYM5BR3OMDVSDCXNHES5L7LWPJ6SFYZ763TZERNBDKXRU` |
| Wasm SHA-256 | `598c551cd7add7f1e8a30e07d98423343d391bdda14846d38008dc7a90a594c1` |
| Init tx | `bd6c739c32583c6f12139b6e8a119f2ad8e317a3360c6078a803750e5292ab54` |
| USDC (SHUSD test SAC) | `CB4KQJX2VR6CWE4AMW5DQGNW7SKHOLQN7ZP6S2RN5Y3QRPV3ITNSKQGJ` |
| SHUSD issuer | `GBRQNP7DNOC7MCW6YGECCNEOXSC3O5RWZVXCXMIEUDXLOYJQO6FGHWXF` |
| Pool funding | 500,000 SHUSD, tx `24ac2db5cc18135639479a5d10d8e60fb060c188d0a8744bc52e109d16236622` |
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
| Phase 0 drought | `chirps-0.05:1830:4344` | 2 | `8e177f36cfe270a089dd7fdaaf4d46d4acbddfb47b89244e41e05b34d69b` |
| Phase 0 normal | `chirps-0.05:1831:4344` | 3 | `3d336aca326de747e7972cf226a063b3c098a90a64b3e6edc8acd5ae0ed6` |

Season: 2026-12-31 16:54–16:59 UTC, evaluated 17:04 UTC. Threshold 80.00mm,
payout 10 SHUSD per farmer, 5 farmers per cell. Snapshots under
`snapshots/weather/` are synthetic proof inputs: 0.50mm for the drought
cell, 95.00mm for the normal cell, identical on both sources.

## Outcomes

_Filled in as the live flow completes._

- [x] Drought batch: oracle proposal tx `6a62c671c1864a6e7ea0d2e2906756dd0e4ad529d91fcbf54d4a8239e2ebfc0c` (rainfall 0.50mm), challenge deadline synced.
- [x] Normal batch: oracle proposal tx `5facf1d34b4533fc5d3fb1c7d7bcbf3ce530db4137c7f6ed17a37241f7b449a4` (rainfall 95.00mm).
- [x] Drought batch: finalize tx `25ea79453df185c1f2b4f323797f3f4d22a4542366671308a05bce672656f93f`, status triggered.
- [x] Normal batch: finalize tx `ecd9e1dedd2e7ddd51a676d7860bd3c6d062fc9dc57a053fb2ac64b4bf0b861a`, status expired.
- [ ] Keeper claims: 5 claim txs on the drought batch.
- [ ] Cash-outs: 5 fake-anchor cash-outs settled.
- [ ] Reconcile: chain paid matches database paid.

## Notes

- The contract enforces forward-only seasons (`now < season_start`), so
  historical backtesting runs in E2E with faked clocks, not on Testnet.
- The live proof found and fixed a real decoder bug: soroban-sdk encodes
  `None` as Void and `Some` as the bare value, not vecs.
- Testnet RPC was flaky during the proof (intermittent `fetch failed`
  reads); every step retried to a confirmed result.
