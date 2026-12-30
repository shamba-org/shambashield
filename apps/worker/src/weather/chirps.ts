import { NotImplementedError } from "@shambashield/shared";
import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";

/** Primary source: CHIRPS daily rainfall at 0.05 degrees. */
export const chirpsProvider: WeatherProvider = {
  source: "chirps",
  async getSeasonalRainfall(
    _query: SeasonalRainfallQuery,
  ): Promise<SeasonalRainfallResult> {
    throw new NotImplementedError("CHIRPS weather provider");
  },
};
