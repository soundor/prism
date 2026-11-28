<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/soundor-prism-logo-on-dark.svg">
  <img alt="Soundor Prism" src="assets/brand/svg/soundor-prism-logo.svg" height="64">
</picture>

A parametric equalizer with up to 24 bands and a real-time spectrum analyzer:
shape the sound directly on the response graph, and see what it does to the
signal. Built with [Soundor](https://soundor.dev).

[Website](https://prism.soundor.dev) · [Try it in the browser](https://prism.soundor.dev/demo) · [Download](https://github.com/soundor/prism/releases/latest)

[![Verify](https://github.com/soundor/prism/actions/workflows/verify.yml/badge.svg)](https://github.com/soundor/prism/actions/workflows/verify.yml)

![Soundor Prism's interface: an EQ curve with five numbered bands over a live spectrum, a band inspector below, and input and output meters.](preview.webp)

## Features

- **Up to 24 bands.** Bell, low and high shelf, low and high cut (6 to
  48 dB/oct), notch, and band pass, from 10 Hz to 30 kHz.
- **Stereo, left, right, mid, or side.** Each band processes the channel you
  choose, with per-band bypass and solo.
- **Edit on the graph.** Add, drag, and shape bands on the response graph,
  select several with a rectangle and move them together, or fine-tune them in
  the inspector below it.
- **Spectrum analysis.** A pre- and post-EQ spectrum analyzer with freeze and
  settings, a spectrogram, a pitch keyboard, and a phase view.
- **Presets, undo, and A/B.** Factory presets, undo and redo for every edit,
  and two setups to compare, saved with your project.
- **Input, output, and metering.** Input and output gain, a global bypass, and
  output meters with clip indicators.
- **One scalable layout.** A 1200 × 720 editor, scaled as a whole from 75 % to
  200 %.

## Getting Started

### Formats and platforms

| Format | Platforms                 |
| ------ | ------------------------- |
| VST3   | Linux x86-64, Windows x64 |
| Web    | Tested in Chromium        |

macOS builds are not released yet.

### Install

Download the zip for your platform from
[the latest release](https://github.com/soundor/prism/releases/latest), and
unzip `Soundor Prism.vst3` into your VST3 folder: `~/.vst3` on Linux,
`C:\Program Files\Common Files\VST3` on Windows. Then rescan plugins in your
DAW.

`SHA256SUMS` in the release lists each zip's checksum, and
`gh attestation verify <zip> --repo soundor/prism` checks that this
repository's release workflow built it.

### Try it in the browser

Open [prism.soundor.dev/demo](https://prism.soundor.dev/demo), press **Play**
for the included synth loop, and double-click the graph to add a band.

## Documentation

The user guide, controls, analyzer, and keyboard shortcuts are at
[prism.soundor.dev/docs](https://prism.soundor.dev/docs).

## Development

Use Node.js 24 (exact version in [`.nvmrc`](.nvmrc)) with Corepack, which
provides the pnpm version pinned in [`package.json`](package.json). Install
Rust with `rustup`; [`rust-toolchain.toml`](apps/plugin/rust-toolchain.toml)
requests stable Rust with `rustfmt` and the `wasm32-unknown-unknown` target.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check          # format, lint, types, UI and DSP tests, and the static site build
pnpm dev            # the plugin in Soundor's web runtime
pnpm build:vst3     # apps/plugin/.soundor/dist/vst3/Soundor Prism.vst3
pnpm test:e2e       # the browser build and its audio in Chromium
pnpm test:vst3      # the VST3 in Soundor's VST3 host (xvfb-run -a without a display)
pnpm bench:rust     # CPU at the heaviest load: 24 steep gliding bands at 192 kHz
pnpm website        # the website, at localhost:3000
```

`apps/plugin` is the plugin: its configuration and factory presets, the React
editor in `src/`, and the Rust processor. `apps/website` is the site, with the
docs and the browser demo. Before the first browser tests, install Chromium
with `pnpm --filter prism exec playwright install --with-deps chromium`.
Releases and the website's deployment are described in
[RELEASING.md](RELEASING.md).

## Contributing

Contributions, bug reports, and ideas are welcome. Open an
[issue](https://github.com/soundor/prism/issues) to discuss a change before a
large pull request.

## Ecosystem

| Project                                                     | Description                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| [Soundor](https://github.com/soundor/soundor)               | A framework for building audio plugins with React, TypeScript, and Rust. |
| [Soundor Components](https://github.com/soundor/components) | A UI component library designed for audio applications.                  |
| [Soundor Icons](https://github.com/soundor/icons)           | Open-source icon collections for Soundor applications.                   |
| [Soundor Orbit](https://github.com/soundor/orbit)           | A three-voice stereo delay.                                              |
| **Soundor Prism**                                           | A parametric equalizer with real-time spectrum analysis.                 |

## License & Branding

Soundor Prism is licensed under the
[GNU Affero General Public License v3](LICENSE) (AGPL-3.0-only), Copyright (c)
2026-present Dmitrii Balakin.

The Soundor and Soundor Prism names and logos identify the official project.
You are free to study, change, and redistribute Prism's code under the AGPL;
please give a fork its own name and logo rather than presenting it as an
official Soundor release. The logo files are in [`assets/brand`](assets/brand),
with an [asset guide](assets/brand/README.md). See
[BRANDING.md](BRANDING.md), the
[Soundor Brand Guidelines](https://soundor.dev/brand), and the
[Privacy Policy](https://soundor.dev/privacy).
