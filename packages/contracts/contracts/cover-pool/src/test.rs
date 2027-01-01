//! Unit tests for CoverPool helpers, accounting, auth, Merkle proofs, and
//! oracle checks.

use crate::errors::Error;
use crate::events::*;
use crate::merkle::{hash_leaf, hash_node, verify_proof};
use crate::oracle::observation_payload;
use crate::pool::{covers_liability, free_capital, is_triggered, liability};
use crate::types::{
    Batch, BatchStatus, Config, DataKey, OracleSignature, CHALLENGE_WINDOW_SECS,
    MANUAL_FALLBACK_GRACE_SECS, MAX_BATCH_SIZE, MAX_CHALLENGE_WINDOW_SECS,
    MIN_CHALLENGE_WINDOW_SECS, ORACLE_THRESHOLD,
};
use crate::{validate_config, CoverPool, CoverPoolClient};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::testutils::{Address as _, Events as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{contract, contractimpl, xdr, Address, BytesN, Env, Event, InvokeError, Vec};
use std::rc::Rc;

#[contract]
pub struct MockToken;

#[contractimpl]
impl MockToken {
    pub fn decimals(_env: Env) -> u32 {
        6
    }
}

const ADMIN_ADDR: &str = "GDFJHLAXAUMHA4OWPOB4P7YO72AQR2HMIUYFOXLXE2DZGM633K7HZDQP";
const CAPITAL_ADDR: &str = "GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN";
const PAUSE_ADDR: &str = "GCFIOX77D2ZYIUKXPLGVV7XEAVCWK2G5PSE6BEEGHICVPPD26SPRPPVB";
const RISK_ADDR: &str = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57";
const COOP_ADDR: &str = "GAJZR5RMNUNEK7CRXJVEWXZ5XUXWT7FJGILCDDOITF7EC26RPWJ4UVOE";
const WALLET_A_ADDR: &str = "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR";
const WALLET_B_ADDR: &str = "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U";
const WALLET_C_ADDR: &str = "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG";

const SEASON_START_TS: u64 = 100;
const SEASON_END_TS: u64 = 200;
const EVALUATION_TS: u64 = 300;
const THRESHOLD_MM_X100: u32 = 10_000;
const PAYOUT_AMOUNT: i128 = 250_000_000;
const ENROLLMENT_COUNT: u32 = 3;
const PREMIUM: i128 = 10_000_000;
const LIABILITY: i128 = PAYOUT_AMOUNT * ENROLLMENT_COUNT as i128;
const INITIAL_CAPITAL: i128 = 4_000_000_000;

struct Setup {
    env: Env,
    contract_id: Address,
    token: Address,
    capital_provider: Address,
    risk_challenger: Address,
    cooperative: Address,
    wallets: [Address; 3],
    signers: [SigningKey; 3],
    org_ref: BytesN<32>,
    grid_ref: BytesN<32>,
}

struct ThreeLeafTree {
    root: BytesN<32>,
    proofs: [Vec<BytesN<32>>; 3],
}

fn addr(env: &Env, strkey: &str) -> Address {
    Address::from_str(env, strkey)
}

fn default_signing_keys() -> [SigningKey; 3] {
    [
        SigningKey::from_bytes(&[21u8; 32]),
        SigningKey::from_bytes(&[22u8; 32]),
        SigningKey::from_bytes(&[23u8; 32]),
    ]
}

fn rotated_signing_keys() -> [SigningKey; 3] {
    [
        SigningKey::from_bytes(&[41u8; 32]),
        SigningKey::from_bytes(&[42u8; 32]),
        SigningKey::from_bytes(&[43u8; 32]),
    ]
}

fn signer_vec(env: &Env, signers: &[SigningKey; 3]) -> Vec<BytesN<32>> {
    let mut keys = Vec::new(env);
    for signer in signers {
        keys.push_back(BytesN::from_array(env, &signer.verifying_key().to_bytes()));
    }
    keys
}

fn bytes_vec(env: &Env, items: &[BytesN<32>]) -> Vec<BytesN<32>> {
    let mut out = Vec::new(env);
    for item in items {
        out.push_back(item.clone());
    }
    out
}

fn signatures_vec(env: &Env, items: &[OracleSignature]) -> Vec<OracleSignature> {
    let mut out = Vec::new(env);
    for item in items {
        out.push_back(item.clone());
    }
    out
}

fn build_config(
    env: &Env,
    admin: &Address,
    capital_provider: &Address,
    pause_guardian: &Address,
    risk_challenger: &Address,
    usdc: &Address,
    signers: &[SigningKey; 3],
) -> Config {
    Config {
        admin: admin.clone(),
        capital_provider: capital_provider.clone(),
        pause_guardian: pause_guardian.clone(),
        risk_challenger: risk_challenger.clone(),
        usdc: usdc.clone(),
        oracle_signers: signer_vec(env, signers),
        oracle_threshold: ORACLE_THRESHOLD,
        challenge_window_secs: CHALLENGE_WINDOW_SECS,
        manual_grace_secs: MANUAL_FALLBACK_GRACE_SECS,
        enrollment_paused: false,
        open_proposals: 0,
    }
}

fn account_id(address: &Address) -> xdr::AccountId {
    match xdr::ScAddress::from(address) {
        xdr::ScAddress::Account(account_id) => account_id,
        _ => panic!("expected account address"),
    }
}

fn add_ledger_entry(env: &Env, key: xdr::LedgerKey, data: xdr::LedgerEntryData) {
    let entry = xdr::LedgerEntry {
        data,
        last_modified_ledger_seq: 0,
        ext: xdr::LedgerEntryExt::V0,
    };
    env.host()
        .add_ledger_entry(&Rc::new(key), &Rc::new(entry), None)
        .unwrap();
}

fn create_account(env: &Env, address: &Address) {
    let account_id = account_id(address);
    add_ledger_entry(
        env,
        xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
            account_id: account_id.clone(),
        }),
        xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id,
            balance: 0,
            flags: 0,
            home_domain: Default::default(),
            inflation_dest: None,
            num_sub_entries: 0,
            seq_num: xdr::SequenceNumber(0),
            thresholds: xdr::Thresholds([1; 4]),
            signers: xdr::VecM::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
    );
}

