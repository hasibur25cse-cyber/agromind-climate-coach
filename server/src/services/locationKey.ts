/**
 * Coordinate rounding / cache-key helpers shared by the weather services.
 *
 * Kept in its own dependency-free module (extracted from nasaPower.ts,
 * which re-exports these for compatibility) so lightweight consumers —
 * notably the MCP server's weather_forecast tool and its stdio entry
 * point — can use the forecast service without pulling in env config
 * or Mongoose models. Behaviour is identical to the original code.
 */

export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

export function locationKey(latitude: number, longitude: number): string {
  return `${roundCoordinate(latitude).toFixed(2)},${roundCoordinate(longitude).toFixed(2)}`;
}
