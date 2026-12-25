//! What makes a band dynamic: how loud its part of the spectrum is, and how
//! far that moves its gain.
//!
//! A detector listens to the equalizer's input, after the input gain, through
//! the filter that passes what the band shapes ([`Shape::region`]). What the
//! other bands do is not in it, so bands that overlap don't chase each other,
//! and their order doesn't matter.
//!
//! 1. Per sample, the peak: up at once, held for half a period of the lowest
//!    frequency listened to (2 ms at least), then falling. A steady sine reads its amplitude.
//!    A stereo band goes by the louder channel, and moves both alike.
//! 2. Per control step, the gain change that level asks for
//!    ([`Dynamics::change`]), approached with the attack as it grows and the
//!    release as it shrinks. Both are time constants: 63 % of the way.
//!
//! It adds no latency.

use super::CONTROL_FRAMES;
use super::channel::Channel;
use crate::filter::{Design, FilterType, Ramp, Shape, State};

/// The most a band's gain comes to, dynamics and all, in dB either way: what
/// its gain parameter reaches (`GAIN_LIMIT` in `src/bands/catalog.ts`).
pub const GAIN_LIMIT: f64 = 30.0;
/// The level shown when there is nothing to hear, in dBFS: the lowest
/// threshold, where the editor's meter starts.
pub const LEVEL_FLOOR: f64 = -60.0;
/// The lowest frequency the peak is held for, in Hz.
const LOWEST: f64 = 20.0;
/// The least time the peak is held for, in seconds: a few samples of a high
/// note's wave seldom have its crest among them, many do.
const SHORTEST_HOLD: f64 = 0.002;

/// A band's dynamics, as its parameters hold them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Dynamics {
    pub enabled: bool,
    /// The furthest the gain moves, in dB: down below zero, up above it.
    pub range: f64,
    /// dBFS.
    pub threshold: f64,
    /// How many dB over the threshold leave one: 1 changes nothing.
    pub ratio: f64,
    /// Seconds.
    pub attack: f64,
    /// Seconds.
    pub release: f64,
}

impl Default for Dynamics {
    fn default() -> Self {
        Self {
            enabled: false,
            range: -6.0,
            threshold: -20.0,
            ratio: 2.0,
            attack: 0.01,
            release: 0.12,
        }
    }
}

impl Dynamics {
    /// How far a signal at `level` dBFS moves a band set to `gain`, in dB.
    pub fn change(&self, level: f64, gain: f64) -> f64 {
        let over = (level - self.threshold).max(0.0);
        let asked = over * (1.0 - 1.0 / self.ratio.max(1.0));
        let room = (gain + self.range).clamp(-GAIN_LIMIT, GAIN_LIMIT) - gain;
        asked.min(room.abs()).copysign(room)
    }
}

/// One band's detector, and the gain change it has come to.
#[derive(Clone, Copy)]
pub(super) struct Detector {
    /// What it listens through, while the band is dynamic.
    region: Option<(Shape, Ramp)>,
    states: [State; 2],
    /// The held peak, linear.
    peak: f64,
    /// Samples the peak is still held for, and those a new one is.
    held: usize,
    hold: usize,
    /// How much of the way the peak falls in a sample once it is let go.
    fall: f64,
    /// The level as the editor shows it, in dBFS: it moves as the gain does.
    level: f64,
    /// dB, on top of the band's own gain.
    change: f64,
}

impl Default for Detector {
    fn default() -> Self {
        Self {
            region: None,
            states: Default::default(),
            peak: 0.0,
            held: 0,
            hold: 0,
            fall: 1.0,
            level: LEVEL_FLOOR,
            change: 0.0,
        }
    }
}

impl Detector {
    pub(super) fn level(&self) -> f64 {
        self.level
    }

    pub(super) fn change(&self) -> f64 {
        self.change
    }

    /// Takes in one sample of the equalizer's input.
    #[inline]
    pub(super) fn listen(&mut self, channel: Channel, (left, right): (f64, f64)) {
        let Some((_, ramp)) = &mut self.region else {
            return;
        };
        let design = ramp.design();
        let [first, second] = &mut self.states;
        let heard = match channel {
            Channel::Stereo => {
                let left = design.tick(first, left).abs();
                left.max(design.tick(second, right).abs())
            }
            Channel::Left => design.tick(first, left).abs(),
            Channel::Right => design.tick(first, right).abs(),
            Channel::Mid => design.tick(first, 0.5 * (left + right)).abs(),
            Channel::Side => design.tick(first, 0.5 * (left - right)).abs(),
        };
        ramp.advance();
        if heard >= self.peak {
            self.peak = heard;
            self.held = self.hold;
        } else if self.held > 0 {
            self.held -= 1;
        } else {
            self.peak += (heard - self.peak) * self.fall;
        }
    }

