/**
 * Which wearable feeds the game. WHOOP and Garmin measure similar things on different scales,
 * so the numbers the rules compare against, and the words the game uses, come from here.
 *
 * The choice is kept per phone (see storage.ts) and set once at start-up with setDevice().
 */
export type DeviceKind = 'whoop' | 'garmin';

export interface DeviceProfile {
  kind: DeviceKind;
  /** Brand name shown to the player. */
  name: string;
  /** The nightly sleep number: WHOOP sleep performance or Garmin sleep score, both 0-100. */
  sleepName: string;
  /** Unit after the sleep number. */
  sleepUnit: string;
  sleepGreen: number;
  sleepAmber: number;
  /** The morning readiness number: WHOOP recovery or Garmin Body Battery when you wake, both 0-100. */
  recoveryName: string;
  recoveryUnit: string;
  greenRecovery: number;
  /** How hard a single workout was: WHOOP strain (0-21) or Garmin aerobic Training Effect (0-5). */
  strainName: string;
  strainTargets: number[];
  /** Range for the test tools' strain slider. */
  strainMin: number;
  strainMax: number;
  strainStep: number;
  /** Where the player enters their weight. */
  weightSource: string;
}

export const DEVICES: Record<DeviceKind, DeviceProfile> = {
  whoop: {
    kind: 'whoop',
    name: 'WHOOP',
    sleepName: 'sleep performance',
    sleepUnit: '%',
    sleepGreen: 85,
    sleepAmber: 70,
    recoveryName: 'recovery',
    recoveryUnit: '%',
    // WHOOP itself calls 67% or more green.
    greenRecovery: 67,
    strainName: 'strain',
    strainTargets: [9.5, 11, 12.5],
    strainMin: 4,
    strainMax: 18,
    strainStep: 0.5,
    weightSource: 'the WHOOP app',
  },
  garmin: {
    kind: 'garmin',
    name: 'Garmin',
    sleepName: 'sleep score',
    sleepUnit: '',
    // Garmin rates a sleep score of 80+ "good" and 60-79 "fair".
    sleepGreen: 80,
    sleepAmber: 60,
    recoveryName: 'Body Battery on waking',
    recoveryUnit: '',
    greenRecovery: 70,
    // Garmin labels aerobic Training Effect 3.0+ "improving" and 4.0+ "highly improving".
    strainName: 'Training Effect',
    strainTargets: [3, 3.5, 4],
    strainMin: 0,
    strainMax: 5,
    strainStep: 0.1,
    weightSource: 'Garmin Connect',
  },
};

let current: DeviceProfile = DEVICES.whoop;

export function device(): DeviceProfile {
  return current;
}

export function setDevice(kind: DeviceKind | null | undefined): void {
  current = DEVICES[kind === 'garmin' ? 'garmin' : 'whoop'];
}

/** "84%" for WHOOP, "84" for Garmin. */
export function sleepValue(n: number | undefined): string {
  return n == null ? '?' : `${Math.round(n)}${current.sleepUnit}`;
}

/** "67%" for WHOOP, "70" for Garmin. */
export function recoveryValue(n: number): string {
  return `${Math.round(n)}${current.recoveryUnit}`;
}

/** Strain or Training Effect: "11", "9.5", "3.5". */
export function strainValue(n: number): string {
  return String(Math.round(n * 10) / 10);
}
