export type ExtrapolateType = 'extend' | 'clamp' | 'identity';

export interface InterpolateOptions {
  extrapolateLeft?: ExtrapolateType;
  extrapolateRight?: ExtrapolateType;
  /** Applied to the 0..1 progress within the active segment. */
  easing?: (t: number) => number;
}

/**
 * Maps `input` from `inputRange` to `outputRange` with linear interpolation
 * between the matching pair of stops. `inputRange` must be strictly increasing.
 * This is the one place Phase 0 compositions are allowed to do raw frame math;
 * from Phase 1 on, prefer motion-kernel components built on useSeekedTimeline.
 */
export function interpolate(
  input: number,
  inputRange: number[],
  outputRange: number[],
  options: InterpolateOptions = {}
): number {
  const { easing, extrapolateLeft = 'extend', extrapolateRight = 'extend' } = options;

  if (inputRange.length !== outputRange.length) {
    throw new Error('interpolate(): inputRange and outputRange must have the same length.');
  }
  if (inputRange.length < 2) {
    throw new Error('interpolate(): ranges must have at least 2 elements.');
  }

  const n = inputRange.length;

  // Locate the active segment [i, i+1].
  let i = 0;
  if (input <= (inputRange[0] as number)) {
    i = 0;
  } else if (input >= (inputRange[n - 1] as number)) {
    i = n - 2;
  } else {
    while (i < n - 2 && (inputRange[i + 1] as number) <= input) i++;
  }

  const inMin = inputRange[i] as number;
  const inMax = inputRange[i + 1] as number;
  const outMin = outputRange[i] as number;
  const outMax = outputRange[i + 1] as number;

  let t = inMax === inMin ? 0 : (input - inMin) / (inMax - inMin);
  if (easing) t = easing(t);
  let result = outMin + t * (outMax - outMin);

  if (input < (inputRange[0] as number)) {
    if (extrapolateLeft === 'clamp') result = outputRange[0] as number;
    else if (extrapolateLeft === 'identity') result = input;
  }
  if (input > (inputRange[n - 1] as number)) {
    if (extrapolateRight === 'clamp') result = outputRange[n - 1] as number;
    else if (extrapolateRight === 'identity') result = input;
  }

  return result;
}
