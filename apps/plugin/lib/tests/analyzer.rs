//! Spectrum and spectrogram analysis driven by processor state and editor presence.

use prism::PluginProcessor;
use prism::analyzer::{GRID_POINTS, SILENCE, SPECTROGRAM_COLUMNS};
use soundor::StateSnapshot;
use soundor::testing::{CountingAllocator, TestProcessor};
use soundor::types::{
    AnalyzerFftSize, AnalyzerMode, AnalyzerSmoothing, AnalyzerSpeed, AnalyzerWindow,
};

#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

const RATE: f64 = 48_000.0;

fn sine(frequency: f64, amplitude: f64, frames: usize) -> Vec<f32> {
    (0..frames)
        .map(|i| (amplitude * (std::f64::consts::TAU * frequency * i as f64 / RATE).sin()) as f32)
        .collect()
}

/// The grid point nearest `frequency`.
fn point(frequency: f64) -> usize {
    let position = (frequency / 10.0).ln() / 3000f64.ln() * (GRID_POINTS - 1) as f64;
    position.round() as usize
}

fn processor(parameters: &[(&str, f64)]) -> TestProcessor<PluginProcessor> {
    let mut builder = TestProcessor::<PluginProcessor>::new()
        .sample_rate(RATE)
        .block_size(256)
        .channels(2);
    for &(id, value) in parameters {
        builder = builder.parameter(id, value);
    }
    builder.build()
}

/// Opens the editor and sets up the analyzer, with no tilt or smoothing by default.
fn open(
    processor: &mut TestProcessor<PluginProcessor>,
    configure: impl FnOnce(&mut StateSnapshot),
) {
    processor.open_editor();
    let state = processor.state_mut();
    state.analyzer_smoothing = AnalyzerSmoothing::Off;
    state.analyzer_tilt = 0.0;
    configure(state);
}

/// The pre and post spectra after `input` plays on both channels.
fn spectra(processor: &mut TestProcessor<PluginProcessor>, input: &[f32]) -> (Vec<f32>, Vec<f32>) {
    processor.process(&[input, input]);
    let mut spectrum = processor
        .stream_buffer::<f32>("spectrum")
        .expect("a spectrum");
    assert_eq!(spectrum.len(), 3 * GRID_POINTS);
    spectrum.truncate(2 * GRID_POINTS);
    let post = spectrum.split_off(GRID_POINTS);
    (spectrum, post)
}

#[test]
fn a_full_scale_sine_reads_0_dbfs_at_its_frequency() {
    let mut processor = processor(&[]);
    open(&mut processor, |state| {
        state.analyzer_window = AnalyzerWindow::FlatTop
    });
    let (pre, post) = spectra(&mut processor, &sine(1000.0, 1.0, RATE as usize));
    let at = point(1000.0);
    for spectrum in [&pre, &post] {
        assert!(spectrum[at].abs() < 0.1, "{} dBFS", spectrum[at]);
        // Far from the tone, the flat top leaves nothing.
        assert!(spectrum[point(100.0)] < -80.0, "{}", spectrum[point(100.0)]);
    }
}

#[test]
fn every_window_and_size_finds_the_tone() {
    for window in AnalyzerWindow::ALL {
        for size in AnalyzerFftSize::ALL {
            let mut processor = processor(&[]);
            open(&mut processor, |state| {
                state.analyzer_window = window;
                state.analyzer_fft_size = size;
            });
            let (pre, _) = spectra(&mut processor, &sine(3000.0, 0.5, RATE as usize / 2));
            let at = point(3000.0);
            // -6 dBFS, less at most a Hamming window's worst scalloping loss (1.75 dB).
            assert!(
                (-7.8..-5.9).contains(&pre[at]),
                "{window:?} {size:?}: {} dBFS",
                pre[at]
            );
            assert!(pre[at] > pre[point(300.0)] + 30.0, "{window:?} {size:?}");
        }
    }
}

#[test]
fn post_shows_the_eq_and_output_gain_and_pre_the_input_gain() {
    let mut processor = processor(&[
        ("band1Active", 1.0),
        ("band1Gain", 12.0),
        ("band1Frequency", 1000.0),
        ("inputGain", -6.0),
        ("outputGain", 3.0),
    ]);
    open(&mut processor, |state| {
        state.analyzer_window = AnalyzerWindow::FlatTop
    });
    let (pre, post) = spectra(&mut processor, &sine(1000.0, 0.5, RATE as usize));
    let at = point(1000.0);
    assert!((pre[at] - -12.0).abs() < 0.2, "pre {}", pre[at]);
    assert!((post[at] - pre[at] - 15.0).abs() < 0.2, "post {}", post[at]);
}