    /// The control step, for a band whose own settings are `shape`: follows
    /// them, and moves the gain change toward what the level asks for. A band
    /// that is no longer dynamic glides back to its own gain by `glide`.
    pub(super) fn control(
        &mut self,
        dynamics: &Dynamics,
        shape: &Shape,
        sample_rate: f64,
        glide: f64,
    ) {
        if !dynamics.enabled || !shape.filter_type.has_gain() {
            let change = self.change;
            *self = Self {
                change: approach(change, 0.0, glide),
                ..Self::default()
            };
            return;
        }
        for state in &mut self.states {
            state.sanitize();
        }
        if !self.peak.is_finite() {
            self.peak = 0.0;
        }
        self.tune(shape, sample_rate);

        let level = (20.0 * self.peak.log10()).max(LEVEL_FLOOR);
        let step = |seconds: f64| {
            1.0 - (-(CONTROL_FRAMES as f64) / (seconds.max(1e-5) * sample_rate)).exp()
        };
        let (attack, release) = (step(dynamics.attack), step(dynamics.release));
        let target = dynamics.change(level, shape.gain);
        // Past zero to the other side is a release until it gets there.
        let growing = target.abs() > self.change.abs() && target * self.change >= 0.0;
        self.change = approach(self.change, target, if growing { attack } else { release });
        let rising = level > self.level;
        self.level = approach(self.level, level, if rising { attack } else { release });
    }

    /// Listens to the part of the spectrum `shape` shapes.
    fn tune(&mut self, shape: &Shape, sample_rate: f64) {
        let region = shape.region();
        match &mut self.region {
            Some((tuned, _)) if *tuned == region => return,
            Some((tuned, ramp)) => {
                *tuned = region;
                ramp.set(Design::new(&region, sample_rate), CONTROL_FRAMES);
            }
            None => {
                self.region = Some((region, Ramp::new(Design::new(&region, sample_rate))));
            }
        }
        let lowest = match shape.filter_type {
            FilterType::LowShelf => LOWEST,
            _ => shape.frequency.max(LOWEST),
        };
        let hold = ((0.5 / lowest).max(SHORTEST_HOLD) * sample_rate).ceil();
        self.hold = hold as usize;
        self.held = self.held.min(self.hold);
        self.fall = 1.0 - (-1.0 / hold).exp();
    }
}

/// `amount` of the way from `value` to `target`, or all of it once close.
fn approach(value: f64, target: f64, amount: f64) -> f64 {
    let next = value + (target - value) * amount;
    if (next - target).abs() < 1e-4 {
        target
    } else {
        next
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(got: f64, expected: f64) {
        assert!((got - expected).abs() < 1e-9, "{got}, expected {expected}");
    }

    #[test]
    fn the_change_follows_threshold_and_ratio_up_to_the_range() {
        let down = Dynamics {
            range: -8.0,
            threshold: -20.0,
            ratio: 3.0,
            ..Dynamics::default()
        };
        close(down.change(-20.0, 3.0), 0.0);
        close(down.change(-90.0, 3.0), 0.0);
        close(down.change(-12.0, 3.0), -16.0 / 3.0);
        close(down.change(0.0, 3.0), -8.0);
        close(down.change(f64::INFINITY, 3.0), -8.0);
        let up = Dynamics {
            range: 7.0,
            ratio: 4.0,
            threshold: -18.0,
            ..down
        };
        close(up.change(-12.0, -2.0), 4.5);
        close(up.change(0.0, -2.0), 7.0);
        close(Dynamics { ratio: 1.0, ..down }.change(0.0, 0.0), 0.0);
        close(Dynamics { range: 0.0, ..down }.change(0.0, 0.0), 0.0);
    }

    #[test]
    fn the_gain_stays_within_what_a_band_can_be_set_to() {
        let down = Dynamics {
            range: -30.0,
            ratio: 20.0,
            threshold: -60.0,
            ..Dynamics::default()
        };
        close(down.change(0.0, -20.0), -10.0);
        close(down.change(0.0, -30.0), 0.0);
        close(
            Dynamics {
                range: 30.0,
                ..down
            }
            .change(0.0, 25.0),
            5.0,
        );
    }
}
