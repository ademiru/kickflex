/** A preview never needs more than this; the largest one is the wide picture on Home. */
const TALLEST = 720;

/**
 * The smallest rendition that fills `pixels` of height without looking soft, or the tallest one a
 * preview may use. Renditions without a picture don't count; -1 when there is none with one.
 */
export function previewLevel(levels: readonly { height: number }[], pixels: number): number {
  let best = -1;
  levels.forEach(({ height }, i) => {
    if (height <= 0) return;
    if (best < 0) {
      best = i;
      return;
    }
    const now = levels[best].height;
    // A little scaling up can't be seen in motion.
    const want = Math.min(pixels * 0.85, TALLEST);
    if (now < want ? height > now && (height <= TALLEST || now <= 0) : height >= want && height < now) best = i;
  });
  return best;
}
