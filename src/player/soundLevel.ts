/** From this height on Kick passes the streamer's own sound through; below, it is squeezed to about a third. */
const FULL_SOUND = 480;

/** The smallest stream that still has the streamer's own sound, or the largest there is. */
export function soundLevel(levels: readonly { height: number; bitrate: number }[]): number {
  let best = 0;
  levels.forEach((l, i) => {
    const b = levels[best];
    const full = l.height >= FULL_SOUND;
    if (full !== b.height >= FULL_SOUND ? full : full ? l.bitrate < b.bitrate : l.bitrate > b.bitrate) best = i;
  });
  return best;
}
