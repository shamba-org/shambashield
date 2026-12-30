/**
 * Map coordinates to the 0.05-degree rainfall grid cell used for local demos.
 * Rows count north from -90 degrees. Columns count east from -180 degrees.
 */
export function gridCellForCoordinates(lat: number, lon: number): string {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RangeError("Latitude must be between -90 and 90.");
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new RangeError("Longitude must be between -180 and 180.");
  }
  const row = Math.min(3_599, Math.max(0, Math.floor((lat + 90) * 20 + 1e-9)));
  const column = Math.min(7_199, Math.max(0, Math.floor((lon + 180) * 20 + 1e-9)));
  return `chirps-0.05:${row}:${column}`;
}