fn create_trustline(env: &Env, address: &Address, asset: &xdr::Asset) {
    let account_id = account_id(address);
    let asset = match asset.clone() {
        xdr::Asset::Native => xdr::TrustLineAsset::Native,
        xdr::Asset::CreditAlphanum4(a) => xdr::TrustLineAsset::CreditAlphanum4(a),
        xdr::Asset::CreditAlphanum12(a) => xdr::TrustLineAsset::CreditAlphanum12(a),
    };
    add_ledger_entry(
        env,
        xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine {
            account_id: account_id.clone(),
            asset: asset.clone(),
        }),
        xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
            account_id,
            asset,
            balance: 0,
            limit: i64::MAX,
            flags: xdr::TrustLineFlags::AuthorizedFlag as u32,
            ext: xdr::TrustLineEntryExt::V0,
        }),
    );
}

fn create_account_with_trustline(env: &Env, address: &Address, asset: &xdr::Asset) {
    create_account(env, address);
    create_trustline(env, address, asset);
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();

    let admin = addr(&env, ADMIN_ADDR);
    let capital_provider = addr(&env, CAPITAL_ADDR);
    let pause_guardian = addr(&env, PAUSE_ADDR);
    let risk_challenger = addr(&env, RISK_ADDR);
    let cooperative = addr(&env, COOP_ADDR);
    let wallets = [
        addr(&env, WALLET_A_ADDR),
        addr(&env, WALLET_B_ADDR),
        addr(&env, WALLET_C_ADDR),
    ];
    let signers = default_signing_keys();

    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let token = sac.address();
    let asset = sac.asset();
    create_account_with_trustline(&env, &capital_provider, &asset);
    create_account_with_trustline(&env, &cooperative, &asset);
    for wallet in &wallets {
        create_account_with_trustline(&env, wallet, &asset);
    }
    let asset_admin = StellarAssetClient::new(&env, &token);
    asset_admin.mint(&capital_provider, &INITIAL_CAPITAL);
    asset_admin.mint(&cooperative, &1_000_000_000);

    let config = build_config(
        &env,
        &admin,
        &capital_provider,
        &pause_guardian,
        &risk_challenger,
        &token,
        &signers,
    );
    let contract_id = env.register(CoverPool, (config.clone(),));
    let client = CoverPoolClient::new(&env, &contract_id);

    let org_ref = BytesN::from_array(&env, &[0x11; 32]);
    let grid_ref = BytesN::from_array(&env, &[0x22; 32]);
    client.register_cooperative(&cooperative, &org_ref, &true);
    client.deposit_capital(&INITIAL_CAPITAL);

    Setup {
        env,
        contract_id,
        token,
        capital_provider,
        risk_challenger,
        cooperative,
        wallets,
        signers,
        org_ref,
        grid_ref,
    }
}

fn config_fixture() -> (Env, Config) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = addr(&env, ADMIN_ADDR);
    let capital_provider = addr(&env, CAPITAL_ADDR);
    let pause_guardian = addr(&env, PAUSE_ADDR);
    let risk_challenger = addr(&env, RISK_ADDR);
    let signers = default_signing_keys();
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let config = build_config(
        &env,
        &admin,
        &capital_provider,
        &pause_guardian,
        &risk_challenger,
        &sac.address(),
        &signers,
    );
    (env, config)
}

fn client(s: &Setup) -> CoverPoolClient<'_> {
    CoverPoolClient::new(&s.env, &s.contract_id)
}

fn token_client(s: &Setup) -> TokenClient<'_> {
    TokenClient::new(&s.env, &s.token)
}

fn read_config(s: &Setup) -> Config {
    s.env.as_contract(&s.contract_id, || {
        s.env.storage().instance().get(&DataKey::Config).unwrap()
    })
}

fn read_batch(s: &Setup, batch_id: u64) -> Batch {
    s.env.as_contract(&s.contract_id, || {
        s.env
            .storage()
            .persistent()
            .get(&DataKey::Batch(batch_id))
            .unwrap()
    })
}

fn read_reserved(s: &Setup) -> i128 {
    s.env.as_contract(&s.contract_id, || {
        s.env
            .storage()
            .instance()
            .get(&DataKey::ReservedLiability)
            .unwrap()
    })
}

fn uuid_for_batch(env: &Env, batch_id: u64) -> BytesN<32> {
    let mut bytes = [0x42u8; 32];
    bytes[24..32].copy_from_slice(&batch_id.to_be_bytes());
    BytesN::from_array(env, &bytes)
}

fn test_uuid(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &[0x77; 32])
}

fn next_batch_id(s: &Setup) -> u64 {
    s.env.as_contract(&s.contract_id, || {
        s.env
            .storage()
            .instance()
            .get(&DataKey::NextBatchId)
            .unwrap()
    })
}

fn three_leaf_tree(s: &Setup, batch_id: u64, payout: i128) -> ThreeLeafTree {
    let uuid = uuid_for_batch(&s.env, batch_id);
    let leaf_a = hash_leaf(&s.env, &uuid, &s.wallets[0], payout).unwrap();
    let leaf_b = hash_leaf(&s.env, &uuid, &s.wallets[1], payout).unwrap();
    let leaf_c = hash_leaf(&s.env, &uuid, &s.wallets[2], payout).unwrap();
    let node_ab = hash_node(&s.env, &leaf_a, &leaf_b).unwrap();
    let node_cc = hash_node(&s.env, &leaf_c, &leaf_c).unwrap();
    let root = hash_node(&s.env, &node_ab, &node_cc).unwrap();

    let mut proof_a = Vec::new(&s.env);
    proof_a.push_back(leaf_b.clone());
    proof_a.push_back(node_cc.clone());

    let mut proof_b = Vec::new(&s.env);
    proof_b.push_back(leaf_a.clone());
    proof_b.push_back(node_cc);

    let mut proof_c = Vec::new(&s.env);
    proof_c.push_back(leaf_c);
    proof_c.push_back(node_ab);

    ThreeLeafTree {
        root,
        proofs: [proof_a, proof_b, proof_c],
    }
}

fn two_leaf_proofs(
    s: &Setup,
    batch_id: u64,
    payout: i128,
) -> (BytesN<32>, Vec<BytesN<32>>, Vec<BytesN<32>>) {
    let uuid = uuid_for_batch(&s.env, batch_id);
    let leaf_a = hash_leaf(&s.env, &uuid, &s.wallets[0], payout).unwrap();
    let leaf_b = hash_leaf(&s.env, &uuid, &s.wallets[1], payout).unwrap();
    let root = hash_node(&s.env, &leaf_a, &leaf_b).unwrap();
    let mut proof_a = Vec::new(&s.env);
    proof_a.push_back(leaf_b);
    let mut proof_b = Vec::new(&s.env);
    proof_b.push_back(leaf_a);
    (root, proof_a, proof_b)
}

