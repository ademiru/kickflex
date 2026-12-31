import { useEffect, useRef } from "react";
import { onBeat } from "./clock";

type Flake = { x: number; y: number; size: number; fall: number; sway: number; at: number; alpha: number; turn: number };

const SPRITE = 48;
const sprite = (paint: (ctx: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(SPRITE / 2, SPRITE / 2);
  paint(ctx);
  return canvas;
};
/** A soft ball, and a six-armed crystal for the few that fall close by. Drawn once, then only copied. */
let sprites: { ball: HTMLCanvasElement; crystal: HTMLCanvasElement } | undefined;
const drawn = () => sprites ??= {
  ball: sprite((ctx) => {
    const soft = ctx.createRadialGradient(0, 0, 0, 0, 0, SPRITE / 2);
    soft.addColorStop(0, "#f4f9fc");
    soft.addColorStop(0.45, "rgb(236 244 250 / 0.85)");
    soft.addColorStop(1, "rgb(230 240 248 / 0)");
    ctx.fillStyle = soft;
    ctx.fillRect(-SPRITE / 2, -SPRITE / 2, SPRITE, SPRITE);
  }),
  crystal: sprite((ctx) => {
    ctx.strokeStyle = "#e8f1f8";
    ctx.lineCap = "round";
    for (let arm = 0; arm < 6; arm++) {
      ctx.rotate(Math.PI / 3);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -21);
      ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (const [at, long] of [[9, 6], [15, 4.5]]) {
        ctx.moveTo(-long, -at - long * 0.8);
        ctx.lineTo(0, -at);
        ctx.lineTo(long, -at - long * 0.8);
      }
      ctx.stroke();
    }
  }),
};

/**
 * Snow behind whatever its box holds. Each box draws its own, so nothing ever lies over a video:
 * a canvas above one would also take it out of the display's direct path.
 */
export function Snow({ per = 10_000 }: { /** Pixels of area for each flake. */ per?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let flakes: Flake[] = [];
    let w = 0;
    let h = 0;
    const flake = (y: number): Flake => {
      // Most of it is far away: small, slow and faint.
      const near = Math.random() ** 1.7;
      const crystal = near > 0.8;
      return {
        x: Math.random() * w, y, size: crystal ? 8 + (near - 0.8) * 18 : 2.4 + near * 4.2, fall: 11 + near * 27, sway: 5 + Math.random() * 12,
        at: Math.random() * 6.3, alpha: crystal ? 0.5 : 0.3 + near * 0.45, turn: crystal ? (Math.random() - 0.5) * 0.9 : 0,
      };
    };
    const paint = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      const { ball, crystal } = drawn();
      const k = devicePixelRatio;
      for (const f of flakes) {
        f.y += f.fall * dt;
        f.at += dt * 0.7;
        if (f.y > h + 12) Object.assign(f, flake(-12));
        ctx.globalAlpha = f.alpha;
        const x = f.x + Math.sin(f.at) * f.sway;
        if (!f.turn) {
          ctx.drawImage(ball, x - f.size / 2, f.y - f.size / 2, f.size, f.size);
          continue;
        }
        const [c, s] = [Math.cos(f.at * f.turn) * k, Math.sin(f.at * f.turn) * k];
        ctx.setTransform(c, s, -s, c, x * k, f.y * k);
        ctx.drawImage(crystal, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.setTransform(k, 0, 0, k, 0, 0);
      }
    };
    const ro = new ResizeObserver(() => {
      w = canvas.offsetWidth;
      h = canvas.offsetHeight;
      const k = devicePixelRatio;
      canvas.width = w * k;
      canvas.height = h * k;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const count = Math.min(130, Math.round((w * h) / per));
      flakes = flakes.filter((f) => f.x < w && f.y < h).slice(0, count);
      while (flakes.length < count) flakes.push(flake(Math.random() * h));
      paint(0);
    });
    ro.observe(canvas);
    const off = onBeat(paint);
    return () => {
      off();
      ro.disconnect();
    };
  }, [per]);
  return <canvas ref={ref} className="ny-snow" aria-hidden="true" />;
}
