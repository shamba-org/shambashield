import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";
import { readSnapshotFile } from "./snapshot-file.ts";

/** Independent check source: NASA POWER daily precipitation. */
export const NASA_POWER_SOURCE = "nasa-power";
/**
 * Expected dataset tag. The pilot must confirm the exact POWER release,
 * license, and access path before mainnet (see ARCHITECTURE 9.1).
 */
export const NASA_POWER_DATASET_VERSION = "POWER-DAILY";

/**
 * Read the season's daily check-source rainfall for one grid cell from
 * a raw snapshot file. Operations prepares the file from authoritative
 * NASA POWER daily data; the adapter hashes the exact bytes it read.
 */
export function createNasaPowerProvider(snapshotDir: string): WeatherProvider {
  return {
    source: NASA_POWER_SOURCE,
    getSeasonalRainfall(query: SeasonalRainfallQuery): Promise<SeasonalRainfallResult> {
      return readSnapshotFile({
        snapshotDir,
        expectedSource: NASA_POWER_SOURCE,
        expectedDatasetVersion: NASA_POWER_DATASET_VERSION,
        query,
      });
    },
  };
}
