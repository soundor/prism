//! The part of the signal a band filters: running a filter over it, and what
//! that does to its power.

use rustfft::num_complex::Complex64;

use crate::filter::{Design, State};

/// The part of the signal a band filters.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Channel {
    #[default]
    Stereo,
    Left,
    Right,
    /// (L + R) / 2.
    Mid,
    /// (L - R) / 2.
    Side,
}

impl Channel {
    /// The channel at its index, in the order soundor.config declares them.
    pub fn from_index(index: u32) -> Self {
        match index {
            1 => Self::Left,
            2 => Self::Right,
            3 => Self::Mid,
            4 => Self::Side,
            _ => Self::Stereo,
        }
    }
}

/// Runs `design` over the part of `(left, right)` that `channel` names, and
/// mixes the result in by `amount`. A mono signal comes as `left == right`.
#[inline]
pub(super) fn route(
    design: &Design,
    states: &mut [State; 2],
    channel: Channel,
    amount: f64,
    replace: bool,
    (left, right): (f64, f64),
) -> (f64, f64) {
    // With `replace` (solo), what the band doesn't filter is silent; without
    // it, it is left as it was.
    let keep = if replace { 0.0 } else { 1.0 };
    let mix = |dry: f64, wet: f64| dry + amount * (wet - dry);
    match channel {
        Channel::Stereo => (
            mix(left, design.tick(&mut states[0], left)),
            mix(right, design.tick(&mut states[1], right)),
        ),
        Channel::Left => (
            mix(left, design.tick(&mut states[0], left)),
            mix(right, keep * right),
        ),
        Channel::Right => (
            mix(left, keep * left),
            mix(right, design.tick(&mut states[1], right)),
        ),
        Channel::Mid | Channel::Side => {
            let mid = 0.5 * (left + right);
            let side = 0.5 * (left - right);
            let (mid, side) = if channel == Channel::Mid {
                (
                    mix(mid, design.tick(&mut states[0], mid)),
                    mix(side, keep * side),
                )
            } else {
                (
                    mix(mid, keep * mid),
                    mix(side, design.tick(&mut states[0], side)),
                )
            };
            (mid + side, mid - side)
        }
    }
}

/// What bands in series do to one frequency, each filtering its own part of
/// the signal as [`route`] does: which ones come first matters once left or
/// right bands meet mid or side ones.
pub(super) struct Transfer {
    /// The left and right output, for each of the inputs it is measured with.
    outputs: [[Complex64; 2]; 2],
    /// The power of the bands on both channels, which commute with the rest.
    common: f64,
    mono: bool,
}

impl Transfer {
    /// No bands yet. A stereo signal is measured with the left and the right
    /// input apart, their powers adding up as those of unrelated signals do;
    /// a mono one with the same input in both.
    pub(super) fn new(mono: bool) -> Self {
        let (zero, one) = (Complex64::ZERO, Complex64::ONE);
        Self {
            outputs: if mono {
                [[one, one], [zero, zero]]
            } else {
                [[one, zero], [zero, one]]
            },
            common: 1.0,
            mono,
        }
    }

    /// Adds a band whose filter has the response `h`.
    #[inline]
    pub(super) fn apply(&mut self, channel: Channel, h: Complex64) {
        if channel == Channel::Stereo {
            self.common *= h.norm_sqr();
            return;
        }
        for [left, right] in &mut self.outputs {
            match channel {
                Channel::Stereo => {}
                Channel::Left => *left *= h,
                Channel::Right => *right *= h,
                Channel::Mid | Channel::Side => {
                    let mut mid = (*left + *right) * 0.5;
                    let mut side = (*left - *right) * 0.5;
                    if channel == Channel::Mid {
                        mid *= h;
                    } else {
                        side *= h;
                    }
                    (*left, *right) = (mid + side, mid - side);
                }
            }
        }
    }

    /// The output's power over the input's. A mono signal comes out of the
    /// left channel.
    pub(super) fn power(&self) -> f64 {
        let [a, b] = &self.outputs;
        self.common
            * if self.mono {
                a[0].norm_sqr()
            } else {
                let sum = a[0].norm_sqr() + a[1].norm_sqr() + b[0].norm_sqr() + b[1].norm_sqr();
                0.5 * sum
            }
    }
}
