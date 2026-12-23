//! Auto Gain: how much the equalizer as it is set makes a signal louder or
//! quieter, taken back by one gain.
//!
//! The gain is computed from the filters' own response, never from the audio,
//! so it holds still while the settings do: no pumping, and no latency.
//!
//! 1. The response of all the bands together is taken at points across the
//!    audible range, spaced evenly in octaves, with more of them around each
//!    resonance too narrow for that spacing to see.
//! 2. The output's power there, over the input's, is averaged over log
//!    frequency (by the trapezoidal rule, the points not being even). That is
//!    what the bands do to the power of pink noise, which stands in for music.
//! 3. The gain is one over the square root of that mean, within
//!    [`MAX_BOOST`] and [`MAX_CUT`].
//!
//! A stereo output's power is that of both channels, for a left and a right
//! input equally loud and unrelated. A mono one is heard as the engine plays
//! it: the same signal in both channels, and the left one out.
//!
//! It is an estimate: a signal far from pink noise, or a stereo one that is
//! nearly mono under mid or side bands, comes out louder or quieter than it
//! went in, and equal power is not equal loudness.
//!
//! The mean is not weighted by how the ear hears. With fundsp's `a_weight`,
//! the stereo bands of the factory presets come out within 1.6 dB of this,
//! but a 9 dB low shelf at 100 Hz gets 0.04 dB taken back rather than 3.7:
//! next to nothing, for a boost anyone would hear.
//!
//! A measurement of 24 steep bands takes some hundred microseconds, too long
//! for one short block. It is done a few points at a time instead, at a fixed
//! rate ([`WORK_PER_SECOND`]), over a copy of the settings; settings that
//! changed meanwhile are measured next.

use std::f64::consts::PI;

use super::channel::{Channel, Transfer};
use crate::filter::{Design, Tone};
use crate::{BANDS, BandParameters};

/// The most Auto Gain turns up, in dB: what is left when a filter takes out
/// most of the spectrum should not come out several times as loud.
pub const MAX_BOOST: f64 = 12.0;
/// The most it turns down, in dB: beyond any setting meant to be heard.
pub const MAX_CUT: f64 = 48.0;

/// The range it listens to, in Hz.
const LOWEST: f64 = 20.0;
const HIGHEST: f64 = 20_000.0;
/// How far up the spectrum it goes at a low sample rate, as a fraction of it.
const NYQUIST_LIMIT: f64 = 0.49;
/// Evenly spaced points: 16 to the octave over the ten from 20 Hz to 20 kHz.
const GRID: usize = 161;
/// The Q above which a resonance falls between those, and gets its own points.
const NARROW_Q: f64 = 4.0;
/// Points on each side of a narrow resonance, and at its top.
const SIDE: i32 = 10;
const CLUSTER: usize = 2 * SIDE as usize + 1;
const MAX_POINTS: usize = GRID + BANDS * CLUSTER;

/// How much is measured in a second of audio, counted in filter stages
/// evaluated at one frequency (a few nanoseconds each): 24 bands of four
/// stages take about 40 ms, a handful of bells well under one.
const WORK_PER_SECOND: f64 = 2e6;
/// The work of designing a band and placing its points.
const DESIGN_WORK: f64 = 128.0;

/// A frequency the response is taken at.
#[derive(Clone, Copy, Debug, Default)]
struct Point {
    /// The natural logarithm of its frequency in Hz.
    position: f64,
    tone: Tone,
}

impl Point {
    fn at(position: f64, sample_rate: f64) -> Self {
        Self {
            position,
            tone: Tone::new(2.0 * PI * position.exp() / sample_rate),
        }
    }
}

/// What a measurement is of.
#[derive(Clone, Copy, PartialEq)]
struct Subject {
    bands: [BandParameters; BANDS],
    mono: bool,
}

/// Where a measurement is.
#[derive(Clone, Copy)]
enum Step {
    Idle,
    /// Designing the band in this slot next.
    Design(usize),
    /// Taking the response at this point next.
    Listen(usize),
}

pub(super) struct AutoGain {
    sample_rate: f64,
    grid: [Point; GRID],
    enabled: bool,
    /// The settings as they are.
    wanted: Subject,
    /// The settings `result` is for.
    measured: Option<Subject>,
    /// The latest measurement's gain, linear.
    result: f64,
    /// Whether `result` was measured, or found to hold, since it was enabled:
    /// until then it may be for settings long gone.
    ready: bool,

    // The measurement under way.
    step: Step,
    subject: Subject,
    designs: [(Channel, Design); BANDS],
    designed: usize,
    points: [Point; MAX_POINTS],
    count: usize,
    /// The work one point takes.
    point_work: f64,
    /// The power at the last point, and its integral up to there.
    power: f64,
    integral: f64,
    /// Work it may do now; below zero, what it did ahead.
    credit: f64,
}

impl AutoGain {
    /// Auto Gain at `sample_rate`, with its settings measured already.
    pub(super) fn new(
        sample_rate: f64,
        enabled: bool,
        bands: &[BandParameters; BANDS],
        mono: bool,
    ) -> Self {
        let low = LOWEST.ln();
        let high = HIGHEST.min(sample_rate * NYQUIST_LIMIT).ln();
        let subject = Subject {
            bands: *bands,
            mono,
        };
        let mut auto_gain = Self {
            sample_rate,
            grid: std::array::from_fn(|i| {
                let along = i as f64 / (GRID - 1) as f64;
                Point::at(low + (high - low) * along, sample_rate)
            }),
            enabled: false,
            wanted: subject,
            measured: None,
            result: 1.0,
            ready: false,
            step: Step::Idle,
            subject,
            designs: [(Channel::Stereo, Design::default()); BANDS],
            designed: 0,
            points: [Point::default(); MAX_POINTS],
            count: 0,
            point_work: 0.0,
            power: 0.0,
            integral: 0.0,
            credit: 0.0,
        };
        auto_gain.set(enabled, bands, mono);
        auto_gain.work(f64::INFINITY);
        auto_gain
    }

