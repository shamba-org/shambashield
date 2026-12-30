import { formatUsdcFromStroops } from "@shambashield/shared";

export function formatUsdcAmount(stroops: bigint): string {
  return `${formatUsdcFromStroops(stroops)} USDC`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function shortHash(value: string, length = 12): string {
  return value.length <= length * 2 + 3
    ? value
    : `${value.slice(0, length)}...${value.slice(-length)}`;
}
