//! How much of one CPU core Prism takes at its heaviest: 24 steep bands, all
//! gliding, at 192 kHz in stereo, with the analyzer and the spectrogram at
//! the largest FFT: with Auto Gain off, on and measuring without end, with
//! delta listening, and with every band a dynamic bell or shelf. Ignored by default; run it optimized:
//!
//! ```sh
//! pnpm bench:rust
//! ```

use std::time::Instant;

use prism::PluginProcessor;
use soundor::testing::TestProcessor;
use soundor::types::AnalyzerFftSize;

const RATE: f64 = 192_000.0;
const BLOCK: usize = 256;
const SECONDS: usize = 10;

#[test]
#[ignore = "a benchmark: run with `pnpm bench:rust`"]
fn heaviest_load() {
    // The best of a few runs each: what else the machine does only adds time.
    let best = |auto_gain, delta, dynamic| {
        (0..3)
            .map(|_| load(auto_gain, delta, dynamic))
            .fold(f64::INFINITY, f64::min)
    };
    let (off, on) = (best(false, false, false), best(true, false, false));
    let (delta, dynamic) = (best(false, true, false), best(false, false, true));
    println!(
        "192 kHz stereo: {:.1} % of one core, {:.1} % with Auto Gain, {:.1} % with delta, {:.1} % dynamic",
        off * 100.0,
        on * 100.0,
        delta * 100.0,
        dynamic * 100.0
    );
    let most = on.max(delta).max(dynamic);
    assert!(most < 0.5, "{:.1} % of one core", most * 100.0);
}

/// The part of one core the heaviest settings take.
fn load(auto_gain: bool, delta: bool, dynamic: bool) -> f64 {
    let mut processor = TestProcessor::<PluginProcessor>::new()
        .sample_rate(RATE)
        .block_size(BLOCK)
        .channels(2)
        .build();
    for slot in 1..=24 {
        let band = |field: &str| format!("band{slot}{field}");
        processor.set_parameter(&band("Active"), 1.0);
        processor.set_parameter(&band("Type"), (slot % if dynamic { 3 } else { 7 }) as f64);
        processor.set_parameter(&band("Slope"), 4.0); // 48 dB/oct
        processor.set_parameter(&band("Channel"), (slot % 5) as f64);
        processor.set_parameter(&band("Gain"), 3.0);
        processor.set_parameter(&band("Dynamic"), f64::from(u8::from(dynamic)));
    }
    processor.set_parameter("autoGain", f64::from(u8::from(auto_gain)));
    processor.open_editor();
    processor.state_mut().analyzer_fft_size = AnalyzerFftSize::Fft16384;
    processor.state_mut().show_spectrogram = true;
    processor.state_mut().delta_listening = delta;

    let input: Vec<f32> = (0..BLOCK)
        .map(|i| ((i as f32) * 0.37).sin() * 0.3)
        .collect();
    let blocks = SECONDS * RATE as usize / BLOCK;
    let start = Instant::now();
    for block in 0..blocks {
        // Every band always on its way somewhere: glides never settle.
        if block % 8 == 0 {
            for slot in 1..=24 {
                let t = (block + slot * 37) as f64 * 0.01;
                let frequency = 1000.0 * 8f64.powf(t.sin());
                processor.set_parameter(&format!("band{slot}Frequency"), frequency);
            }
        }
        processor.process(&[&input, &input]);
    }
    start.elapsed().as_secs_f64() / SECONDS as f64
}
