/**
 * Basic physics toolkit (pure): unit conversions and computation for time,
 * length, mass, temperature, and density, plus a small set of mechanics
 * formulas (kinematics, energy, momentum, pressure, buoyancy). SI units
 * throughout: seconds, metres, kilograms, kelvin, kg/m³. No DOM, no timers.
 */

/** Standard gravity, m/s². */
export const STANDARD_GRAVITY = 9.81;

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------
export const MS_PER_SECOND = 1000;
export const secondsToMs = (s: number): number => s * MS_PER_SECOND;
export const msToSeconds = (ms: number): number => ms / MS_PER_SECOND;
/** Convert a fixed-tick count to seconds (e.g. sim ticks at TICK_HZ). */
export const ticksToSeconds = (ticks: number, hz: number): number => ticks / hz;
export const secondsToTicks = (seconds: number, hz: number): number => seconds * hz;

// ---------------------------------------------------------------------------
// Length
// ---------------------------------------------------------------------------
export const CM_PER_METER = 100;
export const M_PER_KM = 1000;
export const metersToCm = (m: number): number => m * CM_PER_METER;
export const cmToMeters = (cm: number): number => cm / CM_PER_METER;
export const kmToMeters = (km: number): number => km * M_PER_KM;
export const metersToKm = (m: number): number => m / M_PER_KM;

// ---------------------------------------------------------------------------
// Mass
// ---------------------------------------------------------------------------
export const G_PER_KG = 1000;
export const kgToGrams = (kg: number): number => kg * G_PER_KG;
export const gramsToKg = (g: number): number => g / G_PER_KG;

// ---------------------------------------------------------------------------
// Temperature
// ---------------------------------------------------------------------------
export const ABSOLUTE_ZERO_C = -273.15;
export const celsiusToKelvin = (c: number): number => c - ABSOLUTE_ZERO_C;
export const kelvinToCelsius = (k: number): number => k + ABSOLUTE_ZERO_C;
export const celsiusToFahrenheit = (c: number): number => (c * 9) / 5 + 32;
export const fahrenheitToCelsius = (f: number): number => ((f - 32) * 5) / 9;

// ---------------------------------------------------------------------------
// Density (mass per volume)
// ---------------------------------------------------------------------------
export const densityFromMassAndVolume = (massKg: number, volumeM3: number): number => massKg / volumeM3;
export const massFromDensityAndVolume = (densityKgPerM3: number, volumeM3: number): number => densityKgPerM3 * volumeM3;
export const volumeFromMassAndDensity = (massKg: number, densityKgPerM3: number): number => massKg / densityKgPerM3;

// ---------------------------------------------------------------------------
// Mechanics toolkit (kinematics + dynamics)
// ---------------------------------------------------------------------------
/** Velocity after accelerating for `time` seconds (m/s). */
export const velocity = (initialMps: number, accelerationMps2: number, timeS: number): number =>
  initialMps + accelerationMps2 * timeS;

/** Displacement over `time` seconds under constant acceleration (m). */
export const displacement = (initialMps: number, accelerationMps2: number, timeS: number): number =>
  initialMps * timeS + 0.5 * accelerationMps2 * timeS * timeS;

/** Kinetic energy (joules). */
export const kineticEnergy = (massKg: number, velocityMps: number): number => 0.5 * massKg * velocityMps * velocityMps;

/** Momentum (kg·m/s). */
export const momentum = (massKg: number, velocityMps: number): number => massKg * velocityMps;

/** Force from mass and acceleration (newtons, F = ma). */
export const force = (massKg: number, accelerationMps2: number): number => massKg * accelerationMps2;

/** Pressure from force over an area (pascals). */
export const pressure = (forceN: number, areaM2: number): number => forceN / areaM2;

/** Mechanical work (joules, W = F·d). */
export const work = (forceN: number, distanceM: number): number => forceN * distanceM;

/** Power (watts, P = W/t). */
export const power = (workJ: number, timeS: number): number => workJ / timeS;

/** Weight of a mass at a given gravity (newtons). */
export const weight = (massKg: number, g = STANDARD_GRAVITY): number => massKg * g;

/** Free-fall time from rest over a height (seconds, no drag). */
export const fallTime = (heightM: number, g = STANDARD_GRAVITY): number => Math.sqrt((2 * heightM) / g);

/** Impact speed after falling a height from rest (m/s, no drag). */
export const fallVelocity = (heightM: number, g = STANDARD_GRAVITY): number => Math.sqrt(2 * g * heightM);

/** Buoyant force on a submerged volume in a fluid (newtons, Archimedes). */
export const buoyantForce = (volumeM3: number, fluidDensityKgPerM3: number, g = STANDARD_GRAVITY): number =>
  volumeM3 * fluidDensityKgPerM3 * g;
