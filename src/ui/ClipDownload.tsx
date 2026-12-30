import type { Clip } from "../api/types";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { downloadClip, grabs, pauseGrab, reveal } from "../state/grabs";
import { IconButton } from "./common";

export function ClipDownload({ clip }: { clip: Clip }) {
  const job = useStore(grabs, (s) => s.list.find((g) => g.clipId === clip.id));
  const running = job?.state === "running";
  const paused = job?.state === "paused";
  const saved = job?.state === "done" && job.path;
  const percent = job?.total ? Math.min(99, Math.floor(100 * job.seconds / job.total)) : null;
  const label = saved ? t("Show clip in folder", "Klibi klasörde göster")
    : paused ? t("Resume download", "İndirmeyi sürdür")
    : running ? t("Pause download", "İndirmeyi duraklat")
    : t("Download clip in original quality", "Klibi orijinal kalitede indir");
  return (
    <IconButton
      className="clip-download" variant="glyph" data-state={job?.state}
      icon={saved ? "check" : paused ? "play" : running ? "pause" : "download"}
      tip={(running || paused) && percent !== null ? `${label} · ${percent}%` : label}
      onClick={() => {
        if (saved) reveal(saved);
        else if (running || paused) pauseGrab(job.id, running);
        else downloadClip(clip);
      }}
    />
  );
}
