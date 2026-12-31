/** The decorations put themselves up in mid-December and away after the first ten days of January. */
export function inSeason(at: Date): boolean {
  const day = at.getDate();
  return at.getMonth() === 11 ? day >= 15 : at.getMonth() === 0 && day <= 10;
}

/** The new year being waited for, or in January the one that has just come, with the time left to it. */
export function newYear(at: Date): { year: number; left: number } {
  if (at.getMonth() === 0) return { year: at.getFullYear(), left: 0 };
  const year = at.getFullYear() + 1;
  return { year, left: new Date(year, 0, 1).getTime() - at.getTime() };
}

/** Whole days, hours, minutes and seconds; what is begun counts, so it reaches zero on the hour. */
export function split(ms: number): [days: number, hours: number, minutes: number, seconds: number] {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
}

/** Asked once: whoever keeps the app open past the season sees it go at the next start. */
export const SEASON = inSeason(new Date());