fn create_batch_with_tree(s: &Setup) -> (u64, ThreeLeafTree) {
    let batch_id = next_batch_id(s);
    let tree = three_leaf_tree(s, batch_id, PAYOUT_AMOUNT);
    let created = client(s).create_batch(
        &s.org_ref,
        &s.grid_ref,
        &s.cooperative,
        &uuid_for_batch(&s.env, batch_id),
        &SEASON_START_TS,
        &SEASON_END_TS,
        &EVALUATION_TS,
        &THRESHOLD_MM_X100,
        &PAYOUT_AMOUNT,
        &ENROLLMENT_COUNT,
        &tree.root,
        &PREMIUM,
    );
    assert_eq!(created, batch_id);
    (batch_id, tree)
}

fn create_default_batch(s: &Setup) -> u64 {
    create_batch_with_tree(s).0
}

fn proposal_payload(
    s: &Setup,
    batch_id: u64,
    rainfall_mm_x100: u32,
    data_hash: &BytesN<32>,
    observed_at: u64,
) -> BytesN<32> {
    let contract_id = match s.contract_id.to_payload() {
        Some(AddressPayload::ContractIdHash(bytes)) => bytes,
        _ => panic!("cover pool must have a contract address"),
    };
    observation_payload(
        &s.env,
        &contract_id,
        batch_id,
        rainfall_mm_x100,
        data_hash,
        observed_at,
    )
    .unwrap()
}

fn signature_with_key(env: &Env, key: &SigningKey, payload: &BytesN<32>) -> OracleSignature {
    let message = payload.to_array();
    let signature: ed25519_dalek::Signature = key.sign(&message[..]);
    OracleSignature {
        signer: BytesN::from_array(env, &key.verifying_key().to_bytes()),
        signature: BytesN::from_array(env, &signature.to_bytes()),
    }
}

fn signature(s: &Setup, signer_index: usize, payload: &BytesN<32>) -> OracleSignature {
    signature_with_key(&s.env, &s.signers[signer_index], payload)
}

fn propose_ok(s: &Setup, batch_id: u64, rainfall_mm_x100: u32) {
    let data_hash = BytesN::from_array(&s.env, &[0xAB; 32]);
    let observed_at = EVALUATION_TS - 10;
    let payload = proposal_payload(s, batch_id, rainfall_mm_x100, &data_hash, observed_at);
    let sigs = signatures_vec(
        &s.env,
        &[signature(s, 0, &payload), signature(s, 1, &payload)],
    );
    client(s).propose_observation(
        &batch_id,
        &rainfall_mm_x100,
        &data_hash,
        &observed_at,
        &sigs,
    );
}

fn trigger_batch(s: &Setup, batch_id: u64, rainfall_mm_x100: u32) {
    s.env.ledger().set_timestamp(EVALUATION_TS);
    propose_ok(s, batch_id, rainfall_mm_x100);
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + CHALLENGE_WINDOW_SECS);
    client(s).finalize_batch(&batch_id);
}

fn assert_contract_err<T: core::fmt::Debug, E: core::fmt::Debug>(
    result: Result<Result<T, E>, Result<Error, InvokeError>>,
    expected: Error,
) {
    match result {
        Err(Ok(error)) => assert_eq!(error, expected),
        other => panic!("expected contract error {:?}, got {:?}", expected, other),
    }
}

fn assert_last_event<E: Event>(env: &Env, contract_id: &Address, expected: &E) {
    let expected_xdr = expected.to_xdr(env, contract_id);
    let all = env.events().all();
    let last = all.events().last().expect("expected at least one event");
    assert_eq!(last, &expected_xdr);
}

#[test]
fn liability_multiplies_payout_by_count() {
    assert_eq!(liability(100_000_000, 250), Ok(25_000_000_000));
}

#[test]
fn liability_rejects_bad_inputs() {
    assert_eq!(liability(0, 1), Err(Error::InvalidPayoutAmount));
    assert_eq!(liability(1, 0), Err(Error::InvalidBatchSize));
    assert_eq!(
        liability(1, MAX_BATCH_SIZE + 1),
        Err(Error::InvalidBatchSize)
    );
}

#[test]
fn free_capital_subtracts_reserved_liability() {
    assert_eq!(free_capital(1_000, 400), Ok(600));
    assert_eq!(free_capital(100, 200), Ok(-100));
    assert_eq!(free_capital(-1, 0), Err(Error::InvalidConfig));
}

#[test]
fn trigger_is_strictly_below_threshold() {
    assert!(is_triggered(9_999, 10_000));
    assert!(!is_triggered(10_000, 10_000));
    assert!(!is_triggered(10_001, 10_000));
}

#[test]
fn premium_can_fund_part_of_liability() {
    assert_eq!(covers_liability(500, 500, 1_000), Ok(true));
    assert_eq!(covers_liability(499, 500, 1_000), Ok(false));
}

#[test]
fn stable_codes_and_states_exist() {
    assert_eq!(Error::NotImplemented as u32, 100);
    assert_eq!(Error::InvalidAmount as u32, 25);
    assert_eq!(Error::InvalidEvidence as u32, 26);
    assert_eq!(Error::ChallengeWindowOpen as u32, 27);
    assert_eq!(Error::LiabilityExceeded as u32, 28);
    assert_ne!(BatchStatus::Active, BatchStatus::Triggered);
}

#[test]
fn constructor_requires_admin_auth() {
    let env = Env::default();
    let admin = addr(&env, ADMIN_ADDR);
    let capital_provider = addr(&env, CAPITAL_ADDR);
    let pause_guardian = addr(&env, PAUSE_ADDR);
    let risk_challenger = addr(&env, RISK_ADDR);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let config = build_config(
        &env,
        &admin,
        &capital_provider,
        &pause_guardian,
        &risk_challenger,
        &sac.address(),
        &default_signing_keys(),
    );
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        CoverPool::__constructor(env.clone(), config.clone())
    }));
    assert!(result.is_err() || result.unwrap().is_err());
}

