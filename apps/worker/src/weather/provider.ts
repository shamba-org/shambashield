import type { Hex32, MmX100 } from "@shambashield/shared";

export interface SeasonalRainfallQuery {
  gridCellId: string;
  /** Local calendar date, YYYY-MM-DD. */
  startDate: string;
  /** Local calendar date, YYYY-MM-DD. */
  endDate: string;
  timezone: string;
}

export interface SeasonalRainfallResult {
  source: string;
  datasetVersion: string;
  dailyMmX100: readonly MmX100[];
  expectedDays: number;
  observedDays: number;
  rawUri: string;
  rawSha256: Hex32;
  computedAt: string;
}

/** Common adapter interface. Provider-specific parsing stays inside adapters. */
export interface WeatherProvider {
  readonly source: string;
  getSeasonalRainfall(query: SeasonalRainfallQuery): Promise<SeasonalRainfallResult>;
}
