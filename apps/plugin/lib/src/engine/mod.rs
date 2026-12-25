//! The whole equalizer: 24 bands in slot order, each on its own channel, with
//! solo, input and output gain and bypass, every change smoothed so that
//! nothing clicks.
//!
//! - Frequency, gain and Q glide to a new setting (frequency and Q on a log
//!   scale), and the band's coefficients follow every [`CONTROL_FRAMES`]
//!   samples, interpolated per sample in between.
//! - A change a glide can't make (a band turned on or off, its type, slope or
//!   channel changed) fades the band out, switches it, and fades it back in.
//! - Solo plays the part of the spectrum the soloed band shapes; bypass and
//!   solo crossfade too.
//! - A dynamic band's gain moves with how loud its part of the input is.
//! - Auto Gain, between the bands and the output gain, takes back what the
//!   bands add to or take from the level. Solo is mixed in after it, so what
//!   is soloed plays as it is. It goes by the bands' own gains, not by what
//!   dynamics make of them, and so holds still.
//! - Delta plays what the bands change, and nothing else: their output less
//!   their input, sample by sample. Auto Gain is left out of it. With a band
//!   soloed it plays what that band alone changes, at its place in the chain.
//!
//! [`Engine`] runs the chain; `channel` routes a filter to its part of the
//! signal, `band` plays one slot, `dynamics` moves its gain, `solo` the soloed one, `auto_gain`
//! works out the bands' effect on the level, and `smoothing` holds the fades
//! and gains they move with.

mod auto_gain;
mod band;
mod channel;
mod dynamics;
mod smoothing;
mod solo;

pub use auto_gain::{MAX_BOOST, MAX_CUT};
pub use channel::Channel;
pub use dynamics::{Dynamics, GAIN_LIMIT, LEVEL_FLOOR};

use crate::{BANDS, BandParameters};
use auto_gain::AutoGain;
use band::Band;
use smoothing::{Fade, Gain};
use solo::{Solo, soloed};

/// How often, in samples, glides and fades are looked at and coefficients
/// recomputed.
pub const CONTROL_FRAMES: usize = 16;
/// How fast frequency, gain and Q glide: the time constant, in seconds.
const GLIDE_SECONDS: f64 = 0.015;
/// How long a band, solo, delta or bypass takes to fade in or out, in seconds.
const FADE_SECONDS: f64 = 0.01;

/// What the engine is asked to do for a block.
pub struct Settings<'a> {
    /// One-based band slot to audition, or zero for none.
    pub solo_band: u8,
    /// Whether to play the difference the bands make instead of their output.
    /// With a band soloed, the difference that band makes.
    pub delta_listening: bool,
    pub bands: &'a [BandParameters; BANDS],
    pub bypass: bool,
    /// Whether to make up for what the bands do to the level.
    pub auto_gain: bool,
    /// dB.
    pub input_gain: f64,
    /// dB.
    pub output_gain: f64,
}

pub struct Engine {
    sample_rate: f64,
    bands: [Band; BANDS],
    solo: Solo,
    /// 1 while the difference the bands make plays, 0 while their output does.
    delta: Fade,
    input_gain: Gain,
    auto_gain: AutoGain,
    /// The gain Auto Gain plays at.
    compensation: Gain,
    output_gain: Gain,
    /// 1 while processing, 0 while bypassed.
    active: Fade,
    /// Samples until the next control step.
    countdown: usize,
    /// How far a glide moves in one control step.
    glide: f64,
}

impl Engine {
    /// An engine at `sample_rate` for a mono or a stereo signal, already at
    /// `settings`, with nothing fading or gliding in.
    pub fn new(sample_rate: f64, mono: bool, settings: &Settings) -> Self {
        let mut engine = Self {
            sample_rate,
            bands: Default::default(),
            solo: Solo::default(),
            delta: Fade::at(0.0, sample_rate),
            input_gain: Gain::at(settings.input_gain, sample_rate),
            auto_gain: AutoGain::new(sample_rate, settings.auto_gain, settings.bands, mono),
            compensation: Gain::at(0.0, sample_rate),
            output_gain: Gain::at(settings.output_gain, sample_rate),
            active: Fade::at(if settings.bypass { 0.0 } else { 1.0 }, sample_rate),
            countdown: 0,
            glide: 1.0 - (-(CONTROL_FRAMES as f64) / (GLIDE_SECONDS * sample_rate)).exp(),
        };
        engine.settle(settings);
        engine
    }

    /// Puts every band, the solo, delta and Auto Gain at `settings` at once, as
    /// after a bypass, rather than gliding there from settings long gone.
    fn settle(&mut self, settings: &Settings) {
        let sample_rate = self.sample_rate;
        for (band, target) in self.bands.iter_mut().zip(settings.bands) {
            *band = Band::settled(*target, sample_rate);
        }
        self.solo = Solo::settled(
            soloed(settings.solo_band, settings.bands),
            &self.bands,
            sample_rate,
        );
        self.set_delta(settings);
        self.delta.level = self.delta.target;
        self.compensation.set_linear(self.auto_gain.target());
        self.compensation.settle();
        self.countdown = 0;
    }

