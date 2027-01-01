# ShambaShield Product Requirements Document

**Status:** Draft v0.1. Product requirements. Shared Merkle helpers, fixed vectors, `CoverPool` contract logic, API, worker jobs, auth, wallet signing, and web screens are implemented and tested locally. `CoverPool` is deployed and initialized on Testnet as the Phase 0 proof deployment at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`, with two proof batches registered and resolved. The Phase 0 proof completed with 5 confirmed Testnet claims, 5 fake-anchor cash-outs, and a matched reconciliation; see `docs/phase-0-proof.md`. The contract is not audited. Mainnet is not deployed. No real-money payout has occurred.
**Product name:** ShambaShield (working name).  
**Last updated:** 2027-01-01.

## 1. Summary

ShambaShield is drought cover for smallholder farmer cooperatives. A cooperative buys cover for its members. Satellite rainfall data decides whether the season was too dry. If it was, a Stellar smart contract pays each covered farmer in USDC. A local anchor turns the USDC into mobile money.

Farmers do not fill claim forms. They do not wait for a loss adjuster. The payout rule is public and based on rainfall data.

## 2. Problem

Smallholder farmers lose income when drought hits. Traditional crop insurance is slow and costly. It needs farm visits, paper claims, and manual checks. Small policies cost too much to service. Many farmers do not have cover.

Satellite rainfall data can replace farm visits for one clear peril: drought. Stellar can move small payouts fast and at low cost. Stablecoins can hold value between the trigger and cash-out. A local anchor can turn the stablecoin into mobile money.

The missing piece is a product that links these parts with clear rules, safe money flow, and proof that farmers got paid.

## 3. Goal

Build a pilot that proves one complete loop:

1. A cooperative enrolls a group of farmers.
2. The cooperative pays a premium.
3. Weather data triggers, or does not trigger, by a public rule.
4. Covered farmers receive a payout without a claim form.
5. The anchor cashes out the payout to mobile money.
6. Every step can be checked later.

### Pilot target

- One country and one region.
- One cooperative.
- One peril: drought.
- One season.
- One stablecoin: USDC on Stellar.
- One anchor or wallet partner.
- 100 to 500 farmers.
- Small fixed payouts, for example USD 10 to USD 50 per farmer.
- One rainfall threshold per cover batch.

### Success criteria

The pilot is successful only if all of these are true:

- All enrolled farmers in a triggered batch are paid within 24 hours after the trigger is final.
- At least 95% of triggered payouts reach mobile money within 2 business days, unless the farmer or partner causes a delay.
- The sum of claims paid matches the on-chain batch liability.
- No farmer is paid twice.
- No enrolled farmer is left out because of a data or wallet error without a recorded exception.
- A farmer can learn the trigger result and payout status through the cooperative.
- The pool never pays more than its free funds and reserved liability allow.
- The contracts have an independent audit before mainnet money moves.

## 4. Who it is for

| User | What they need | What ShambaShield gives them |
| --- | --- | --- |
| Cooperative manager | Protect members, control cost, and avoid admin work | Bulk enrollment, one premium payment, clear payout reports |
| Cooperative field agent | Register farmers in minutes, often on a phone or tablet | Simple form, CSV import, duplicate checks, offline-tolerant flow |
| Smallholder farmer | Fast help after drought without paperwork | Automatic payout, simple explanation, mobile-money cash-out |
| Risk partner (licensed insurer, MGA, or donor) | Control risk, see reserve, and prove impact | Funded pool, public rules, liability view, audit exports |
| ShambaShield operations | Run the pilot and fix exceptions | Exception queue, job status, reconciliation, manual review with controls |
| Oracle operator | Supply trusted weather data | Fixed data format, snapshot hashes, signing rules |
| Anchor or wallet partner | Pay out to mobile money and meet rules | Payout list, status tracking, no private keys held by ShambaShield |
| Auditor or regulator | Check that rules were followed | Read-only access, public chain records, data snapshots, audit log |

### Primary buyer

The cooperative, an agricultural aggregator, a microfinance partner, or an NGO that works with a cooperative.

### Primary beneficiary

The smallholder farmer. In the first pilot, the cooperative pays the premium. Farmers do not need a smartphone to receive a payout, but the wallet or anchor partner must support the farmer's cash-out method.

### Important role split

ShambaShield is a software platform. It is not the insurer in the first pilot. A licensed insurer, MGA, or a donor-funded pilot sponsor carries the risk and approves the cover wording. Legal counsel in the pilot country must confirm the structure before real money is collected.

## 5. What the product must do

### 5.1 Cooperative onboarding

- ShambaShield staff creates a cooperative account.
- The cooperative has one or more staff users with roles.
- Staff accounts use invite-only email sign-in.
- The cooperative records its legal name, country, region, contact details, and settlement wallet.
- The cooperative accepts the pilot agreement and the cover rules.

### 5.2 Farmer enrollment

A field agent can add farmers one by one or by CSV.

Minimum data for each farmer:

- Full name.
- Phone number in international format.
- Cooperative member reference.
- Primary plot latitude and longitude.
- Consent record: version, language, who captured it, and when.
- Payout wallet address.
- Wallet or anchor provider.

The system must:

- Map the plot to a rainfall grid cell.
- Reject missing or invalid plot coordinates.
- Warn on likely duplicates by member reference, phone number, or payout address.
- Keep the payout address used at enrollment in the batch record. A later wallet change does not change an active batch.
- Never put name, phone number, or exact plot location on chain.

### 5.3 Cover batch creation

A cover batch is one group of farmers in one rainfall grid cell with one set of rules. A batch has:

- Cooperative.
- Season name.
- Grid cell.
- Season start date and season end date.
- Data evaluation date.
- Rainfall threshold.
- Fixed payout per covered farmer.
- Premium.
- Total liability.
- Approved payout list.

The system must:

- Validate that the season dates are in the future before the batch starts.
- Validate that every farmer is in the selected grid cell.
- Build a payout list with one leaf per farmer.
- Create a Merkle root from the payout list.
- Check that the pool has enough free funds for the total liability.
- Collect the premium.
- Register the batch on chain.
- Show the cooperative the exact rules and total cost before they sign.

### 5.4 Premium and pool

- The cooperative pays the premium in USDC on Stellar.
- A risk partner deposits reserve capital in USDC on Stellar.
- The contract holds the funds.
- The batch liability is reserved when the batch is created.
- Reserved funds cannot be withdrawn while the batch is active or while claims are open.
- If the batch does not trigger, the liability is released after the batch expires.
- If the batch triggers, claims are paid from the reserved liability.
- ShambaShield must not hold cooperative or farmer funds in its own accounts.

### 5.5 Weather data and trigger

The pilot uses one clear drought rule per batch.

**Default rule:** the total rainfall in the batch grid cell from season start through season end is less than the batch threshold.

- Dates and thresholds are stored in integer units. Rainfall is stored as hundredths of a millimeter.
- A season is triggered only when observed rainfall is strictly below the threshold. Equal to the threshold is not a trigger.
- The primary data source is CHIRPS daily rainfall.
- An independent source, ERA5-Land or another approved source, is checked before a trigger is proposed.
- The oracle records the exact data snapshot hash.
- The oracle proposes the result on chain.
- A 48-hour challenge window follows the proposal.
- If no valid challenge is made, the batch is finalized as triggered or expired.
- If a valid challenge is made, the admin multisig resolves the batch using published evidence.
- If no valid observation is proposed before the fallback deadline, the admin multisig may resolve the batch using published evidence.
- A farmer payout amount is fixed for the batch. There are no partial payout tiers in v1.

The rule must be written in plain language and shown to the cooperative before enrollment.

### 5.6 Payout

When a batch is finalized as triggered:

- Each enrolled farmer in the batch becomes eligible for the fixed payout.
- A keeper submits claims using a Merkle proof. The keeper pays the network fee.
- The claim sends USDC directly from the contract to the farmer's payout address.
- Anyone can submit a valid claim. No one can change the payout address or amount.
- A farmer can claim only once.
- Claims do not expire in v1. Unclaimed funds stay reserved.
- If a claim fails, the system records the reason and retries when safe.
- The system does not mark a payout as complete merely because a transaction was submitted. It waits for final on-chain confirmation.

### 5.7 Cash-out

- The pilot uses one anchor or wallet partner that supports a Stellar wallet and mobile-money cash-out.
- The platform stores only the public Stellar address and provider reference. It does not store private keys.
- After an on-chain payout is confirmed, the worker creates a cash-out request with the partner.
- The partner handles identity checks, signing, local currency conversion, and mobile-money payout.
- The system tracks cash-out status: pending, paid, failed, or reversed.
- A failed cash-out goes to the operations exception queue. It is not hidden.
- A farmer using a self-custody wallet can cash out on their own after the on-chain payout. Direct self-custody cash-out is not part of the v1 pilot flow.

### 5.8 Dashboards and records

The product needs three views:

**Cooperative view**

- Farmer list and enrollment status.
- Batch rules, premium, liability, and payout list.
- Trigger result and weather evidence.
- Claim and cash-out status for each farmer.
- Export of payout records.

**Operations view**

- All batches and their states.
- Weather data jobs and oracle proposals.
- Claim failures and anchor failures.
- Pool balance, reserved liability, and free capacity.
- Reconciliation status.
- Manual resolution screen with required evidence.

**Public view**

- Pool balance and reserved liability at aggregate level.
- Active and completed batch count.
- Trigger rule, grid cell, season dates, and result for each batch.
- Aggregate payouts.
- No farmer names, phone numbers, or exact plot locations.

### 5.9 Exceptions and disputes

- A cooperative or risk partner can challenge a proposed trigger before the challenge window ends.
- The admin multisig resolves the dispute and publishes the outcome and evidence hash.
- Operations can fix bad enrollment data only before the batch is submitted on chain.
- After submission, the payout list cannot be edited. A wrong payout address needs a new wallet-change process outside the active batch.
- The system records every manual action with actor, time, reason, and evidence.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-01 | Invite-only staff and cooperative accounts with roles | Must |
| FR-02 | Create and edit cooperative profile | Must |
| FR-03 | Add a farmer with consent and payout address | Must |
| FR-04 | Import farmers by CSV with validation and duplicate warnings | Must |
| FR-05 | Map coordinates to a rainfall grid cell | Must |
| FR-06 | Build a cover batch and preview rules | Must |
| FR-07 | Create a Merkle root and store proofs | Must |
| FR-08 | Check pool free capacity before batch creation | Must |
| FR-09 | Collect premium in USDC on Stellar | Must |
| FR-10 | Register batch on chain from a signed cooperative transaction | Must |
| FR-11 | Fetch and store weather snapshots with hashes | Must |
| FR-12 | Propose a signed trigger observation | Must |
| FR-13 | Support a 48-hour challenge window | Must |
| FR-14 | Finalize a batch as triggered or expired | Must |
| FR-15 | Resolve a dispute or missing observation by admin multisig | Must |
| FR-16 | Submit claim transactions with Merkle proofs | Must |
| FR-17 | Track confirmed payouts and cash-out status | Must |
| FR-18 | Show cooperative, operations, and public views | Must |
| FR-19 | Export batch and payout records | Must |
| FR-20 | Reconcile on-chain state with database state | Must |
| FR-21 | Direct farmer SMS or app notifications | Later |
| FR-22 | Multiple perils, tiers, and variable payouts | Later |
| FR-23 | Multi-country and multi-currency support | Later |
| FR-24 | Self-custody farmer wallets | Later |
| FR-25 | Dynamic pricing or actuarial model | Not in v1 |

## 7. Non-functional requirements

### Security

- No private keys or secrets in the repository.
- The platform does not hold cooperative, risk-pool, or farmer private keys.
- Admin and dispute resolution use a Stellar multisig account.
- Oracle observations need at least two of three independent signer approvals.
- Contract claims use a Merkle proof and a one-time claim marker.
- Pause controls can stop new enrollments. They cannot block finalization or valid claims.
- Every money-moving action has an idempotency key and an audit record.

### Privacy and data protection

- Collect only the data needed for enrollment and payout.
- Keep names, phone numbers, and exact plot locations off chain.
- Encrypt phone numbers at rest and redact them in logs.
- Keep consent records for the pilot period and the local retention period.
- Give farmers a way to ask the cooperative about their data.
- Follow the pilot country's data protection law and the partner's rules.

### Reliability

- A worker restart must not create a double payout.
- Chain sync must be resumable from the last ledger cursor.
- Failed jobs retry with a cap and then go to the exception queue.
- The public dashboard must show last sync time and data status.
- Reconciliation runs at least once per hour during active payout periods.

### Usability

- A field agent can enroll one farmer in under 3 minutes on a phone or tablet.
- A cooperative manager can see why a batch did or did not trigger without reading code.
- All amounts show USDC and the expected local currency amount when available.
- Errors use plain language and say what to do next.

### Performance

- API requests for normal records return in under 1 second at pilot scale.
- Dashboard pages load in under 3 seconds on a normal mobile connection.
- Weather evaluation finishes within 24 hours after the evaluation date.
- All valid claims are submitted within 24 hours after finalization, at pilot scale.

### Auditability

- Raw weather snapshots and their hashes are retained.
- Every batch has an immutable on-chain record.
- Every manual resolution has evidence and a public reason code.
- The system can rebuild the payout list and Merkle proof for any batch.

## 8. Out of scope for v1

- Flood, heat, hail, livestock, or price cover.
- Partial payout tiers or area-based payouts.
- Multiple plots per farmer.
- Direct-to-farmer signup without a cooperative.
- Lending, credit scoring, or savings products.
- A native token, DAO, or governance system.
- Cross-chain transfers.
- More than one stablecoin.
- Hardware devices.
- Real-time or mid-season payouts.
- Custom wallet or custody software.
- AI-based crop or yield prediction.
- A native mobile app.
- Automated premium pricing.
- Direct SMS to farmers.

## 9. Release plan

### Phase 0: Testnet proof

- Deploy contracts on Stellar Testnet.
- Enroll sample farmers in one grid cell.
- Use a historical season to show trigger and no-trigger cases.
- Run claims and track fake cash-out status.
- Publish the rule page and evidence page.
- No real money.

### Phase 1: Mainnet pilot

Entry gates:

- Signed partner agreement with a licensed insurer or donor pilot sponsor.
- Legal review in the pilot country.
- Data license or approval for the rainfall sources.
- Independent smart contract audit.
- Multisig key holders named and tested.
- Oracle signers named and tested.
- One anchor or wallet partner with a tested sandbox.
- Incident and manual resolution runbook.

Pilot limits:

- One region and one season.
- One cooperative.
- A capped pool amount approved by the risk partner.
- Fixed payout per farmer.
- Real USDC only on Stellar Mainnet.
- Weekly reconciliation and public reporting.

### Phase 2: Expansion

Only after a clean pilot:

- Add more cooperatives and grid cells.
- Add payout tiers.
- Add more perils.
- Add more languages.
- Add direct farmer notifications.

## 10. Hard questions

These questions are part of the product. The team must answer them again at each phase. Do not treat this list as closed.

### 10.1 What would break?

- **Rainfall data fails or arrives late.** The trigger cannot be proposed. Farmers wait. The fallback process must resolve the batch with evidence.
- **Data sources disagree.** CHIRPS and the independent source may give different results near the threshold. The system must escalate instead of guessing.
- **A preliminary data revision flips the result.** The rule must lock one snapshot and one evaluation date before enrollment.
- **The oracle keys are lost or stolen.** A wrong result could trigger or block payouts. Use three signers, two approvals, separate custody, and a public challenge window.
- **The anchor cannot cash out.** Mobile-money limits, liquidity, identity checks, or outages can stop the last mile. Keep a failed cash-out queue and a second partner path for the pilot.
- **The pool is underfunded.** A severe, correlated drought can hit all farmers in one grid cell at once. The pool must reserve full liability, and the risk partner must set a hard cap.
- **A wallet address is wrong.** On-chain claims pay the enrolled address. A wrong address can send money to the wrong person. Verify the address at enrollment and show it to the farmer or agent.
- **The contract has a bug.** A bug in Merkle proof checks, token transfer, or accounting can block or drain funds. Use an audit, property tests, and a capped pilot.
- **The admin multisig is compromised or unavailable.** Dispute resolution can stop. Use independent key holders, a tested recovery plan, and a public evidence trail.
- **The cooperative's CSV is bad.** Duplicate farmers, wrong grid cells, or missing consent can create invalid cover. Validate before submission and keep a preview step.
- **Stellar RPC or the network is down.** Batch creation, finalization, or claims stall. Retry safely and show the last synced state to users.
- **The stablecoin is frozen or depegs.** USDC can be frozen by the issuer, and its value can move from USD. Disclose this risk and avoid holding local operating funds in the pool.
- **Regulators stop the pilot.** The structure may be treated as insurance. Get legal sign-off before taking premiums and keep a stop plan.
- **Farmers do not trust the product.** A payout rule that does not match their experience feels unfair. Explain basis risk before enrollment and publish actual results.

### 10.2 What edge cases are we missing?

- Rainfall is exactly equal to the threshold. Rule: no trigger.
- One day of the season has missing data. Rule: do not finalize automatically. Send to review.
- Season crosses a year boundary or leap day. Store exact UTC timestamps and the local date rule.
- Farm sits on a grid-cell border. Use one documented cell rule, not a cluster of cells.
- Farmer has two plots in different cells. V1 enrolls one primary plot only.
- Farmer joins after the season starts. Rule: no new enrollment in an active batch.
- Farmer leaves the cooperative mid-season. Decide before pilot: premium refund or cover stays. Default: cover stays.
- Duplicate farmer, shared phone, or shared wallet. Block shared payout addresses in one batch. Validate duplicates before submission.
- Farmer changes phone or wallet. Active batch pays the enrolled address. Show a warning and record the change request.
- Farmer has no smartphone. The agent and anchor handle onboarding. The payout goes to the wallet linked to the registered phone.
- Payout address is a contract or smart-account address. V1 accepts Stellar account addresses only.
- Payout address is frozen or cannot receive USDC. Claim fails or funds arrive but cash-out fails. Handle both as separate exceptions.
- Batch has zero farmers or zero payout. Reject before submission.
- Premium is paid but batch registration fails. Refund or retry with a recorded link between payment and batch.
- Multiple batches overlap for one farmer in one season. Reject overlap by default.
- Two valid oracle observations for one batch. Contract accepts only one proposal.
- Challenge arrives one second before or after the deadline. Use ledger time and a clear boundary. Late challenges go to the manual process, not automatic finalization.
- Finalize is called twice. The second call must fail or be a no-op with no extra payment.
- A claim proof is malformed, too long, or repeated. Reject. Mark only a valid claim.
- Keeper runs out of XLM for fees. Claims wait. Alert operations and allow another keeper to submit.
- A payout succeeds on chain but the database write fails. Chain sync must recover it from events.
- A cash-out is reversed after mobile-money payment. Keep a reversal status and do not reuse the claim.
- Admin replaces an oracle signer mid-season. Rotate keys between batches. Never silently change a signer for an active proposal.
- Manual resolution is needed but evidence is missing. Do not resolve. Keep the batch open and escalate.
- The contract is upgraded or replaced. V1 does not upgrade. A new season uses a new deployment.

### 10.3 What is overengineered?

Do not build these in v1:

- A native token, DAO, staking, or governance.
- Multi-chain support or bridges.
- A custom wallet, key custody service, or recovery product.
- Multiple stablecoins or automatic currency conversion inside the contract.
- A dynamic actuarial pricing engine.
- Multi-peril cover or mid-season payouts.
- Partial payout tiers before one simple trigger works.
- An AI model for yield, drought, or fraud.
- A native mobile app.
- Real-time weather streaming.
- Microservices, Kubernetes, or a separate event bus.
- A full insurance claims management system.
- On-chain identity, PII, or credit scores.
- A custom blockchain indexer when Stellar RPC events are enough.
- A complex dispute court before the basic challenge window is tested.
- Fancy dashboards before the payout loop is correct.

Things that are not overengineering, because money and trust depend on them:

- Integer money units and decimal tests.
- Merkle proofs and one-time claim markers.
- A public challenge window.
- A multisig for admin and dispute resolution.
- Raw weather snapshots with hashes.
- Idempotent jobs and reconciliation.
- An independent audit before real funds.

## 11. Open decisions before the pilot

1. Pilot country, region, and legal structure.
2. Risk carrier or donor sponsor.
3. One cooperative partner and its data rules.
4. Primary and independent weather data sources. Confirm license and latency.
5. Named oracle signer organizations.
6. Anchor or wallet partner and cash-out limits.
7. Premium, payout amount, threshold, season dates, and pool cap.
8. Farmer consent text and local-language explanation.
9. Dispute evidence standard and response time.
10. Independent audit firm and audit scope.

## 12. Delivery baseline and pinned Stellar versions

Target network protocol: Protocol 30 "Bell".

| Tool | Pinned version |
| --- | --- |
| Stellar network protocol | Protocol 30 "Bell" |
| Stellar CLI | `30.0.1` |
| Soroban Rust SDK (`soroban-sdk`) | `30.0.0` |
| Stellar JavaScript SDK (`@stellar/stellar-sdk`) | `17.4.0` |
| Node.js | `24.22.1` (minimum `22.12`) |
| pnpm | `12.31.0` |
| Rust toolchain | `1.101.0` |

Versions follow the Stellar Hacks: Full Orbit Resources page (December 2026). Change these versions in one commit and update the lockfiles and CI at the same time.
