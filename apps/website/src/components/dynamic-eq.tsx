import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { factoryPresets } from '../../../plugin/factory-presets';
import { defaultBand } from '../../../plugin/src/bands/catalog';
import { response } from './filter-shapes';

// Show the settled gain of the factory de-esser, without starting the web audio host.
const preset = factoryPresets.find((item) => item.id === 'vocal-de-ess')!;
const { frequency, threshold, ratio, range, q, type } = { ...defaultBand, ...preset.bands[0] };
const db = (value: number) => value.toFixed(1).replace('-', '−');

// One decade on a logarithmic frequency axis, from 2 to 20 kHz.
const x = (hz: number) => 400 * Math.log10(hz / 2000);
const y = (gain: number) => 16 - gain * 16;
function bell(gain: number) {
  const filter = { kind: type, frequency, gain, q };
  return Array.from({ length: 161 }, (_, i) => {
    const hz = 2000 * 10 ** (i / 160);
    return `${i === 0 ? 'M' : 'L'}${i * 2.5} ${y(response(filter, hz)).toFixed(2)}`;
  }).join('');
}
const limit = bell(range);

function DeEsser() {
  const [level, setLevel] = useState(threshold + 5);
  const over = Math.max(0, level - threshold);
  const gain = Math.max(range, -over * (1 - 1 / ratio));

  return (
    <div className="rounded-2xl border bg-fd-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 font-medium">
        <span>{preset.name}</span>
        <output aria-label="Band gain" className="tabular-nums">
          {db(gain)} dB
        </output>
      </div>
      <svg viewBox="0 0 400 150" className="my-3 w-full" aria-hidden>
        {[3000, frequency, 15000].map((hz) => (
          <g key={hz}>
            <path d={`M${x(hz)} 0V125`} className="stroke-fd-border" />
            <text
              x={x(hz)}
              y={144}
              textAnchor="middle"
              className="fill-fd-muted-foreground text-sm"
            >
              {hz / 1000} kHz
            </text>
          </g>
        ))}
        <path d="M0 16H400" className="stroke-fd-muted-foreground" strokeDasharray="4 5" />
        <path d={`${limit} V16 H0 Z`} fill="var(--prism-low-mid)" opacity={0.15} />
        <path d={limit} fill="none" stroke="var(--prism-low-mid)" strokeDasharray="3 4" />
        <path d={bell(gain)} fill="none" strokeWidth="2.5" className="stroke-fd-foreground" />
        <circle
          cx={x(frequency)}
          cy={y(gain)}
          r="6"
          fill="var(--prism-low-mid)"
          className="stroke-fd-foreground"
          strokeWidth="2"
        />
      </svg>
      <label className="grid grid-cols-[1fr_auto] items-center gap-1 text-sm">
        Simulated band level
        <span className="tabular-nums" aria-hidden>
          {level} dBFS
        </span>
        <input
          type="range"
          className="col-span-2 h-7 w-full cursor-pointer accent-[var(--prism-low-mid)]"
          min={threshold - 10}
          max={threshold + 10}
          value={level}
          aria-valuetext={`${level} dBFS`}
          onChange={(event) => setLevel(event.currentTarget.valueAsNumber)}
        />
      </label>
    </div>
  );
}

export function DynamicEQ() {
  return (
    <section
      aria-labelledby="dynamics"
      className="grid items-center gap-6 pb-16 sm:pb-24 md:grid-cols-2 md:gap-12"
    >
      <div className="space-y-4 text-fd-muted-foreground">
        <h2
          id="dynamics"
          className="text-2xl font-semibold tracking-tight text-fd-foreground sm:text-3xl"
        >
          Dynamic EQ
        </h2>
        <p>
          Make a bell or shelf respond to the level in its own frequency range. Set the threshold,
          ratio, attack and release for each band, then drag the range handle to limit the boost or
          cut.
        </p>
        <p>
          Move the slider to see how {preset.name} softens sharp “s” sounds. Above {threshold} dBFS,
          the band starts cutting at {frequency / 1000} kHz, up to {Math.abs(range)} dB.
        </p>
        <Link
          className="inline-block text-fd-foreground underline underline-offset-4"
          to="/docs/$/"
          params={{ _splat: 'controls' }}
          hash="dynamics"
        >
          Explore the dynamics controls
        </Link>
      </div>
      <DeEsser />
    </section>
  );
}
