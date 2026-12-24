export function isFdiTooth(tooth: number): boolean {
  return /^(?:[1-4][1-8]|[5-8][1-5])$/.test(String(tooth));
}
export function toothArches(primary: boolean): number[][] {
  const quadrant = (q: number, reverse: boolean) => {
    const teeth = Array.from({ length: primary ? 5 : 8 }, (_, i) => q * 10 + i + 1);
    return reverse ? teeth.reverse() : teeth;
  };
  const q = primary ? 5 : 1;
  return [
    [...quadrant(q, true), ...quadrant(q + 1, false)],
    [...quadrant(q + 3, true), ...quadrant(q + 2, false)],
  ];
}

// FDI chart viewed from in front of the patient. Templates show typical
// root patterns, not a patient-specific radiograph. Primary teeth have no premolars.
export function toothSymbol(tooth: number): string {
  const quadrant = Math.floor(tooth / 10);
  const upper = [1, 2, 5, 6].includes(quadrant);
  const position = tooth % 10;
  if (position === 1) return upper ? 'incisor' : 'narrow-incisor';
  if (position === 2) return 'lateral-incisor';
  if (position === 3) return 'canine';
  if (quadrant <= 4 && position <= 5)
    return upper && position === 4 ? 'premolar' : 'single-premolar';
  return upper ? 'molar' : 'lower-molar';
}