#[test]
fn constructor_validates_config_and_rejects_second_call() {
    let (env, base_config) = config_fixture();
    let mock_token = env.register(MockToken, ());
    let zero = BytesN::from_array(&env, &[0u8; 32]);
    let keys: Vec<BytesN<32>> = base_config.oracle_signers.clone();
    let k0 = keys.get(0).unwrap();
    let k1 = keys.get(1).unwrap();
    let k2 = keys.get(2).unwrap();

    let mut config = base_config.clone();
    config.oracle_signers = Vec::new(&env);
    assert_eq!(
        validate_config(&env, &config),
        Err(Error::InvalidSignerCount)
    );

    let mut config = base_config.clone();
    config.oracle_signers = bytes_vec(&env, &[k0.clone(), k0.clone(), k1.clone()]);
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.oracle_signers = bytes_vec(&env, &[zero, k1.clone(), k2.clone()]);
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.oracle_threshold = 1;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidThreshold));

    let mut config = base_config.clone();
    config.oracle_threshold = 3;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidThreshold));

    let mut config = base_config.clone();
    config.oracle_signers = bytes_vec(&env, &[k0.clone(), k1.clone(), k2.clone()]);
    config.challenge_window_secs = MIN_CHALLENGE_WINDOW_SECS - 1;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.challenge_window_secs = MAX_CHALLENGE_WINDOW_SECS + 1;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.manual_grace_secs = MANUAL_FALLBACK_GRACE_SECS - 1;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.enrollment_paused = true;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.open_proposals = 1;
    assert_eq!(validate_config(&env, &config), Err(Error::InvalidConfig));

    let mut config = base_config.clone();
    config.usdc = mock_token;
    assert_eq!(
        validate_config(&env, &config),
        Err(Error::InvalidUsdcDecimals)
    );

    let contract_id = env.register(CoverPool, (base_config.clone(),));
    let second = env.as_contract(&contract_id, || {
        CoverPool::__constructor(env.clone(), base_config.clone())
    });
    assert_eq!(second, Err(Error::AlreadyInitialized));
    let _c = CoverPoolClient::new(&env, &contract_id);
}

#[test]
fn constructor_accepts_a_short_proof_window() {
    let (env, mut config) = config_fixture();
    config.challenge_window_secs = 300;
    let contract_id = env.register(CoverPool, (config.clone(),));
    let stored = env.as_contract(&contract_id, || {
        env.storage()
            .instance()
            .get::<_, Config>(&DataKey::Config)
            .unwrap()
    });
    assert_eq!(stored.admin, config.admin);
    assert_eq!(stored.challenge_window_secs, 300);
}

#[test]
fn accounting_tracks_free_capital_and_reserved_liability() {
    let s = setup();
    let c = client(&s);
    let token = token_client(&s);

    assert_eq!(read_reserved(&s), 0);
    assert_eq!(token.balance(&s.contract_id), INITIAL_CAPITAL);

    assert_contract_err(c.try_deposit_capital(&0), Error::InvalidAmount);
    assert_contract_err(c.try_deposit_capital(&-5), Error::InvalidAmount);

    StellarAssetClient::new(&s.env, &s.token).mint(&s.capital_provider, &100_000_000);
    c.deposit_capital(&100_000_000);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &CapitalDeposited {
            version: EVENT_VERSION,
            amount: 100_000_000,
            free_capital: INITIAL_CAPITAL + 100_000_000,
        },
    );
    assert_eq!(token.balance(&s.contract_id), INITIAL_CAPITAL + 100_000_000);

    assert_contract_err(
        c.try_withdraw_free_capital(&0, &s.capital_provider),
        Error::InvalidAmount,
    );
    assert_contract_err(
        c.try_withdraw_free_capital(&(INITIAL_CAPITAL + 100_000_001), &s.capital_provider),
        Error::InsufficientFreeCapital,
    );
    c.withdraw_free_capital(&100_000_000, &s.capital_provider);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &CapitalWithdrawn {
            version: EVENT_VERSION,
            amount: 100_000_000,
            to: s.capital_provider.clone(),
            free_capital: INITIAL_CAPITAL,
        },
    );
    assert_eq!(token.balance(&s.contract_id), INITIAL_CAPITAL);

    let (batch_id, _tree) = create_batch_with_tree(&s);
    assert_eq!(batch_id, 1);
    assert_eq!(read_reserved(&s), LIABILITY);
    let batch = read_batch(&s, batch_id);
    assert_eq!(batch.liability, LIABILITY);
    assert_eq!(batch.status, BatchStatus::Active);
    assert_eq!(batch.paid_amount, 0);

    let pool_balance = token.balance(&s.contract_id);
    let free = pool_balance - LIABILITY;
    assert_eq!(pool_balance, INITIAL_CAPITAL + PREMIUM);
    assert_eq!(free, INITIAL_CAPITAL + PREMIUM - LIABILITY);

    assert_contract_err(
        c.try_withdraw_free_capital(&(free + 1), &s.capital_provider),
        Error::InsufficientFreeCapital,
    );
    c.withdraw_free_capital(&free, &s.capital_provider);
    assert_eq!(token.balance(&s.contract_id), LIABILITY);
    assert_eq!(read_reserved(&s), LIABILITY);
    assert_contract_err(
        c.try_withdraw_free_capital(&1, &s.capital_provider),
        Error::InsufficientFreeCapital,
    );
}

#[test]
fn premium_can_fund_liability_without_pool_capital() {
    let s = setup();
    let c = client(&s);
    c.withdraw_free_capital(&INITIAL_CAPITAL, &s.capital_provider);
    assert_eq!(token_client(&s).balance(&s.contract_id), 0);

    let batch_id = next_batch_id(&s);
    let tree = three_leaf_tree(&s, batch_id, PAYOUT_AMOUNT);
    let created = c.create_batch(
        &s.org_ref,
        &s.grid_ref,
        &s.cooperative,
        &uuid_for_batch(&s.env, batch_id),
        &SEASON_START_TS,
        &SEASON_END_TS,
        &EVALUATION_TS,
        &THRESHOLD_MM_X100,
        &PAYOUT_AMOUNT,
        &ENROLLMENT_COUNT,
        &tree.root,
        &LIABILITY,
    );
    assert_eq!(created, batch_id);
    assert_eq!(token_client(&s).balance(&s.contract_id), LIABILITY);
    assert_eq!(read_reserved(&s), LIABILITY);
    assert_contract_err(
        c.try_withdraw_free_capital(&1, &s.capital_provider),
        Error::InsufficientFreeCapital,
    );

    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &tree.root,
            &0,
        ),
        Error::InsufficientFreeCapital,
    );
}

