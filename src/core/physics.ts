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
export const MM_PER_METER = 1000;
export const CM_PER_METER = 100;
export const M_PER_KM = 1000;
export const mmToMeters = (mm: number): number => mm / MM_PER_METER;
export const metersToMm = (m: number): number => m * MM_PER_METER;
export const metersToCm = (m: number): number => m * CM_PER_METER;
export const cmToMeters = (cm: number): number => cm / CM_PER_METER;
export const kmToMeters = (km: number): number => km * M_PER_KM;
export const metersToKm = (m: number): number => m / M_PER_KM;

// ---------------------------------------------------------------------------
// Mass & amount of substance (mol)
// ---------------------------------------------------------------------------
export const G_PER_KG = 1000;
export const AVOGADRO = 6.02214076e23; // particles per mole
export const kgToGrams = (kg: number): number => kg * G_PER_KG;
export const gramsToKg = (g: number): number => g / G_PER_KG;
/** Moles → particle count (Avogadro). */
export const molesToParticles = (mol: number): number => mol * AVOGADRO;
export const particlesToMoles = (particles: number): number => particles / AVOGADRO;
/** Mass (g) → moles, given the molar mass (g/mol). */
export const massToMoles = (massG: number, molarMassGPerMol: number): number => massG / molarMassGPerMol;
export const molesToMass = (mol: number, molarMassGPerMol: number): number => mol * molarMassGPerMol;

// ---------------------------------------------------------------------------
// Temperature (and its thermal-energy link: kg·m²·s⁻² = joules)
// ---------------------------------------------------------------------------
export const ABSOLUTE_ZERO_C = -273.15;
export const BOLTZMANN = 1.380649e-23; // J/K
export const celsiusToKelvin = (c: number): number => c - ABSOLUTE_ZERO_C;
export const kelvinToCelsius = (k: number): number => k + ABSOLUTE_ZERO_C;
export const celsiusToFahrenheit = (c: number): number => (c * 9) / 5 + 32;
export const fahrenheitToCelsius = (f: number): number => ((f - 32) * 5) / 9;
/** Mean thermal kinetic energy per particle at a temperature (J = kg·m²·s⁻²). */
export const thermalEnergyPerParticle = (kelvin: number): number => (3 / 2) * BOLTZMANN * kelvin;

// ---------------------------------------------------------------------------
// Density (mass per volume) and hydrostatic gradient (Pa/m)
// ---------------------------------------------------------------------------
export const densityFromMassAndVolume = (massKg: number, volumeM3: number): number => massKg / volumeM3;
export const massFromDensityAndVolume = (densityKgPerM3: number, volumeM3: number): number => densityKgPerM3 * volumeM3;
export const volumeFromMassAndDensity = (massKg: number, densityKgPerM3: number): number => massKg / densityKgPerM3;
/** g/cm³ → kg/m³ (×1000). */
export const gPerCm3ToKgPerM3 = (d: number): number => d * 1000;
export const kgPerM3ToGPerCm3 = (d: number): number => d / 1000;
/** kg/cm³ → kg/m³ (×1e6). */
export const kgPerCm3ToKgPerM3 = (d: number): number => d * 1e6;
export const kgPerM3ToKgPerCm3 = (d: number): number => d / 1e6;
/** Hydrostatic pressure gradient of a fluid column (ρ·g, Pa/m). */
export const hydrostaticPressureGradient = (densityKgPerM3: number, g = STANDARD_GRAVITY): number =>
  densityKgPerM3 * g;

// ---------------------------------------------------------------------------
// Scientific notation support (1e-7 … 1e+9)
// ---------------------------------------------------------------------------
export const SCI_MIN = 1e-7;
export const SCI_MAX = 1e9;
/** Format a number with scientific notation outside a human-friendly band. */
export function toScientific(x: number, sigDigits = 6): string {
  if (!Number.isFinite(x)) return String(x);
  const abs = Math.abs(x);
  if (x === 0) return '0';
  if (abs >= 1e-3 && abs < SCI_MAX) return trimTrailing(String(Number(x.toPrecision(sigDigits))));
  return trimTrailing(x.toExponential(sigDigits - 1));
}

function trimTrailing(s: string): string {
  const e = s.search(/[eE]/);
  if (e >= 0) {
    let mant = s.slice(0, e);
    if (mant.includes('.')) mant = mant.replace(/\.?0+$/, '');
    return mant + s.slice(e);
  }
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s;
}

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
