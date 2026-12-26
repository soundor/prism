<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/soundor-prism-logo-on-dark.svg">
  <img alt="Soundor Prism" src="assets/brand/svg/soundor-prism-logo.svg" height="64">
</picture>

A free, open-source dynamic equalizer with up to 24 bands and a real-time
spectrum analyzer. Shape the sound directly on the response graph, let bands
react to its level, and hear exactly what the EQ changes. Built with
[Soundor](https://soundor.dev).

[Website](https://prism.soundor.dev) · [Try it in the browser](https://prism.soundor.dev/demo) · [Download](https://github.com/soundor/prism/releases/latest)

[![Verify](https://github.com/soundor/prism/actions/workflows/verify.yml/badge.svg)](https://github.com/soundor/prism/actions/workflows/verify.yml)

![Soundor Prism's interface: an EQ curve with five numbered bands over a live spectrum, a dynamic bell cutting at 240 Hz with its range shaded, a band inspector with dynamics controls below, and input and output meters.](preview.webp)

## Features

### Equalizer

- **Up to 24 bands.** Bell, low and high shelf, low and high cut (6 to
  48 dB/oct), notch, and band pass, from 10 Hz to 30 kHz, with up to ±30 dB of
  gain.
- **Dynamic EQ.** Bells and shelves can move their gain with the level of the
  sound, each with its own range, threshold, ratio, attack, and release. A live
  meter and the moving curve show what they do, with no added latency.
- **Stereo, left, right, mid, or side.** Each band processes the channel you
  choose.
- **Edit on the graph.** Double-click to add a band, drag to shape it, and
  scroll to change its Q. Select several to move them together, or fine-tune
  them in the inspector.

### Listen and compare

- **Delta listening.** Hear only what the EQ changes, or only what one soloed
  band changes.
- **Solo and bypass.** Solo a band to hear the part of the spectrum it shapes,
  and bypass one band or the whole EQ.
- **Auto Gain.** Makes up for the level the EQ curve adds or removes, so you
  can judge the tone rather than the loudness.
- **A/B and undo.** Two separate setups to compare, both saved with your
  project, and undo and redo for every edit.

### Presets

- **25 factory presets.** Static and dynamic starting points for vocals, drums,
  bass, guitar, piano, mixes, and masters.
- **Your own presets.** Save them, star favorites, and share them as `.prism`
  files.
- **Preset browser.** Search presets, see their curves, and audition them
  without touching your current settings.

### Analyze

- **Spectrum analyzer.** Pre- and post-EQ spectra with freeze, peak hold, and
  adjustable FFT size, window, smoothing, response, tilt, and floor.
- **More views.** A spectrogram, a pitch keyboard to match bands to notes, and
  the phase response.
- **Metering.** Input and output gain, and output peak meters with clip
  indicators.

### Interface

- **Light and dark themes.** Prism remembers your choice in every project.
- **One scalable layout.** A 1200 × 720 editor, scaled as a whole from 75 % to
  200 %.
- **Keyboard control.** Move, delete, and open the actions of a band without a
  mouse.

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
for the piano, and double-click the graph to add a band. The host's settings
have other sources to try, including a drum loop, a guitar, pink noise, a sine
sweep, your own audio file, and your microphone.

## Documentation

The user guide, with every control, dynamics, presets, the analyzer, and
keyboard shortcuts, is at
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