#[test]
fn batch_validation_auth_and_pause() {
    let s = setup();
    let c = client(&s);
    let dummy_root = BytesN::from_array(&s.env, &[0x55; 32]);
    let other_org = BytesN::from_array(&s.env, &[0x99; 32]);

    assert_contract_err(
        c.try_register_cooperative(&s.cooperative, &BytesN::from_array(&s.env, &[0; 32]), &true),
        Error::InvalidConfig,
    );
    let contract_wallet = Address::generate(&s.env);
    assert_contract_err(
        c.try_register_cooperative(&contract_wallet, &s.org_ref, &true),
        Error::InvalidWallet,
    );

    assert_contract_err(
        c.try_create_batch(
            &other_org,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::CooperativeNotRegistered,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.wallets[0],
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::CooperativeNotRegistered,
    );

    c.pause_enrollment(&true);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &PauseChanged {
            version: EVENT_VERSION,
            enrollment_paused: true,
        },
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::EnrollmentPaused,
    );
    c.pause_enrollment(&false);

    c.register_cooperative(&s.cooperative, &s.org_ref, &false);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &CooperativeSet {
            version: EVENT_VERSION,
            address: s.cooperative.clone(),
            org_ref: s.org_ref.clone(),
            active: false,
        },
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::CooperativeNotRegistered,
    );
    c.register_cooperative(&s.cooperative, &s.org_ref, &true);

    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &0,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidThreshold,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &0,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidPayoutAmount,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &BytesN::from_array(&s.env, &[0; 32]),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidBatchUuid,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &0,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidBatchSize,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &(MAX_BATCH_SIZE + 1),
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidBatchSize,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &0,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidTimeWindow,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &SEASON_END_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &PREMIUM,
        ),
        Error::InvalidTimeWindow,
    );
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &dummy_root,
            &-1,
        ),
        Error::InvalidAmount,
    );

    let batch_id = next_batch_id(&s);
    assert_eq!(batch_id, 1);
    let tree = three_leaf_tree(&s, batch_id, PAYOUT_AMOUNT);
    let created = c.create_batch(
        &s.org_ref,
        &s.grid_ref,
        &s.cooperative,
        &uuid_for_batch(&s.env, batch_id),
        &SEASON_START_TS,
        &SEASON_END_TS,
        &EVALUATION_TS,
        &THRESHOLD_MM_X100,
        &PAYOUT_AMOUNT,
        &ENROLLMENT_COUNT,
        &tree.root,
        &PREMIUM,
    );
    assert_eq!(created, 1);
}

