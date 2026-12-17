import { resolveBackground } from '@app-template/services/screenBackground';

/** Designer canvas: the screen's decoration shapes behind the components (same shapes as the app). */
export default function CanvasDecoration({ background }) {
  const deco = resolveBackground(background)?.decoration;
  if (!deco) return null;
  return (
    <svg
      className={`canvas-decoration ${deco.anchor === 'bottom' ? 'is-bottom' : ''}`}
      viewBox="0 0 360 240"
      preserveAspectRatio={deco.anchor === 'bottom' ? 'xMidYMax slice' : 'xMidYMin slice'}
      aria-hidden="true"
    >
      {deco.paths.map((p, i) => (
        <path key={`p${i}`} d={p.d} fill={p.color} />
      ))}
      {deco.circles.map((c, i) => (
        <circle key={`c${i}`} cx={c.cx} cy={c.cy} r={c.r} fill={c.color} />
      ))}
    </svg>
  );
}
