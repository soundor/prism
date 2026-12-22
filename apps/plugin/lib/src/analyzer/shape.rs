//! What makes a spectrum readable: smoothing across frequency, a tilt, and
//! peaks that hold before they fall. All in dB, at the graph's grid points.

use super::{GRID_POINTS, SILENCE};

/// How long a peak holds before it falls, in seconds, and how fast it
/// falls, in dB per second.
const PEAK_HOLD: f32 = 1.5;
const PEAK_FALL: f32 = 6.0;

/// Octaves from 1 kHz, where a tilt is 0 dB.
pub fn octaves(frequency: f64) -> f32 {
    (frequency / 1000.0).log2() as f32
}

/// `level` tilted by `tilt` dB per octave. Silence stays at the floor.
pub fn tilted(level: f32, tilt: f32, octaves: f32) -> f32 {
    if level <= SILENCE {
        SILENCE
    } else {
        level + tilt * octaves
    }
}

/// Averages `levels` over `width` points on each side, clipped to the grid,
/// and tilts them, into `into`. A running sum, so the work is the same at
/// any width.
pub fn shape(
    levels: &[f32; GRID_POINTS],
    octaves: &[f32; GRID_POINTS],
    width: usize,
    tilt: f32,
    into: &mut [f32; GRID_POINTS],
) {
    let mut sum: f64 = levels[..width].iter().map(|&l| f64::from(l)).sum();
    for i in 0..GRID_POINTS {
        if let Some(&enter) = levels.get(i + width) {
            sum += f64::from(enter);
        }
        if i > width {
            sum -= f64::from(levels[i - width - 1]);
        }
        let count = (i + width).min(GRID_POINTS - 1) - i.saturating_sub(width) + 1;
        // Rounded to f32, the sum's own rounding error is gone, so an
        // average of silence is exactly silence.
        into[i] = tilted((sum / count as f64) as f32, tilt, octaves[i]);
    }
}

/// Each grid point's peak, and the seconds since it was reached.
pub struct Peaks {
    levels: [f32; GRID_POINTS],
    ages: [f32; GRID_POINTS],
}

impl Peaks {
    pub fn new() -> Self {
        Self {
            levels: [SILENCE; GRID_POINTS],
            ages: [0.0; GRID_POINTS],
        }
    }

    pub fn levels(&self) -> &[f32; GRID_POINTS] {
        &self.levels
    }

    /// Takes in `levels`, `elapsed` seconds after the last ones; without
    /// `hold` the peaks are the levels.
    pub fn follow(&mut self, levels: &[f32; GRID_POINTS], hold: bool, elapsed: f32) {
        for ((peak, age), &level) in self.levels.iter_mut().zip(&mut self.ages).zip(levels) {
            *age += elapsed;
            if !hold || level >= *peak {
                *peak = level;
                *age = 0.0;
            } else if *age >= PEAK_HOLD {
                *peak = level.max(*peak - PEAK_FALL * elapsed);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FLAT: [f32; GRID_POINTS] = [0.0; GRID_POINTS];

    #[test]
    fn smoothing_averages_the_points_around() {
        let mut levels = [SILENCE; GRID_POINTS];
        levels[100] = -20.0;
        let mut out = FLAT;
        shape(&levels, &FLAT, 2, 0.0, &mut out);
        assert!((out[100] - -100.0).abs() < 1e-4, "{}", out[100]);
        assert_eq!(out[98], out[100]);
        assert_eq!(out[102], out[100]);
        assert_eq!((out[97], out[103]), (SILENCE, SILENCE));
    }

    #[test]
    fn a_level_spectrum_stays_level_at_every_width() {
        for width in [0, 1, 2, 5] {
            let mut out = FLAT;
            shape(&[-40.0; GRID_POINTS], &FLAT, width, 0.0, &mut out);
            assert_eq!(out, [-40.0; GRID_POINTS], "{width}");
        }
    }

    #[test]
    fn a_tilt_turns_around_1_khz_and_leaves_silence() {
        assert_eq!(tilted(-40.0, 3.0, octaves(1000.0)), -40.0);
        assert_eq!(tilted(-40.0, 3.0, octaves(2000.0)), -37.0);
        assert_eq!(tilted(-40.0, 3.0, octaves(250.0)), -46.0);
        assert_eq!(tilted(SILENCE, 3.0, octaves(8000.0)), SILENCE);
    }

    #[test]
    fn peaks_hold_then_fall() {
        let mut peaks = Peaks::new();
        peaks.follow(&[-10.0; GRID_POINTS], true, 0.0);
        peaks.follow(&[-50.0; GRID_POINTS], true, 1.0);
        assert_eq!(peaks.levels()[0], -10.0);
        peaks.follow(&[-50.0; GRID_POINTS], true, 1.0);
        assert_eq!(peaks.levels()[0], -16.0);
        peaks.follow(&[-50.0; GRID_POINTS], true, 10.0);
        assert_eq!(peaks.levels()[0], -50.0);
        peaks.follow(&[-10.0; GRID_POINTS], true, 0.1);
        peaks.follow(&[-60.0; GRID_POINTS], false, 0.1);
        assert_eq!(peaks.levels()[0], -60.0);
    }
}
