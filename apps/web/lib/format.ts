import { formatMmX100, formatUsdcFromStroops } from "@shambashield/shared";

export function formatUsdcAmount(stroops: bigint): string {
  return `${formatUsdcFromStroops(stroops)} USDC`;
}

export function formatRainfall(mmX100: number): string {
  return `${formatMmX100(mmX100)} mm`;
}
