export type StepIcon =
  | 'straight'
  | 'left'
  | 'right'
  | 'slight-left'
  | 'slight-right'
  | 'uturn'
  | 'arrive'
  | 'depart';

export interface Step {
  instruction: string;
  distance: number;
  duration: number;
  icon: StepIcon;
}

/**
 * Convert a raw OSRM step into a human-readable instruction.
 * Pure function — covered by unit tests.
 */
export function humanizeStep(step: {
  maneuver?: { type?: string; modifier?: string };
  name?: string;
  distance?: number;
  duration?: number;
}): Step {
  const m = step.maneuver ?? {};
  const type = m.type ?? '';
  const modifier = m.modifier ?? '';
  const name = step.name || 'the path';

  let icon: StepIcon = 'straight';
  if (type === 'depart') icon = 'depart';
  else if (type === 'arrive') icon = 'arrive';
  else if (modifier.includes('uturn')) icon = 'uturn';
  else if (modifier.includes('slight left')) icon = 'slight-left';
  else if (modifier.includes('slight right')) icon = 'slight-right';
  else if (modifier.includes('left')) icon = 'left';
  else if (modifier.includes('right')) icon = 'right';

  let instruction = 'Continue';
  if (type === 'depart') instruction = `Head ${modifier || 'out'} on ${name}`;
  else if (type === 'arrive') instruction = 'Arrive at destination';
  else if (type === 'turn') instruction = `Turn ${modifier} onto ${name}`;
  else if (type === 'new name') instruction = `Continue onto ${name}`;
  else if (type === 'merge') instruction = `Merge ${modifier} onto ${name}`;
  else if (type === 'roundabout') instruction = 'Take the roundabout';
  else if (type === 'fork') instruction = `Keep ${modifier} at the fork`;
  else if (type === 'end of road') instruction = `Turn ${modifier} onto ${name}`;
  else instruction = `Continue on ${name}`;

  return {
    instruction,
    distance: step.distance ?? 0,
    duration: step.duration ?? 0,
    icon,
  };
}

export function haversine(a: [number, number], b: [number, number]) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
