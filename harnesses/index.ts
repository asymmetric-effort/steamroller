/**
 * @module harnesses
 * @description Test harnesses for golden-output verification,
 * reproducibility checking, and compressed-size measurement.
 * These are test-only infrastructure — they add no code to
 * Steamroller's production output.
 */

export { compareGolden } from "./golden-output.js";
export type { GoldenResult } from "./golden-output.js";

export { checkReproducibility } from "./reproducibility.js";
export type { ReproducibilityResult } from "./reproducibility.js";

export { measureSize } from "./size-meter.js";
export type { SizeMeterResult } from "./size-meter.js";
