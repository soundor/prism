// Factory presets as band lists. soundor.config.ts turns each into a complete
// parameter snapshot: bands fill slots 1, 2, 3… in order, and every other slot
// keeps its defaults (inactive).

import type { BandSettings } from './src/bands/catalog';

type BandSpec = Partial<BandSettings> & Pick<BandSettings, 'type' | 'frequency'>;

export interface FactoryPreset {
  id: string;
  name: string;
  autoGain?: boolean;
  bands: readonly BandSpec[];
}

// Keep the order and ids stable once released: hosts list programs in config
// order, and may store a program's index.
export const factoryPresets: readonly FactoryPreset[] = [
  { id: 'init', name: 'Init', bands: [] },
  {
    id: 'vocal-presence',
    name: 'Vocal Presence',
    bands: [
      { type: 'lowCut', frequency: 85, q: 0.707, slope: 'db24' },
      { type: 'bell', frequency: 240, gain: -3.2, q: 1.4 },
      { type: 'bell', frequency: 3100, gain: 2.6, q: 0.9 },
      { type: 'notch', frequency: 6400, q: 6, channel: 'mid' },
      { type: 'highShelf', frequency: 11_500, gain: 3.4, q: 0.7 },
    ],
  },
  {
    id: 'kick-tighten',
    name: 'Kick Tighten',
    bands: [
      { type: 'lowShelf', frequency: 55, gain: 3, q: 0.8 },
      { type: 'bell', frequency: 380, gain: -5, q: 2.2 },
      { type: 'bell', frequency: 3800, gain: 3.5, q: 1.6 },
    ],
  },
  {
    id: 'gentle-master',
    name: 'Gentle Master',
    bands: [
      { type: 'lowCut', frequency: 24, q: 0.707, slope: 'db12' },
      { type: 'lowShelf', frequency: 90, gain: 1.2, q: 0.6 },
      { type: 'bell', frequency: 2200, gain: -0.8, q: 0.8 },
      { type: 'highShelf', frequency: 12_000, gain: 1.5, q: 0.6, channel: 'side' },
    ],
  },
  {
    id: 'rumble-cleanup',
    name: 'Rumble Cleanup',
    bands: [
      { type: 'lowCut', frequency: 40, q: 0.707, slope: 'db48' },
      { type: 'bell', frequency: 180, gain: -2, q: 1.2 },
    ],
  },

  // Vocals and speech
  {
    id: 'vocal-de-ess',
    name: 'Vocal De-ess',
    bands: [
      {
        type: 'bell',
        frequency: 6800,
        q: 2,
        dynamic: true,
        range: -6,
        threshold: -30,
        ratio: 4,
        attack: 0.8,
        release: 65,
      },
    ],
  },
  {
    id: 'vocal-air',
    name: 'Vocal Air',
    autoGain: true,
    bands: [
      {
        type: 'bell',
        frequency: 3600,
        q: 1.6,
        dynamic: true,
        range: -2.5,
        threshold: -26,
        ratio: 2,
        attack: 4,
        release: 90,
      },
      { type: 'highShelf', frequency: 10_000, gain: 4, q: 0.65 },
    ],
  },
  {
    id: 'vocal-proximity',
    name: 'Vocal Proximity',
    bands: [
      { type: 'lowCut', frequency: 65, slope: 'db12' },
      {
        type: 'lowShelf',
        frequency: 190,
        q: 0.8,
        dynamic: true,
        range: -5,
        threshold: -19,
        ratio: 2.5,
        attack: 12,
        release: 180,
      },
    ],
  },
  {
    id: 'speech-clarity',
    name: 'Speech Clarity',
    bands: [
      { type: 'lowCut', frequency: 80, slope: 'db24' },
      { type: 'bell', frequency: 320, gain: -2.5, q: 1.2 },
      { type: 'bell', frequency: 2600, gain: 2, q: 0.85 },
    ],
  },

  // Drums and percussion
  {
    id: 'snare-crack',
    name: 'Snare Crack',
    bands: [
      { type: 'bell', frequency: 200, gain: 1.5, q: 1.3 },
      { type: 'bell', frequency: 750, gain: -2.5, q: 2 },
      {
        type: 'bell',
        frequency: 4400,
        q: 1.1,
        dynamic: true,
        range: 3,
        threshold: -21,
        ratio: 2,
        attack: 0.5,
        release: 45,
      },
    ],
  },
  {
    id: 'cymbal-control',
    name: 'Cymbal Control',
    bands: [
      {
        type: 'highShelf',
        frequency: 7500,
        q: 0.7,
        dynamic: true,
        range: -4,
        threshold: -24,
        ratio: 2.5,
        attack: 2,
        release: 140,
      },
    ],
  },
  {
    id: 'drum-room',
    name: 'Drum Room',
    autoGain: true,
    bands: [
      { type: 'lowCut', frequency: 55, slope: 'db12' },
      { type: 'bell', frequency: 480, gain: -3, q: 1 },
      { type: 'bell', frequency: 1800, gain: 2, q: 0.8, channel: 'side' },
      { type: 'highShelf', frequency: 8500, gain: -3, q: 0.7 },
    ],
  },
  {
    id: 'drum-bus-punch',
    name: 'Drum Bus Punch',
    autoGain: true,
    bands: [
      {
        type: 'lowShelf',
        frequency: 95,
        gain: 2.5,
        q: 0.8,
        dynamic: true,
        range: -3,
        threshold: -16,
        ratio: 2,
        attack: 35,
        release: 115,
      },
      { type: 'bell', frequency: 350, gain: -2, q: 1.1 },
      { type: 'highShelf', frequency: 6000, gain: 1.5, q: 0.65 },
    ],
  },

  // Bass
  {
    id: 'bass-even-notes',
    name: 'Bass Even Notes',
    bands: [
      {
        type: 'bell',
        frequency: 80,
        q: 0.9,
        dynamic: true,
        range: -4,
        threshold: -16,
        ratio: 3,
        attack: 18,
        release: 210,
      },
    ],
  },
  {
    id: 'bass-small-speakers',
    name: 'Bass Small Speakers',
    autoGain: true,
    bands: [
      { type: 'lowShelf', frequency: 60, gain: -3, q: 0.7 },
      { type: 'bell', frequency: 220, gain: 2, q: 1 },
      { type: 'bell', frequency: 900, gain: 3.5, q: 0.85 },
    ],
  },
  {
    id: 'bass-weight',
    name: 'Bass Weight',
    bands: [
      { type: 'lowCut', frequency: 28, slope: 'db24' },
      { type: 'bell', frequency: 65, gain: 3, q: 1 },
      {
        type: 'bell',
        frequency: 165,
        q: 1.4,
        dynamic: true,
        range: -3.5,
        threshold: -20,
        ratio: 2,
        attack: 20,
        release: 160,
      },
    ],
  },

  // Guitars and keys
  {
    id: 'guitar-fizz-control',
    name: 'Guitar Fizz Control',
    bands: [
      {
        type: 'bell',
        frequency: 4200,
        q: 2.2,
        dynamic: true,
        range: -4,
        threshold: -25,
        ratio: 2.5,
        attack: 3,
        release: 85,
      },
      {
        type: 'highShelf',
        frequency: 8200,
        q: 0.8,
        dynamic: true,
        range: -3,
        threshold: -32,
        ratio: 2,
        attack: 6,
        release: 120,
      },
    ],
  },
  {
    id: 'acoustic-guitar',
    name: 'Acoustic Guitar',
    autoGain: true,
    bands: [
      { type: 'lowCut', frequency: 72, slope: 'db12' },
      {
        type: 'bell',
        frequency: 195,
        q: 2.4,
        dynamic: true,
        range: -4.5,
        threshold: -22,
        ratio: 3,
        attack: 14,
        release: 160,
      },
      { type: 'highShelf', frequency: 7200, gain: 2.5, q: 0.65 },
    ],
  },
  {
    id: 'piano-soft-hammers',
    name: 'Piano Soft Hammers',
    bands: [
      { type: 'bell', frequency: 270, gain: -1.5, q: 1 },
      {
        type: 'bell',
        frequency: 2900,
        q: 1.2,
        dynamic: true,
        range: -3,
        threshold: -24,
        ratio: 2,
        attack: 1.5,
        release: 110,
      },
      { type: 'highShelf', frequency: 9500, gain: -1, q: 0.6 },
    ],
  },

  // Mix bus and mastering
  {
    id: 'mix-low-mid-control',
    name: 'Mix Low-Mid Control',
    bands: [
      {
        type: 'bell',
        frequency: 280,
        q: 1.1,
        dynamic: true,
        range: -1.8,
        threshold: -20,
        ratio: 1.5,
        attack: 30,
        release: 260,
      },
    ],
  },
  {
    id: 'mix-width',
    name: 'Mix Width',
    autoGain: true,
    bands: [
      { type: 'lowCut', frequency: 100, slope: 'db12', channel: 'side' },
      { type: 'highShelf', frequency: 4500, gain: 2, q: 0.65, channel: 'side' },
    ],
  },
  {
    id: 'mix-bus-warmth',
    name: 'Mix Bus Warmth',
    autoGain: true,
    bands: [
      { type: 'lowShelf', frequency: 150, gain: 1.5, q: 0.6 },
      {
        type: 'bell',
        frequency: 3200,
        q: 0.9,
        channel: 'mid',
        dynamic: true,
        range: -1.5,
        threshold: -22,
        ratio: 1.5,
        attack: 12,
        release: 180,
      },
      { type: 'highShelf', frequency: 9000, gain: -1, q: 0.65 },
    ],
  },
  {
    id: 'master-sheen',
    name: 'Master Sheen',
    autoGain: true,
    bands: [
      {
        type: 'bell',
        frequency: 5500,
        q: 1.5,
        dynamic: true,
        range: -1.5,
        threshold: -25,
        ratio: 1.5,
        attack: 6,
        release: 150,
      },
      { type: 'highShelf', frequency: 11_000, gain: 1.8, q: 0.6 },
    ],
  },

  // Creative effects
  {
    id: 'pocket-radio',
    name: 'Pocket Radio',
    bands: [
      { type: 'lowCut', frequency: 370, slope: 'db24' },
      { type: 'bell', frequency: 1600, gain: 3, q: 1.6 },
      { type: 'highCut', frequency: 3400, slope: 'db24' },
    ],
  },
  {
    id: 'talking-filter',
    name: 'Talking Filter',
    bands: [
      { type: 'lowCut', frequency: 180, slope: 'db12' },
      {
        type: 'bell',
        frequency: 650,
        gain: 3,
        q: 3,
        dynamic: true,
        range: -5,
        threshold: -25,
        ratio: 2.5,
        attack: 12,
        release: 145,
      },
      {
        type: 'bell',
        frequency: 1400,
        q: 4,
        dynamic: true,
        range: 6,
        threshold: -30,
        ratio: 3,
        attack: 5,
        release: 100,
      },
      { type: 'highCut', frequency: 4800, slope: 'db12' },
    ],
  },
];
