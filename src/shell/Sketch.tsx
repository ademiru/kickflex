type Box = [x: number, y: number, w: number, h: number];

/** A window in miniature: where the picture and the chat stand in it. */
export function Sketch({ video, chat, rail }: { video: Box; chat?: Box; rail?: boolean }) {
  const [x, y, w, h] = video;
  return (
    <svg className="sketch" viewBox="0 0 64 36" aria-hidden="true">
      <rect className="sk-page" width="64" height="36" rx="4" />
      {rail && <rect className="sk-soft" x="2" y="2" width="10" height="32" rx="2" />}
      <rect className="sk-video" x={x} y={y} width={w} height={h} rx="2" />
      <path className="sk-play" d={`M${x + w / 2 - 2} ${y + h / 2 - 3}v6l5-3z`} />
      {chat && <g>
        <rect className="sk-chat" x={chat[0]} y={chat[1]} width={chat[2]} height={chat[3]} rx="2" />
        {Array.from({ length: Math.floor((chat[3] - 3) / 5) }, (_, i) => (
          <rect key={i} className="sk-line" x={chat[0] + 2.5} y={chat[1] + 3 + i * 5} width={(chat[2] - 5) * [1, 0.65, 0.85][i % 3]} height="2" rx="1" />
        ))}
      </g>}
    </svg>
  );
}
