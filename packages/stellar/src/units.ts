/**
 * Re-export Stellar USDC unit helpers from the shared package.
 * There must be one source of truth for money units.
 */
export {
  STROOPS_PER_USDC,
  USDC_DECIMALS,
  formatUsdcFromStroops,
  parseUsdcToStroops,
} from "@shambashield/shared";
