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
