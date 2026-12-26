/** Two pairs of bands on the hero grid, fading out as they reach the title. */
export function HeroCurve({ right = false }: { readonly right?: boolean }) {
  const id = right ? 'treble' : 'bass';
  const first = right ? 'var(--prism-high)' : 'var(--prism-low-mid)';
  const second = right ? 'var(--prism-low)' : 'var(--prism-high-mid)';
  const curve = right
    ? 'M0 64 C70 64 74 119 122 119 S196 24 245 24 S307 90 440 90'
    : 'M0 94 C62 94 82 20 142 20 S218 141 275 141 S327 90 440 90';
  return (
    <svg
      aria-hidden
      viewBox="0 0 440 180"
      className={`pointer-events-none absolute top-1/2 -z-10 hidden w-[calc(50%-17rem)] max-w-xl -translate-y-1/2 [mask-image:linear-gradient(to_right,black_60%,transparent)] lg:block ${right ? 'right-0 -scale-x-100' : 'left-0'}`}
    >
      <defs>
        <linearGradient id={id}>
          <stop offset="24%" stopColor={first} />
          <stop offset="68%" stopColor={second} />
        </linearGradient>
      </defs>
      <path d="M0 90H440" className="stroke-fd-foreground/25" strokeDasharray="3 5" />
      <path d={`${curve} H0 Z`} fill={`url(#${id})`} fillOpacity={0.12} />
      <path d={curve} stroke={`url(#${id})`} strokeWidth={2} fill="none" />
      <circle cx={right ? 122 : 142} cy={right ? 119 : 20} r={8} fill={first} />
      <circle cx={right ? 245 : 275} cy={right ? 24 : 141} r={8} fill={second} />
    </svg>
  );
}