#[test]
fn oracle_proposal_validation_and_rotation() {
    let s = setup();
    let c = client(&s);
    let (batch_id, _tree) = create_batch_with_tree(&s);
    let batch2 = create_default_batch(&s);
    let batch3 = create_default_batch(&s);
    assert_eq!((batch_id, batch2, batch3), (1, 2, 3));

    let data_hash = BytesN::from_array(&s.env, &[0xAB; 32]);
    let observed_at = EVALUATION_TS - 10;

    s.env.ledger().set_timestamp(EVALUATION_TS - 1);
    let early_payload = proposal_payload(&s, batch_id, 5_000, &data_hash, observed_at);
    let early_sigs = signatures_vec(
        &s.env,
        &[
            signature(&s, 0, &early_payload),
            signature(&s, 1, &early_payload),
        ],
    );
    assert_contract_err(
        c.try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &early_sigs),
        Error::ProposalTooEarly,
    );

    s.env.ledger().set_timestamp(EVALUATION_TS);
    let payload = proposal_payload(&s, batch_id, 5_000, &data_hash, observed_at);
    let sig0 = signature(&s, 0, &payload);
    let sig1 = signature(&s, 1, &payload);

    let empty: Vec<OracleSignature> = Vec::new(&s.env);
    assert_contract_err(
        c.try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &empty),
        Error::InvalidOracleSignatures,
    );
    let one = signatures_vec(&s.env, std::slice::from_ref(&sig0));
    assert_contract_err(
        c.try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &one),
        Error::InvalidOracleSignatures,
    );
    let duplicate = signatures_vec(&s.env, &[sig0.clone(), sig0.clone()]);
    assert_contract_err(
        c.try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &duplicate),
        Error::InvalidOracleSignatures,
    );
    let unknown_key = SigningKey::from_bytes(&[99u8; 32]);
    let unknown_sig = signature_with_key(&s.env, &unknown_key, &payload);
    let unauthorized = signatures_vec(&s.env, &[sig0.clone(), unknown_sig]);
    assert_contract_err(
        c.try_propose_observation(
            &batch_id,
            &5_000u32,
            &data_hash,
            &observed_at,
            &unauthorized,
        ),
        Error::InvalidOracleSignatures,
    );

    let mut bad_bytes = sig0.signature.to_array();
    bad_bytes[0] ^= 0xff;
    let bad_signature = OracleSignature {
        signer: sig0.signer.clone(),
        signature: BytesN::from_array(&s.env, &bad_bytes),
    };
    let bad_sigs = signatures_vec(&s.env, &[bad_signature, sig1.clone()]);
    assert!(c
        .try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &bad_sigs,)
        .is_err());
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Active);
    assert_eq!(read_config(&s).open_proposals, 0);

    let valid_sigs = signatures_vec(&s.env, &[sig0.clone(), sig1.clone()]);
    c.propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &valid_sigs);
    let deadline = EVALUATION_TS + CHALLENGE_WINDOW_SECS;
    assert_last_event(
        &s.env,
        &s.contract_id,
        &ObservationProposed {
            version: EVENT_VERSION,
            batch_id,
            rainfall_mm_x100: 5_000,
            data_hash: data_hash.clone(),
            challenge_deadline: deadline,
        },
    );
    let proposed = read_batch(&s, batch_id);
    assert_eq!(proposed.status, BatchStatus::Proposed);
    assert_eq!(proposed.proposed_rainfall_mm_x100, Some(5_000));
    assert_eq!(proposed.proposed_data_hash, Some(data_hash.clone()));
    assert_eq!(proposed.proposed_at, Some(EVALUATION_TS));
    assert_eq!(proposed.challenge_deadline, Some(deadline));
    assert_eq!(read_config(&s).open_proposals, 1);

    assert_contract_err(
        c.try_propose_observation(&batch_id, &5_000u32, &data_hash, &observed_at, &valid_sigs),
        Error::InvalidBatchStatus,
    );

    let new_keys = rotated_signing_keys();
    let new_signers = signer_vec(&s.env, &new_keys);
    assert_contract_err(
        c.try_rotate_oracle_signers(&new_signers, &ORACLE_THRESHOLD),
        Error::OpenProposalExists,
    );

    let reason_hash = BytesN::from_array(&s.env, &[0x33; 32]);
    assert_contract_err(
        c.try_challenge_observation(&batch_id, &s.wallets[0], &reason_hash),
        Error::Unauthorized,
    );

    s.env.ledger().set_timestamp(EVALUATION_TS + 100);
    c.challenge_observation(&batch_id, &s.risk_challenger, &reason_hash);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &ObservationChallenged {
            version: EVENT_VERSION,
            batch_id,
            reason_hash: reason_hash.clone(),
        },
    );
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Disputed);
    assert_eq!(read_config(&s).open_proposals, 0);
    assert_contract_err(c.try_finalize_batch(&batch_id), Error::InvalidBatchStatus);

    c.rotate_oracle_signers(&new_signers, &ORACLE_THRESHOLD);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &OracleRotated {
            version: EVENT_VERSION,
            signer_count: 3,
            threshold: ORACLE_THRESHOLD,
        },
    );
    let rotated_config = read_config(&s);
    assert_eq!(rotated_config.oracle_signers, new_signers);
    assert_eq!(rotated_config.oracle_threshold, ORACLE_THRESHOLD);

    let zero = BytesN::from_array(&s.env, &[0u8; 32]);
    assert_contract_err(
        c.try_resolve_batch(&batch_id, &false, &zero),
        Error::InvalidEvidence,
    );
    let evidence = BytesN::from_array(&s.env, &[0x44; 32]);
    c.resolve_batch(&batch_id, &false, &evidence);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &BatchResolved {
            version: EVENT_VERSION,
            batch_id,
            status: BatchStatus::Expired,
            evidence_hash: evidence.clone(),
        },
    );
    let resolved = read_batch(&s, batch_id);
    assert_eq!(resolved.status, BatchStatus::Expired);
    assert_eq!(resolved.resolved_at, Some(EVALUATION_TS + 100));
    assert_eq!(read_reserved(&s), 2 * LIABILITY);
    assert_contract_err(
        c.try_resolve_batch(&batch_id, &true, &evidence),
        Error::InvalidBatchStatus,
    );

    // New oracle keys work on a later batch; old keys are no longer accepted.
    let payload2 = proposal_payload(&s, batch2, 4_000, &data_hash, observed_at);
    let old_key_sig = signature(&s, 0, &payload2);
    let new_sig0 = signature_with_key(&s.env, &new_keys[0], &payload2);
    let new_sig1 = signature_with_key(&s.env, &new_keys[1], &payload2);
    let stale_sigs = signatures_vec(&s.env, &[old_key_sig, new_sig1.clone()]);
    assert_contract_err(
        c.try_propose_observation(&batch2, &4_000u32, &data_hash, &observed_at, &stale_sigs),
        Error::InvalidOracleSignatures,
    );
    let fresh_sigs = signatures_vec(&s.env, &[new_sig0, new_sig1]);
    c.propose_observation(&batch2, &4_000u32, &data_hash, &observed_at, &fresh_sigs);
    assert_eq!(read_batch(&s, batch2).status, BatchStatus::Proposed);

    // Proposal after the fallback grace is rejected.
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS + 1);
    let late_payload = proposal_payload(&s, batch3, 4_000, &data_hash, observed_at);
    let late_sigs = signatures_vec(
        &s.env,
        &[
            signature_with_key(&s.env, &new_keys[0], &late_payload),
            signature_with_key(&s.env, &new_keys[1], &late_payload),
        ],
    );
    assert_contract_err(
        c.try_propose_observation(&batch3, &4_000u32, &data_hash, &observed_at, &late_sigs),
        Error::ProposalTooLate,
    );
}

#[test]
fn finalize_uses_strict_threshold_and_challenge_deadline() {
    let s = setup();
    let c = client(&s);
    let (batch_id, tree) = create_batch_with_tree(&s);
    let batch2 = create_default_batch(&s);
    let batch3 = create_default_batch(&s);

    s.env.ledger().set_timestamp(EVALUATION_TS);
    propose_ok(&s, batch_id, THRESHOLD_MM_X100);
    let deadline = EVALUATION_TS + CHALLENGE_WINDOW_SECS;

    s.env.ledger().set_timestamp(deadline - 1);
    assert_contract_err(c.try_finalize_batch(&batch_id), Error::ChallengeWindowOpen);
    let reason_hash = BytesN::from_array(&s.env, &[0x77; 32]);
    s.env.ledger().set_timestamp(deadline);
    assert_contract_err(
        c.try_challenge_observation(&batch_id, &s.cooperative, &reason_hash),
        Error::ChallengeWindowClosed,
    );
    c.finalize_batch(&batch_id);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &BatchFinalized {
            version: EVENT_VERSION,
            batch_id,
            status: BatchStatus::Expired,
        },
    );
    let expired = read_batch(&s, batch_id);
    assert_eq!(expired.status, BatchStatus::Expired);
    assert_eq!(expired.resolved_at, Some(deadline));
    assert_eq!(read_reserved(&s), 2 * LIABILITY);
    assert_contract_err(c.try_finalize_batch(&batch_id), Error::InvalidBatchStatus);
    assert_contract_err(
        c.try_claim(&batch_id, &s.wallets[0], &tree.proofs[0]),
        Error::InvalidBatchStatus,
    );

    // Strict less-than: 9_999 triggers when threshold is 10_000.
    let tree2 = three_leaf_tree(&s, batch2, PAYOUT_AMOUNT);
    s.env.ledger().set_timestamp(EVALUATION_TS);
    propose_ok(&s, batch2, THRESHOLD_MM_X100 - 1);
    s.env.ledger().set_timestamp(deadline);
    c.finalize_batch(&batch2);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &BatchFinalized {
            version: EVENT_VERSION,
            batch_id: batch2,
            status: BatchStatus::Triggered,
        },
    );
    let triggered = read_batch(&s, batch2);
    assert_eq!(triggered.status, BatchStatus::Triggered);
    assert_eq!(triggered.resolved_at, Some(deadline));
    assert_eq!(read_reserved(&s), 2 * LIABILITY);
    c.claim(&batch2, &s.wallets[0], &tree2.proofs[0]);
    assert_eq!(read_reserved(&s), 2 * LIABILITY - PAYOUT_AMOUNT);

    // Manual fallback after the 7-day grace; fallback resolution releases an
    // Expired batch liability.
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS);
    let evidence = BytesN::from_array(&s.env, &[0x88; 32]);
    assert_contract_err(
        c.try_resolve_batch(&batch3, &true, &evidence),
        Error::InvalidBatchStatus,
    );
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS + 1);
    let zero = BytesN::from_array(&s.env, &[0u8; 32]);
    assert_contract_err(
        c.try_resolve_batch(&batch3, &true, &zero),
        Error::InvalidEvidence,
    );
    c.resolve_batch(&batch3, &false, &evidence);
    assert_last_event(
        &s.env,
        &s.contract_id,
        &BatchResolved {
            version: EVENT_VERSION,
            batch_id: batch3,
            status: BatchStatus::Expired,
            evidence_hash: evidence.clone(),
        },
    );
    let fallback_expired = read_batch(&s, batch3);
    assert_eq!(fallback_expired.status, BatchStatus::Expired);
    assert_eq!(
        fallback_expired.resolved_at,
        Some(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS + 1)
    );
    assert_eq!(read_reserved(&s), LIABILITY - PAYOUT_AMOUNT);
    assert_contract_err(
        c.try_resolve_batch(&batch3, &true, &evidence),
        Error::InvalidBatchStatus,
    );
    assert_contract_err(
        c.try_resolve_batch(&batch2, &false, &evidence),
        Error::InvalidBatchStatus,
    );

    // Fallback can trigger an Active batch and keep its liability reserved.
    // Batch 1 was expired and batch 2 had one claim; create no new batch after
    // the season start, so a separate test covers a triggered fallback.
}

