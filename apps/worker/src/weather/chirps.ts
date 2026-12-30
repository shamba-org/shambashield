import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";
import { readSnapshotFile } from "./snapshot-file.ts";

/** Primary source: CHIRPS daily rainfall at 0.05 degrees. */
export const CHIRPS_SOURCE = "chirps";
export const CHIRPS_DATASET_VERSION = "CHIRPS-2.0";

/**
 * Read the season's daily CHIRPS rainfall for one grid cell from a raw
 * snapshot file. Operations prepares the file from authoritative
 * CHIRPS daily data; the adapter hashes the exact bytes it read.
 */
export function createChirpsProvider(snapshotDir: string): WeatherProvider {
  return {
    source: CHIRPS_SOURCE,
    getSeasonalRainfall(query: SeasonalRainfallQuery): Promise<SeasonalRainfallResult> {
      return readSnapshotFile({
        snapshotDir,
        expectedSource: CHIRPS_SOURCE,
        expectedDatasetVersion: CHIRPS_DATASET_VERSION,
        query,
      });
    },
  };
}
