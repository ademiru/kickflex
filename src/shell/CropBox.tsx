import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cut, fits, maxZoom, saved, type Shape } from "../lib/crop";
import { t } from "../lib/i18n";
import { Button } from "../ui/common";
import { Slider } from "./Slider";

const MAX_BYTES = 4 * 1024 * 1024;
const asBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

/** Drag the picture, turn the wheel; what stands in the frame is what gets saved. */
export function CropBox({ file, shape, round, busy, onApply, onCancel }: {
  file: File;
  shape: Shape;
  round?: boolean;
  busy: boolean;
  onApply: (picture: Blob) => void;
  onCancel: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    let here = true;
    el.onload = () => {
      if (!here) return;
      if (!fits(el.naturalWidth, el.naturalHeight, shape)) {
        setWrong(t(`This picture is too small. At least ${shape.min} × ${Math.ceil(shape.min / shape.ratio)} pixels are needed.`, `Bu resim küçük. En az ${shape.min} × ${Math.ceil(shape.min / shape.ratio)} piksel gerekiyor.`));
      } else {
        setView({ zoom: 1, x: el.naturalWidth / 2, y: el.naturalHeight / 2 });
        setImg(el);
      }
    };
    el.onerror = () => here && setWrong(t("This file could not be opened as a picture.", "Bu dosya resim olarak açılamadı."));
    el.src = url;
    return () => {
      here = false;
      URL.revokeObjectURL(url);
    };
  }, [file, shape]);

  const crop = img && cut(img.naturalWidth, img.naturalHeight, shape, view.zoom, view.x, view.y);
  const most = img ? maxZoom(img.naturalWidth, img.naturalHeight, shape) : 1;
  /** The middle is kept where the cut really is, so a push against the edge is not saved up. */
  const go = (zoom: number, dx = 0, dy = 0) => {
    if (!img || !crop) return;
    const c = cut(img.naturalWidth, img.naturalHeight, shape, zoom, crop.x + crop.w / 2 + dx, crop.y + crop.w / shape.ratio / 2 + dy);
    setView({ zoom: Math.min(Math.max(1, zoom), most), x: c.x + c.w / 2, y: c.y + c.w / shape.ratio / 2 });
  };
  const latest = useRef(go);
  latest.current = go;
  const zoom = useRef(view.zoom);
  zoom.current = view.zoom;
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      latest.current(zoom.current * Math.exp(-e.deltaY / 600));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !crop || busy) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let [x, y] = [e.clientX, e.clientY];
    const move = (ev: PointerEvent) => {
      const k = crop.w / el.clientWidth;
      latest.current(zoom.current, (x - ev.clientX) * k, (y - ev.clientY) * k);
      [x, y] = [ev.clientX, ev.clientY];
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", move), { once: true });
  };

  const apply = async () => {
    if (!img || !crop) return;
    const [w, h] = saved(crop, shape);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, crop.x, crop.y, crop.w, crop.w / shape.ratio, 0, 0, w, h);
    // PNG keeps see-through parts and sharp edges, as long as Kick still takes its size.
    let picture = file.type === "image/png" ? await asBlob(canvas, "image/png") : null;
    if (!picture || picture.size > MAX_BYTES) picture = await asBlob(canvas, "image/jpeg", 0.93);
    if (picture) onApply(picture);
  };

  return (
    <div className="ce-crop" data-round={round ? "" : undefined}>
      {wrong ? <p className="ce-wrong" role="alert">{wrong}</p> : (
        <div ref={frame} className="ce-frame" style={{ aspectRatio: shape.ratio }} tabIndex={0} role="group"
          aria-label={t("Picture. Drag or use the arrow keys to move it.", "Resim. Sürükleyerek veya ok tuşlarıyla kaydır.")}
          onPointerDown={drag}
          onKeyDown={(e) => {
            const step = crop ? crop.w / 40 : 0;
            const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (!by) return;
            e.preventDefault();
            go(view.zoom, by[0], by[1]);
          }}>
          {img && crop && (
            <img src={img.src} alt="" draggable={false} style={{
              width: `${(img.naturalWidth / crop.w) * 100}%`,
              translate: `${(-crop.x / img.naturalWidth) * 100}% ${(-crop.y / img.naturalHeight) * 100}%`,
            }} />
          )}
        </div>
      )}
      <footer>
        {!wrong && <Slider label={t("Zoom", "Yakınlaştır")} className="slider-knobbed" value={most > 1 ? (view.zoom - 1) / (most - 1) : 0} step={0.05} onInput={(v) => go(1 + v * (most - 1))} />}
        <Button disabled={busy} onClick={onCancel}>{wrong ? t("Choose another", "Başka seç") : t("Cancel", "Vazgeç")}</Button>
        {!wrong && <Button variant="primary" disabled={busy || !img} onClick={() => void apply()}>{busy ? t("Uploading…", "Yükleniyor…") : t("Save", "Kaydet")}</Button>}
      </footer>
    </div>
  );
}
