import { NotImplementedError } from "@shambashield/shared";
import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";

/** Independent check source: NASA POWER daily precipitation or an approved equal. */
export const nasaPowerProvider: WeatherProvider = {
  source: "nasa-power",
  async getSeasonalRainfall(
    _query: SeasonalRainfallQuery,
  ): Promise<SeasonalRainfallResult> {
    throw new NotImplementedError("NASA POWER weather provider");
  },
};
