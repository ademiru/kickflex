// The local overlay shares the main WebView's origin and saved preferences.
function celebrate() {
  if (localStorage.getItem("kicik.holiday") === "false") return;
  const now = new Date();
  const year = now.getFullYear() + Number(now.getMonth() === 11);
  const midnight = new Date(year, 0, 1).getTime();
  const key = "kicik.midnight";
  if (localStorage.getItem(key) === String(year)) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const count = document.getElementById("count");
  let digit = 0;
  function tick() {
    const left = midnight - Date.now();
    if (left > 7000 || left < -60000) { count.textContent = ""; return; }
    if (left <= 0) {
      count.textContent = "";
      if (localStorage.getItem("kicik.holiday") !== "false") fireworks(year, key, calm, count);
      return;
    }
    const next = Math.ceil(left / 1000);
    if (calm.matches || localStorage.getItem("kicik.holiday") === "false") {
      count.textContent = "";
    } else if (next <= 3 && digit !== next) {
      digit = next;
      count.textContent = String(next);
      count.animate([
        { opacity: 0, transform: "scale(1.35)" },
        { opacity: 1, transform: "scale(1)", offset: .18 },
        { opacity: 1, transform: "scale(.92)", offset: .78 },
        { opacity: 0, transform: "scale(.75)" },
      ], { duration: left - (next - 1) * 1000, fill: "forwards" });
    }
    setTimeout(tick, Math.min(100, left - (next - 1) * 1000));
  }
  tick();
}

function fireworks(year, key, calm, count) {
  localStorage.setItem(key, String(year));
  const tr = localStorage.getItem("kicik.language") === '"tr"';
  document.documentElement.lang = tr ? "tr" : "en";
  document.querySelector("strong").textContent = tr ? "Mutlu yıllar!" : "Happy New Year!";
  document.querySelector("span").textContent = tr
    ? year + " sana güzel anılar getirsin."
    : "Here’s to new memories in " + year + ".";
  const card = document.querySelector("aside");
  card.hidden = false;
  setTimeout(() => { card.hidden = true; }, 8000);

  if (calm.matches) return;
  count.className = "welcome";
  count.textContent = String(year);
  count.animate([
    { opacity: 0, transform: "scale(.48)" },
    { opacity: 1, transform: "scale(1.08)", offset: .16 },
    { opacity: 1, transform: "scale(1)", offset: .65 },
    { opacity: 0, transform: "scale(1.18)" },
  ], { duration: 2300, fill: "forwards" });
  setTimeout(() => { count.textContent = ""; }, 2300);
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const palette = ["#78ff68", "#ffcd59", "#67deff", "#ff80b6", "#be99ff"];
  // Launch time, position at the apex, radius and colour.
  const shells = [
    [-.68, .23, .32, .19, 0], [-.68, .75, .26, .2, 1], [.35, .49, .2, .14, 2],
    [1.85, .13, .48, .12, 3], [2.2, .86, .44, .14, 4], [2.9, .36, .3, .21, 1],
    [3.6, .66, .32, .19, 0], [4.46, .18, .28, .16, 2], [4.55, .8, .23, .17, 3],
    [4.9, .49, .28, .24, 1],
  ].map(([start, x, y, radius, color]) => ({
    start, x, y, radius, color: palette[color],
    stars: Array.from({ length: 94 }, (_, i) => {
      const angle = i * 2.4;
      const speed = .32 + Math.random() * .68;
      return { dx: speed * Math.cos(angle), dy: speed * Math.sin(angle), life: 1 + Math.random() * .96 };
    }),
  }));

  const start = performance.now();
  function draw(now) {
    const time = (now - start) / 1000;
    const w = innerWidth, h = innerHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    if (calm.matches || time > 7.6) return;
    ctx.globalCompositeOperation = "lighter";
    for (const shell of shells) {
      const age = time - shell.start - .68;
      if (age < -.68 || age > 2) continue;
      const x = shell.x * w, y = shell.y * h;
      const r = Math.min(w, h) * shell.radius;
      if (age < 0) {
        for (let i = 0; i < 17; i++) {
          const t = (i * .008 - age) / .68;
          ctx.globalAlpha = 1 - i / 17;
          ctx.fillStyle = i ? shell.color : "white";
          ctx.fillRect(x - 1, y + (h - y) * t * t, 3, 5);
        }
        continue;
      }
      if (age < .5) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, shell.color);
        glow.addColorStop(1, "transparent");
        ctx.globalAlpha = .45 * (1 - age * 2);
        ctx.fillStyle = glow;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (const [i, star] of shell.stars.entries()) {
        if (age > star.life) continue;
        for (let j = 0; j < 5; j++) {
          const t = Math.max(0, age - j * .022);
          const distance = r * (1 - Math.exp(-2.55 * t));
          const size = j ? 2 : 3;
          ctx.globalAlpha = (1 - j / 5) * Math.min(1, (star.life - age) * 1.6);
          ctx.fillStyle = i % 6 && age > .065 ? shell.color : "#fff7df";
          ctx.fillRect(Math.round(x + distance * star.dx), Math.round(y + distance * star.dy + r * .2 * t * t), size, size);
        }
      }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
celebrate();