#[test]
fn nothing_is_analyzed_without_an_editor() {
    let mut processor = processor(&[]);
    processor.process(&[sine(1000.0, 0.5, 9600), sine(1000.0, 0.5, 9600)]);
    assert!(processor.stream_buffer::<f32>("spectrum").is_none());
    assert!(processor.stream_buffer::<f32>("spectrogram").is_none());
}

#[test]
fn nothing_is_analyzed_with_the_analyzer_off() {
    let mut processor = processor(&[]);
    open(&mut processor, |state| {
        state.analyzer_mode = AnalyzerMode::Off
    });
    processor.process(&[sine(1000.0, 0.5, 9600), sine(1000.0, 0.5, 9600)]);
    assert!(processor.stream_buffer::<f32>("spectrum").is_none());
    assert!(processor.stream_buffer::<f32>("spectrogram").is_none());
}

/// The spectrogram column nearest `frequency`.
fn column(frequency: f64) -> usize {
    let position = (frequency / 10.0).ln() / 3000f64.ln() * (SPECTROGRAM_COLUMNS - 1) as f64;
    position.round() as usize
}

#[test]
fn the_spectrum_is_smoothed_and_tilted_as_the_settings_ask() {
    let input = sine(4000.0, 0.5, 24_000);
    let at = point(4000.0);
    let mut plain = processor(&[]);
    open(&mut plain, |_| {});
    let (_, plain) = spectra(&mut plain, &input);

    let mut tilted = processor(&[]);
    open(&mut tilted, |state| state.analyzer_tilt = 4.5);
    let (_, tilted) = spectra(&mut tilted, &input);
    // Two octaves over 1 kHz.
    let gained = tilted[at] - plain[at];
    assert!((gained - 9.0).abs() < 0.1, "{gained}");

    let mut smoothed = processor(&[]);
    open(&mut smoothed, |state| {
        state.analyzer_smoothing = AnalyzerSmoothing::Oct3
    });
    let (_, smoothed) = spectra(&mut smoothed, &input);
    let mean = plain[at - 5..=at + 5].iter().sum::<f32>() / 11.0;
    assert!((smoothed[at] - mean).abs() < 1e-3, "{}", smoothed[at]);
}

#[test]
fn state_changes_take_effect_on_the_next_analyzer_frame() {
    let mut processor = processor(&[]);
    open(&mut processor, |_| {});
    let input = sine(4000.0, 0.5, RATE as usize);
    let (_, before) = spectra(&mut processor, &input);

    processor.state_mut().analyzer_tilt = 4.5;
    let next_hop = &input[..800];
    let (_, after) = spectra(&mut processor, next_hop);
    let bin = point(4000.0);
    let tilt = after[bin] - before[bin];
    assert!((tilt - 9.0).abs() < 0.1, "{tilt} dB");

    let last = processor.stream_buffer::<f32>("spectrum");
    let state = processor.state_mut();
    state.analyzer_mode = AnalyzerMode::Off;
    state.show_spectrogram = true;
    processor.process(&[next_hop, next_hop]);
    assert_eq!(processor.stream_buffer::<f32>("spectrum"), last);
    assert!(processor.stream_buffer::<f32>("spectrogram").is_some());
}

#[test]
fn held_peaks_outlast_the_sound() {
    for hold in [true, false] {
        let mut processor = processor(&[]);
        open(&mut processor, |state| {
            state.analyzer_peak_hold = hold;
            state.analyzer_speed = AnalyzerSpeed::Fast;
        });
        let tone = sine(1000.0, 0.5, 24_000);
        processor.process(&[&tone, &tone]);
        let quiet = vec![0.0; 48_000];
        processor.process(&[&quiet, &quiet]);
        let spectrum = processor.stream_buffer::<f32>("spectrum").unwrap();
        let at = point(1000.0);
        let (post, peak) = (spectrum[GRID_POINTS + at], spectrum[2 * GRID_POINTS + at]);
        assert!(post < -60.0, "{post}");
        assert_eq!(peak > -9.0, hold, "{peak}");
    }
}

#[test]
fn the_spectrogram_alone_is_measured_with_the_analyzer_off() {
    let mut processor = processor(&[]);
    open(&mut processor, |state| {
        state.analyzer_mode = AnalyzerMode::Off;
        state.show_spectrogram = true;
    });
    let input = sine(1000.0, 0.5, 9600);
    processor.process(&[&input, &input]);
    assert!(processor.stream_buffer::<f32>("spectrum").is_none());
    let frame = processor
        .stream_buffer::<f32>("spectrogram")
        .expect("a frame");
    assert_eq!(frame.len(), SPECTROGRAM_COLUMNS);
    let level = frame[column(1000.0)];
    assert!(level > -8.0, "{level}");
    let far = frame[column(5000.0)];
    assert!(far < -60.0, "{far}");
}

