import { t } from "../lib/i18n";
import { SEASON } from "../lib/season";
import { prefs, usePref } from "../state/prefs";

/** Shows or hides the sidebar. Drawn on the logo's own grid: its height, its strokes, its light from above. */
export function RailToggle() {
  const open = usePref("sidebarOpen");
  const red = usePref("theme") === "noel" && SEASON;
  const [fill, light, shade] = red ? ["#e0313c", "#ff8078", "#8c1320"] : ["#53fc18", "#b6f51a", "#249e0a"];
  const label = open ? t("Hide sidebar", "Kenar çubuğunu gizle") : t("Show sidebar", "Kenar çubuğunu göster");
  return (
    <button type="button" className="tb-rail" aria-expanded={open} aria-label={label} data-tip={label} data-tip-side="bottom" onClick={() => prefs.set({ sidebarOpen: !open })}>
      <svg width="31.500" height="27" viewBox="0 0 21 18" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#a9bdd0" d="M20 0h1v18h-1zM0 16h20v2H0zM4 4h12v2H4zM4 6h1v6H4z" />
        <g className="tb-rail-fill"><path fill={fill} d="M4 4h5v8H4z" /><path fill={light} d="M4 4h5v1H4z" /><path fill={shade} d="M9 4h1v8H9z" /></g>
        <path fill="#fff" d="M0 0h20v4H0zM0 12h20v4H0zM0 4h4v8H0zM16 4h4v8h-4z" />
      </svg>
    </button>
  );
}
