/** prefix-1, prefix-2, ... : the first one not already taken. */
export function uniqueId(prefix: string, taken: string[]): string {
  let n = 1;
  while (taken.includes(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export const round2 = (v: number) => Math.round(v * 100) / 100;