#[test]
fn the_spectrogram_shows_a_tone_wherever_it_falls_in_a_column() {
    // At 10 kHz a column spans some 430 Hz, about 150 bins of a 16k FFT.
    for frequency in [10_000.0, 10_100.0, 10_200.0, 10_300.0, 10_400.0] {
        let mut processor = processor(&[]);
        open(&mut processor, |state| {
            state.show_spectrogram = true;
            state.analyzer_fft_size = AnalyzerFftSize::Fft16384;
            state.analyzer_tilt = 3.0;
        });
        let input = sine(frequency, 0.5, 24_000);
        processor.process(&[&input, &input]);
        let frame = processor.stream_buffer::<f32>("spectrogram").unwrap();
        // -6 dBFS and the tilt, less at most a Hann window's scalloping loss.
        let expected = -6.0 + 3.0 * (frequency / 1000.0).log2() as f32;
        let level = frame[column(frequency)];
        assert!(
            (expected - 1.6..expected + 0.3).contains(&level),
            "{frequency}: {level}, not {expected}"
        );
    }
}

#[test]
fn the_spectrogram_is_not_measured_while_hidden() {
    let mut processor = processor(&[]);
    open(&mut processor, |_| {});
    let input = sine(1000.0, 0.5, 9600);
    processor.process(&[&input, &input]);
    assert!(processor.stream_buffer::<f32>("spectrum").is_some());
    assert!(processor.stream_buffer::<f32>("spectrogram").is_none());
}

#[test]
fn the_spectrogram_holds_still_once_the_host_stops_and_the_sound_has_ended() {
    let mut processor = processor(&[]);
    open(&mut processor, |state| state.show_spectrogram = true);
    let tone = sine(1000.0, 0.5, 4800);
    // Less than the FFT's window, so that each new frame would differ.
    let silence = vec![0.0; 1600];
    let mut play = |playing: bool, input: &[f32]| {
        processor.transport_mut().playing = playing;
        processor.process(&[input, input]);
        processor
            .stream_buffer::<f32>("spectrogram")
            .expect("a frame")
    };

    // Silence within a playing song is part of its history.
    let sounding = play(true, &tone);
    let paused = play(true, &silence);
    assert_ne!(paused, sounding);

    // Stopped, what is still heard is drawn: live input, or a tail.
    let live = play(false, &tone);
    assert_ne!(live, paused);
    // The first silent frame may still hold the end of the tone.
    let ended = play(false, &silence);
    assert_eq!(play(false, &silence), ended);

    // It moves again with the host.
    assert_ne!(play(true, &silence), ended);
}

#[test]
fn it_runs_while_an_editor_is_open_and_resumes_after_reopening() {
    let mut processor = processor(&[]);
    // Each tone reads differently, so a spectrum that stays is an old one.
    let mut frequency = 500.0;
    let mut runs = |processor: &mut TestProcessor<PluginProcessor>| {
        let before = processor.stream_buffer::<f32>("spectrum");
        frequency *= 1.5;
        let input = sine(frequency, 0.5, 9600);
        processor.process(&[&input, &input]);
        processor.stream_buffer::<f32>("spectrum") != before
    };
    assert!(!runs(&mut processor));
    processor.open_editor();
    assert!(runs(&mut processor));
    processor.hide_editor();
    assert!(runs(&mut processor));
    processor.close_editor();
    assert!(!runs(&mut processor));
    processor.open_editor();
    assert!(runs(&mut processor));
}

#[test]
fn silence_reads_as_silence() {
    let mut processor = processor(&[]);
    open(&mut processor, |_| {});
    let (pre, post) = spectra(&mut processor, &vec![0.0; 9600]);
    assert!(pre.iter().chain(&post).all(|&db| db == SILENCE));
}

#[test]
fn spectra_come_about_60_times_a_second() {
    let mut processor = processor(&[]);
    open(&mut processor, |_| {});
    let input = sine(440.0, 0.5, 256);
    let mut published = 0;
    let mut last = None;
    for _ in 0..(RATE as usize / 256) {
        processor.process(&[&input, &input]);
        let spectrum = processor.stream_buffer::<f32>("spectrum");
        if spectrum.is_some() && spectrum != last {
            published += 1;
            last = spectrum;
        }
    }
    assert!((55..=62).contains(&published), "{published}");
}

#[test]
fn analyzing_and_changing_its_settings_do_not_allocate() {
    let mut processor = processor(&[]);
    processor.open_editor();
    let input = sine(440.0, 0.5, 4800);
    processor.process(&[&input, &input]);
    processor.state_mut().analyzer_fft_size = AnalyzerFftSize::Fft16384;
    processor.state_mut().analyzer_window = AnalyzerWindow::Hamming;
    let before = processor.allocations();
    processor.process(&[&input, &input]);
    assert_eq!(processor.allocations(), before);
}
