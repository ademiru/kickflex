/** Which part of a picture goes into a frame. Everything is in the picture's own pixels. */
export type Shape = { ratio: number; /** The least width Kick takes. */ min: number; /** Wider than this it is made smaller. */ max: number };
export type Crop = { x: number; y: number; w: number };

/** The widest cut of the frame's proportions that the picture holds. */
export const widest = (w: number, h: number, ratio: number) => Math.min(w, h * ratio);

/** Zoom 1 shows as much as fits; the most is where the cut is only just large enough for Kick. */
export const maxZoom = (w: number, h: number, { ratio, min }: Shape) => Math.max(1, Math.min(8, widest(w, h, ratio) / min));

export const fits = (w: number, h: number, { ratio, min }: Shape) => widest(w, h, ratio) >= min;

/** Moves and sizes a cut around its middle without leaving the picture. */
export function cut(w: number, h: number, shape: Shape, zoom: number, cx: number, cy: number): Crop {
  const width = widest(w, h, shape.ratio) / Math.min(Math.max(1, zoom), maxZoom(w, h, shape));
  const height = width / shape.ratio;
  return { x: Math.min(Math.max(0, cx - width / 2), w - width), y: Math.min(Math.max(0, cy - height / 2), h - height), w: width };
}

/** The size it is saved in: never enlarged. */
export const saved = (crop: Crop, { ratio, max }: Shape): [number, number] => {
  const w = Math.round(Math.min(crop.w, max));
  return [w, Math.round(w / ratio)];
};