#[test]
fn manual_fallback_can_trigger_an_active_batch() {
    let s = setup();
    let c = client(&s);
    let (batch_id, tree) = create_batch_with_tree(&s);
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Active);
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS + 1);
    let evidence = BytesN::from_array(&s.env, &[0x99; 32]);
    c.resolve_batch(&batch_id, &true, &evidence);
    let batch = read_batch(&s, batch_id);
    assert_eq!(batch.status, BatchStatus::Triggered);
    assert_eq!(
        batch.resolved_at,
        Some(EVALUATION_TS + MANUAL_FALLBACK_GRACE_SECS + 1)
    );
    assert_eq!(read_reserved(&s), LIABILITY);
    c.claim(&batch_id, &s.wallets[0], &tree.proofs[0]);
    assert_eq!(read_reserved(&s), LIABILITY - PAYOUT_AMOUNT);
}

#[test]
fn claim_flow_enforces_proofs_wallet_type_and_single_claim() {
    let s = setup();
    let c = client(&s);
    let token = token_client(&s);
    let (batch_id, tree) = create_batch_with_tree(&s);
    trigger_batch(&s, batch_id, 5_000);
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Triggered);

    let contract_wallet = Address::generate(&s.env);
    let empty_proof: Vec<BytesN<32>> = Vec::new(&s.env);
    assert_contract_err(
        c.try_claim(&batch_id, &contract_wallet, &empty_proof),
        Error::InvalidWallet,
    );
    assert_contract_err(
        c.try_claim(&batch_id, &s.wallets[0], &empty_proof),
        Error::InvalidMerkleProof,
    );
    let mut deep_proof = Vec::new(&s.env);
    for _ in 0..33 {
        deep_proof.push_back(BytesN::from_array(&s.env, &[0xAA; 32]));
    }
    assert_contract_err(
        c.try_claim(&batch_id, &s.wallets[0], &deep_proof),
        Error::InvalidMerkleProof,
    );

    c.claim(&batch_id, &s.wallets[0], &tree.proofs[0]);
    let leaf_a = hash_leaf(
        &s.env,
        &uuid_for_batch(&s.env, batch_id),
        &s.wallets[0],
        PAYOUT_AMOUNT,
    )
    .unwrap();
    assert_last_event(
        &s.env,
        &s.contract_id,
        &ClaimPaid {
            version: EVENT_VERSION,
            batch_id,
            wallet: s.wallets[0].clone(),
            amount: PAYOUT_AMOUNT,
            leaf_hash: leaf_a,
        },
    );
    assert_eq!(token.balance(&s.wallets[0]), PAYOUT_AMOUNT);
    assert_eq!(read_reserved(&s), LIABILITY - PAYOUT_AMOUNT);
    assert_eq!(read_batch(&s, batch_id).paid_amount, PAYOUT_AMOUNT);
    assert_contract_err(
        c.try_claim(&batch_id, &s.wallets[0], &tree.proofs[0]),
        Error::AlreadyClaimed,
    );

    c.claim(&batch_id, &s.wallets[1], &tree.proofs[1]);
    assert_eq!(read_reserved(&s), LIABILITY - 2 * PAYOUT_AMOUNT);
    c.claim(&batch_id, &s.wallets[2], &tree.proofs[2]);
    assert_eq!(token.balance(&s.wallets[1]), PAYOUT_AMOUNT);
    assert_eq!(token.balance(&s.wallets[2]), PAYOUT_AMOUNT);
    assert_eq!(read_batch(&s, batch_id).paid_amount, LIABILITY);
    assert_eq!(read_reserved(&s), 0);
    assert_eq!(
        token.balance(&s.contract_id),
        INITIAL_CAPITAL + PREMIUM - LIABILITY
    );
}

#[test]
fn claim_cannot_exceed_batch_liability() {
    let s = setup();
    let c = client(&s);
    let batch_id = next_batch_id(&s);
    let (root, proof_a, proof_b) = two_leaf_proofs(&s, batch_id, PAYOUT_AMOUNT);
    let created = c.create_batch(
        &s.org_ref,
        &s.grid_ref,
        &s.cooperative,
        &uuid_for_batch(&s.env, batch_id),
        &SEASON_START_TS,
        &SEASON_END_TS,
        &EVALUATION_TS,
        &THRESHOLD_MM_X100,
        &PAYOUT_AMOUNT,
        &1u32,
        &root,
        &PREMIUM,
    );
    assert_eq!(created, batch_id);
    trigger_batch(&s, batch_id, 5_000);
    assert_eq!(read_reserved(&s), PAYOUT_AMOUNT);
    c.claim(&batch_id, &s.wallets[0], &proof_a);
    assert_eq!(read_reserved(&s), 0);
    assert_contract_err(
        c.try_claim(&batch_id, &s.wallets[1], &proof_b),
        Error::LiabilityExceeded,
    );
    assert_eq!(token_client(&s).balance(&s.wallets[1]), 0);
    assert_eq!(read_batch(&s, batch_id).paid_amount, PAYOUT_AMOUNT);
}

