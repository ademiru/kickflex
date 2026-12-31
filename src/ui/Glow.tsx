import { useEffect, useRef, useState } from "react";

const W = 96;
const H = 54;

/** A picture's own light, for behind it. Softened once and tiny: a live filter would be worked out again with every frame of the video above it. */
export function Glow({ src }: { src: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const ctx = ref.current?.getContext("2d");
      if (!ctx) return;
      ctx.filter = "blur(3px) saturate(1.25) brightness(.36)";
      // Past the edges, which the blur would leave see-through.
      ctx.drawImage(img, -8, -5, W + 16, H + 10);
      setShown(src);
    };
    img.src = src;
    return () => { img.onload = null; };
  }, [src]);
  return <canvas ref={ref} key={src} width={W} height={H} className="featured-glow" hidden={shown !== src} aria-hidden="true" />;
}