    /// Takes in a block's settings.
    pub(super) fn set(&mut self, enabled: bool, bands: &[BandParameters; BANDS], mono: bool) {
        self.enabled = enabled;
        if !enabled {
            self.step = Step::Idle;
            self.ready = false;
            return;
        }
        self.wanted = Subject {
            bands: *bands,
            mono,
        };
        self.ready |= self.is_current();
    }

    fn is_current(&self) -> bool {
        self.measured.as_ref() == Some(&self.wanted)
    }

    /// The gain to play at, linear: 1 while disabled.
    pub(super) fn target(&self) -> f64 {
        if self.enabled && self.ready {
            self.result
        } else {
            1.0
        }
    }

    /// Goes on measuring, by the work due in `frames` samples.
    pub(super) fn advance(&mut self, frames: usize) {
        self.work(WORK_PER_SECOND * frames as f64 / self.sample_rate);
    }

    fn work(&mut self, allowance: f64) {
        if !self.enabled {
            return;
        }
        if matches!(self.step, Step::Idle) {
            if self.is_current() {
                return;
            }
            self.begin();
        }
        self.credit += allowance;
        while self.credit > 0.0 {
            match self.step {
                Step::Idle => return,
                Step::Design(BANDS) => self.step = Step::Listen(0),
                Step::Design(slot) => {
                    self.design(slot);
                    self.step = Step::Design(slot + 1);
                }
                Step::Listen(index) if index == self.count => self.finish(),
                Step::Listen(index) => {
                    self.listen(index);
                    self.step = Step::Listen(index + 1);
                }
            }
        }
    }

    fn begin(&mut self) {
        self.subject = self.wanted;
        self.designed = 0;
        self.points[..GRID].copy_from_slice(&self.grid);
        self.count = GRID;
        self.point_work = 2.0;
        self.integral = 0.0;
        self.credit = 0.0;
        self.step = Step::Design(0);
    }

    fn design(&mut self, slot: usize) {
        let band = &self.subject.bands[slot];
        if !band.audible() {
            return;
        }
        let design = Design::new(&band.shape, self.sample_rate);
        self.designs[self.designed] = (band.channel, design);
        self.designed += 1;
        self.point_work += 1.0 + design.stages() as f64;
        self.credit -= DESIGN_WORK;
        let (center, q) = design.resonance();
        if q > NARROW_Q {
            self.add_cluster(center, q);
        }
    }

    /// Adds points around a resonance of `q`, whose frequency is `center` as
    /// the tangent of half its angle, the scale it is symmetric on: dense at
    /// the top, then ever further apart out to where the grid takes over.
    fn add_cluster(&mut self, center: f64, q: f64) {
        let spacing = self.grid[1].position - self.grid[0].position;
        // In half bandwidths, a grid step and a half to each side.
        let reach = (3.0 * q * spacing).asinh();
        let mut cluster = [Point::default(); CLUSTER];
        let mut found = 0;
        let (low, high) = (self.grid[0].position, self.grid[GRID - 1].position);
        for i in -SIDE..=SIDE {
            let offset = (reach * f64::from(i) / f64::from(SIDE)).sinh() / (2.0 * q);
            let tangent = center * offset.exp();
            let position = (tangent.atan() * self.sample_rate / PI).ln();
            if position > low && position < high {
                cluster[found] = Point {
                    position,
                    tone: Tone::from_half_tangent(tangent),
                };
                found += 1;
            }
        }
        // Merged into the points in place, from the last one back.
        let mut from = self.count;
        self.count += found;
        let mut to = self.count;
        while found > 0 {
            to -= 1;
            if from > 0 && self.points[from - 1].position > cluster[found - 1].position {
                from -= 1;
                self.points[to] = self.points[from];
            } else {
                found -= 1;
                self.points[to] = cluster[found];
            }
        }
    }

    fn listen(&mut self, index: usize) {
        let point = self.points[index];
        let mut transfer = Transfer::new(self.subject.mono);
        for (channel, design) in &self.designs[..self.designed] {
            transfer.apply(*channel, design.transfer(&point.tone));
        }
        let power = transfer.power();
        if index > 0 {
            let width = point.position - self.points[index - 1].position;
            self.integral += 0.5 * (self.power + power) * width;
        }
        self.power = power;
        self.credit -= self.point_work;
    }

    fn finish(&mut self) {
        let range = self.grid[GRID - 1].position - self.grid[0].position;
        self.result = compensation(self.integral / range);
        self.measured = Some(self.subject);
        self.ready = true;
        self.step = Step::Idle;
    }
}

/// The gain that makes up for a mean power ratio, linear.
fn compensation(mean_power: f64) -> f64 {
    // Flat but for rounding is flat: the audio then passes through unchanged.
    if (mean_power - 1.0).abs() < 1e-9 || mean_power.is_nan() {
        return 1.0;
    }
    let limit = |decibels: f64| 10f64.powf(decibels / 20.0);
    mean_power
        .sqrt()
        .recip()
        .clamp(limit(-MAX_CUT), limit(MAX_BOOST))
}