#[test]
fn pause_blocks_new_batches_only() {
    let s = setup();
    let c = client(&s);
    let (batch_id, tree) = create_batch_with_tree(&s);
    let next_id = next_batch_id(&s);
    let next_root = three_leaf_tree(&s, next_id, PAYOUT_AMOUNT).root;

    s.env.ledger().set_timestamp(EVALUATION_TS - 1);
    c.pause_enrollment(&true);
    assert_contract_err(
        c.try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &next_root,
            &PREMIUM,
        ),
        Error::EnrollmentPaused,
    );
    s.env.ledger().set_timestamp(EVALUATION_TS);
    propose_ok(&s, batch_id, 5_000);
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Proposed);
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + CHALLENGE_WINDOW_SECS);
    c.finalize_batch(&batch_id);
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Triggered);
    c.claim(&batch_id, &s.wallets[0], &tree.proofs[0]);
    assert!(read_config(&s).enrollment_paused);
    assert_eq!(token_client(&s).balance(&s.wallets[0]), PAYOUT_AMOUNT);
}

#[test]
fn state_changing_methods_require_auth_and_claims_are_permissionless() {
    let s = setup();
    let c = client(&s);
    let (batch_id, tree) = create_batch_with_tree(&s);
    s.env.ledger().set_timestamp(EVALUATION_TS);
    propose_ok(&s, batch_id, 5_000);

    s.env.ledger().set_timestamp(EVALUATION_TS + 10);
    s.env.set_auths(&[]);

    assert!(c.try_pause_enrollment(&true).is_err());
    assert!(c
        .try_register_cooperative(&s.cooperative, &s.org_ref, &true)
        .is_err());
    let new_signers = signer_vec(&s.env, &rotated_signing_keys());
    assert!(c
        .try_rotate_oracle_signers(&new_signers, &ORACLE_THRESHOLD)
        .is_err());
    assert!(c.try_deposit_capital(&1).is_err());
    assert!(c
        .try_withdraw_free_capital(&1, &s.capital_provider)
        .is_err());
    let next_root = three_leaf_tree(&s, next_batch_id(&s), PAYOUT_AMOUNT).root;
    assert!(c
        .try_create_batch(
            &s.org_ref,
            &s.grid_ref,
            &s.cooperative,
            &test_uuid(&s.env),
            &SEASON_START_TS,
            &SEASON_END_TS,
            &EVALUATION_TS,
            &THRESHOLD_MM_X100,
            &PAYOUT_AMOUNT,
            &ENROLLMENT_COUNT,
            &next_root,
            &PREMIUM,
        )
        .is_err());
    let reason_hash = BytesN::from_array(&s.env, &[0x33; 32]);
    assert!(c
        .try_challenge_observation(&batch_id, &s.cooperative, &reason_hash)
        .is_err());
    let evidence = BytesN::from_array(&s.env, &[0x44; 32]);
    assert!(c.try_resolve_batch(&batch_id, &true, &evidence).is_err());

    // finalize_batch and claim are permissionless.
    s.env
        .ledger()
        .set_timestamp(EVALUATION_TS + CHALLENGE_WINDOW_SECS);
    c.finalize_batch(&batch_id);
    assert_eq!(read_batch(&s, batch_id).status, BatchStatus::Triggered);
    c.claim(&batch_id, &s.wallets[0], &tree.proofs[0]);
    assert_eq!(token_client(&s).balance(&s.wallets[0]), PAYOUT_AMOUNT);
}

#[test]
fn vector_helpers_are_consistent() {
    let s = setup();
    let tree = three_leaf_tree(&s, 1, PAYOUT_AMOUNT);
    let leaf_a = hash_leaf(
        &s.env,
        &uuid_for_batch(&s.env, 1),
        &s.wallets[0],
        PAYOUT_AMOUNT,
    )
    .unwrap();
    for (index, proof) in tree.proofs.iter().enumerate() {
        let wallet = &s.wallets[index];
        assert!(verify_proof(
            &s.env,
            &uuid_for_batch(&s.env, 1),
            wallet,
            PAYOUT_AMOUNT,
            proof,
            &tree.root
        )
        .unwrap());
    }
    assert!(!verify_proof(
        &s.env,
        &uuid_for_batch(&s.env, 1),
        &s.wallets[0],
        PAYOUT_AMOUNT + 1,
        &tree.proofs[0],
        &tree.root
    )
    .unwrap());
    assert_eq!(
        hash_leaf(
            &s.env,
            &uuid_for_batch(&s.env, 1),
            &s.wallets[0],
            PAYOUT_AMOUNT
        )
        .unwrap(),
        leaf_a
    );
    assert_eq!(
        verify_proof(
            &s.env,
            &uuid_for_batch(&s.env, 1),
            &s.wallets[0],
            PAYOUT_AMOUNT,
            &tree.proofs[0],
            &tree.root
        ),
        Ok(true)
    );
}

/// Fixed observation-payload vector. Mirrored by the TypeScript oracle
/// payload test in apps/worker/test/oracle.test.ts. If this hash changes,
/// the TypeScript implementation must change with it.
#[test]
fn observation_payload_matches_fixed_vector() {
    let env = Env::default();
    let contract_id = BytesN::from_array(
        &env,
        &[
            1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
            25, 26, 27, 28, 29, 30, 31, 32,
        ],
    );
    let data_hash = BytesN::from_array(&env, &[0xAB; 32]);
    let payload =
        observation_payload(&env, &contract_id, 7, 12345, &data_hash, 1760000050).unwrap();
    assert_eq!(
        payload.to_array(),
        [
            221, 253, 2, 151, 61, 134, 217, 86, 157, 66, 108, 226, 120, 195, 158, 190, 102, 176,
            178, 155, 141, 246, 95, 26, 102, 81, 185, 236, 175, 47, 16, 194
        ]
    );
}
