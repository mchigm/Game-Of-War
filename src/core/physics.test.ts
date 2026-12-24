import { describe, expect, it } from 'vitest';
import {
  buoyantForce,
  celsiusToFahrenheit,
  celsiusToKelvin,
  cmToMeters,
  densityFromMassAndVolume,
  displacement,
  fallTime,
  fallVelocity,
  fahrenheitToCelsius,
  force,
  kelvinToCelsius,
  kgToGrams,
  kineticEnergy,
  massFromDensityAndVolume,
  metersToCm,
  momentum,
  msToSeconds,
  power,
  pressure,
  secondsToMs,
  secondsToTicks,
  STANDARD_GRAVITY,
  ticksToSeconds,
  velocity,
  volumeFromMassAndDensity,
  weight,
  work,
} from './physics.ts';

describe('physics units', () => {
  it('converts time, length, mass', () => {
    expect(secondsToMs(1)).toBe(1000);
    expect(msToSeconds(250)).toBeCloseTo(0.25, 9);
    expect(ticksToSeconds(60, 30)).toBe(2);
    expect(secondsToTicks(2, 30)).toBe(60);
    expect(metersToCm(1.5)).toBe(150);
    expect(cmToMeters(150)).toBe(1.5);
    expect(kgToGrams(2)).toBe(2000);
  });

  it('converts temperature', () => {
    expect(celsiusToKelvin(0)).toBeCloseTo(273.15, 9);
    expect(kelvinToCelsius(273.15)).toBeCloseTo(0, 9);
    expect(celsiusToFahrenheit(0)).toBe(32);
    expect(celsiusToFahrenheit(100)).toBe(212);
    expect(fahrenheitToCelsius(32)).toBe(0);
    expect(fahrenheitToCelsius(212)).toBeCloseTo(100, 9);
  });

  it('relates mass, density and volume', () => {
    const rho = densityFromMassAndVolume(2, 0.5); // 4 kg/m³
    expect(rho).toBe(4);
    expect(massFromDensityAndVolume(rho, 0.5)).toBeCloseTo(2, 9);
    expect(volumeFromMassAndDensity(2, rho)).toBeCloseTo(0.5, 9);
  });
});

describe('physics toolkit', () => {
  it('kinematics: velocity and displacement under acceleration', () => {
    expect(velocity(0, 9.81, 2)).toBeCloseTo(19.62, 6);
    expect(displacement(0, 9.81, 2)).toBeCloseTo(19.62, 6);
    expect(displacement(5, 0, 3)).toBe(15);
  });

  it('energy, momentum, force, pressure, work, power, weight', () => {
    expect(kineticEnergy(2, 3)).toBe(9);
    expect(momentum(2, 3)).toBe(6);
    expect(force(2, 3)).toBe(6);
    expect(pressure(10, 2)).toBe(5);
    expect(work(10, 2)).toBe(20);
    expect(power(20, 4)).toBe(5);
    expect(weight(10)).toBeCloseTo(98.1, 9);
  });

  it('free fall and buoyancy', () => {
    expect(fallTime(4.905)).toBeCloseTo(1, 6); // ½gt² with g=9.81 → t=1 for h=4.905
    expect(fallVelocity(4.905)).toBeCloseTo(STANDARD_GRAVITY, 6);
    expect(buoyantForce(0.001, 1000)).toBeCloseTo(9.81, 6); // 1 L of water
  });
});