    /// Heads for delta or away from it.
    fn set_delta(&mut self, settings: &Settings) {
        self.delta.target = if settings.delta_listening { 1.0 } else { 0.0 };
    }

    /// Clears the filters' memory, as after a stop.
    pub fn reset(&mut self) {
        for band in &mut self.bands {
            band.reset(self.sample_rate);
        }
        self.solo.states = Default::default();
    }

    /// Processes a block in place: `right` is `None` for a mono signal.
    pub fn process(&mut self, settings: &Settings, left: &mut [f32], right: Option<&mut [f32]>) {
        let was_bypassed = self.active.is_out();
        self.active.target = if settings.bypass { 0.0 } else { 1.0 };
        self.auto_gain
            .set(settings.auto_gain, settings.bands, right.is_none());
        if self.active.is_out() {
            // Kept up to date, to be right as soon as the bypass ends.
            self.auto_gain.advance(left.len());
            return;
        }
        if was_bypassed {
            // Back from bypass: start from the settings as they are now.
            self.settle(settings);
        }
        for (band, target) in self.bands.iter_mut().zip(settings.bands) {
            band.target = *target;
        }
        self.solo.target = soloed(settings.solo_band, settings.bands);
        self.set_delta(settings);
        self.input_gain.set(settings.input_gain);
        self.output_gain.set(settings.output_gain);

        let mut right = right;
        for i in 0..left.len() {
            if self.countdown == 0 {
                self.control();
                self.countdown = CONTROL_FRAMES;
            }
            self.countdown -= 1;

            let dry = (
                f64::from(left[i]),
                f64::from(right.as_deref().map_or(left[i], |r| r[i])),
            );
            let gain = self.input_gain.next();
            let input = (dry.0 * gain, dry.1 * gain);
            let mut signal = input;
            let soloed = self.solo.band();
            let mut band_difference = (0.0, 0.0);
            for (slot, band) in self.bands.iter_mut().enumerate() {
                if !band.fade.is_out() {
                    let before = signal;
                    signal = band.run(signal, input);
                    if soloed == Some(slot) {
                        band_difference = (signal.0 - before.0, signal.1 - before.1);
                    }
                }
            }
            // The bands add no latency, so `input` lines up with their output.
            // Bands that did would need it delayed as much here, and `dry`.
            let difference = (signal.0 - input.0, signal.1 - input.1);
            // How far a solo has faded in, for delta to follow it.
            let solo = self.solo.fade.level;
            let gain = self.compensation.next();
            signal = (signal.0 * gain, signal.1 * gain);
            if !self.solo.fade.is_out() {
                signal = self.solo.run(signal, input);
            }
            if !self.delta.is_out() {
                let level = self.delta.level;
                self.delta.advance();
                let heard = (
                    difference.0 + solo * (band_difference.0 - difference.0),
                    difference.1 + solo * (band_difference.1 - difference.1),
                );
                signal.0 += level * (heard.0 - signal.0);
                signal.1 += level * (heard.1 - signal.1);
            }
            let gain = self.output_gain.next();
            let wet = (signal.0 * gain, signal.1 * gain);
            let active = self.active.level;
            self.active.advance();
            left[i] = (dry.0 + active * (wet.0 - dry.0)) as f32;
            if let Some(right) = right.as_deref_mut() {
                right[i] = (dry.1 + active * (wet.1 - dry.1)) as f32;
            }
        }
    }

    /// What dynamics do now: how loud each band's part of the input is, in
    /// dBFS, and how far that moves its gain, in dB. A band that is not
    /// dynamic, off, or in a bypassed engine reads [`LEVEL_FLOOR`] and zero.
    pub fn dynamics(&self) -> [(f64, f64); BANDS] {
        self.bands.each_ref().map(|band| {
            if self.active.target == 0.0 || band.fade.target == 0.0 {
                (LEVEL_FLOOR, 0.0)
            } else {
                (band.detector.level(), band.detector.change())
            }
        })
    }

    fn control(&mut self) {
        for band in &mut self.bands {
            band.control(self.sample_rate, self.glide);
        }
        self.solo.control(&self.bands, self.sample_rate);
        self.auto_gain.advance(CONTROL_FRAMES);
        self.compensation.set_linear(self.auto_gain.target());
    }

    /// The gain Auto Gain applies now, in dB: none while it is off, the
    /// engine is bypassed, a band is soloed or delta plays.
    pub fn compensation(&self) -> f64 {
        if self.active.target == 0.0 || self.solo.target.is_some() || self.delta.target == 1.0 {
            0.0
        } else {
            self.compensation.decibels()
        }
    }
}
