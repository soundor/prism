//! Auto Gain: the gain worked out from the bands' settings, how it is
//! applied, and that turning it on, off or around does not click.

use fundsp::prelude64::pink;
use prism::PluginProcessor;
use prism::engine::{MAX_BOOST, MAX_CUT};
use prism::filter::{Design, FilterType, NEUTRAL_Q, Shape, Slope, State, Tone};
use soundor::prelude::Parameters;
use soundor::testing::{CountingAllocator, TestProcessor, parameter};

#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

const RATE: f64 = 48_000.0;
const BLOCK: usize = 128;

const LOW_SHELF: f64 = 1.0;
const HIGH_SHELF: f64 = 2.0;
const LOW_CUT: f64 = 3.0;
const HIGH_CUT: f64 = 4.0;
const BAND_PASS: f64 = 6.0;
const DB48: f64 = 4.0;
const LEFT: f64 = 1.0;
const RIGHT: f64 = 2.0;
const MID: f64 = 3.0;
const SIDE: f64 = 4.0;

type Settings = Vec<(String, f64)>;

/// A band in `slot`, with the given fields set and in use.
fn band(slot: usize, fields: &[(&str, f64)]) -> Settings {
    [("Active", 1.0)]
        .iter()
        .chain(fields)
        .map(|(field, value)| (format!("band{slot}{field}"), *value))
        .collect()
}

fn bell(slot: usize, frequency: f64, gain: f64, q: f64) -> Settings {
    band(slot, &[("Frequency", frequency), ("Gain", gain), ("Q", q)])
}

fn on(slot: usize, channel: f64, mut settings: Settings) -> Settings {
    settings.push((format!("band{slot}Channel"), channel));
    settings
}

fn build(
    rate: f64,
    block: usize,
    channels: usize,
    auto_gain: bool,
    settings: &[(String, f64)],
) -> TestProcessor<PluginProcessor> {
    let mut builder = TestProcessor::<PluginProcessor>::new()
        .sample_rate(rate)
        .block_size(block)
        .channels(channels)
        .parameter("autoGain", f64::from(u8::from(auto_gain)));
    for (id, value) in settings {
        builder = builder.parameter(id, *value);
    }
    builder.build()
}

fn readout(processor: &TestProcessor<PluginProcessor>) -> f64 {
    processor.stream("compensation").expect("published")
}

/// The compensation, in dB, a new instance starts at.
fn compensation_at(rate: f64, channels: usize, settings: &[(String, f64)]) -> f64 {
    let mut processor = build(rate, BLOCK, channels, true, settings);
    processor.process_silence(BLOCK);
    readout(&processor)
}

fn compensation(settings: &[(String, f64)]) -> f64 {
    compensation_at(RATE, 2, settings)
}

fn assert_db(got: f64, expected: f64, tolerance: f64, what: &str) {
    assert!(
        (got - expected).abs() < tolerance,
        "{what}: {got:.3} dB, expected {expected:.3} dB"
    );
}

/// Pink noise between 20 Hz and 20 kHz, unrelated in the two channels, the
/// same every time.
fn pink_noise(rate: f64, seconds: f64) -> [Vec<f32>; 2] {
    let mut noise = pink() | pink();
    noise.set_sample_rate(rate);
    let limits = [(FilterType::LowCut, 20.0), (FilterType::HighCut, 20_000.0)].map(
        |(filter_type, frequency)| {
            let shape = Shape {
                filter_type,
                frequency,
                slope: Slope::Db48,
                q: NEUTRAL_Q,
                gain: 0.0,
            };
            Design::new(&shape, rate)
        },
    );
    let mut states = [[State::default(); 2]; 2];
    let mut out = [Vec::new(), Vec::new()];
    for _ in 0..(rate * seconds) as usize {
        let (left, right) = noise.get_stereo();
        for (channel, sample) in [left, right].into_iter().enumerate() {
            let limited = limits
                .iter()
                .zip(&mut states[channel])
                .fold(0.2 * f64::from(sample), |x, (design, state)| {
                    design.tick(state, x)
                });
            out[channel].push(limited as f32);
        }
    }
    out
}

/// The power of all channels together, past the first tenth.
fn power(channels: &[Vec<f32>]) -> f64 {
    channels
        .iter()
        .flat_map(|channel| &channel[channel.len() / 10..])
        .map(|&s| f64::from(s).powi(2))
        .sum()
}

fn decibels(ratio: f64) -> f64 {
    10.0 * ratio.log10()
}

fn sine(frequency: f64, frames: usize) -> Vec<f32> {
    (0..frames)
        .map(|i| (0.25 * (std::f64::consts::TAU * frequency * i as f64 / RATE).sin()) as f32)
        .collect()
}

#[test]
fn a_flat_response_needs_none_and_leaves_the_audio_as_it_is() {
    let noise = pink_noise(RATE, 0.2);
    for settings in [vec![], bell(1, 1000.0, 0.0, 1.0)] {
        assert_eq!(compensation(&settings), 0.0);
    }
    assert_eq!(build(RATE, BLOCK, 2, true, &[]).process(&noise), noise);
}

#[test]
fn a_boost_is_turned_down_and_a_cut_turned_up() {
    assert!(compensation(&bell(1, 1000.0, 9.0, 1.0)) < -1.0);
    assert!(compensation(&bell(1, 1000.0, -9.0, 1.0)) > 0.3);
    assert!(compensation(&band(1, &[("Type", LOW_CUT), ("Frequency", 200.0)])) > 0.5);
}

#[test]
fn a_wider_boost_is_turned_down_further() {
    let by_q = [0.3, 1.0, 4.0, 12.0, 40.0].map(|q| compensation(&bell(1, 1000.0, 12.0, q)));
    assert!(by_q.is_sorted(), "{by_q:?}");
    assert!(by_q[0] < by_q[4] - 6.0, "{by_q:?}");
}

#[test]
fn a_shelf_over_everything_is_taken_back_whole() {
    let shelf = band(
        1,
        &[
            ("Type", HIGH_SHELF),
            ("Frequency", 10.0),
            ("Gain", 6.0),
            ("Q", 5.0),
        ],
    );
    assert_db(compensation(&shelf), -6.0, 0.2, "shelf from 10 Hz");
}

#[test]
fn bands_that_do_not_play_do_not_count() {
    let playing = bell(1, 300.0, 6.0, 1.0);
    let expected = compensation(&playing);
    for unused in ["Active", "Enabled"] {
        let mut settings = playing.clone();
        settings.extend(bell(2, 2000.0, 18.0, 0.5));
        settings.push((format!("band2{unused}"), 0.0));
        assert_eq!(compensation(&settings), expected, "not {unused}");
    }
}

#[test]
fn it_is_about_the_bands_alone_not_the_gains() {
    let settings = bell(1, 1000.0, 9.0, 1.0);
    let expected = compensation(&settings);
    let mut trimmed = settings.clone();
    trimmed.push(("inputGain".into(), 12.0));
    trimmed.push(("outputGain".into(), -18.0));
    assert_eq!(compensation(&trimmed), expected);
}

/// The compensation worked out plainly: 2^17 even steps, and each band a
/// two by two matrix on (left, right).
fn reference(settings: &[(String, f64)], rate: f64, mono: bool) -> f64 {
    use rustfft::num_complex::Complex64 as C;
    let mut parameters = Parameters::default();
    for (id, value) in settings {
        soundor::testing::set_parameter(&mut parameters, id, *value).unwrap();
    }
    let bands: Vec<_> = prism::band_parameters(&parameters)
        .into_iter()
        .filter(prism::BandParameters::audible)
        .map(|band| (band.channel, Design::new(&band.shape, rate)))
        .collect();
    let steps = 1 << 17;
    let (low, high) = (20f64.ln(), 20_000f64.min(0.49 * rate).ln());
    let one = C::ONE;
    let mut sum = 0.0;
    for i in 0..steps {
        let frequency = (low + (high - low) * (i as f64 + 0.5) / steps as f64).exp();
        let tone = Tone::new(std::f64::consts::TAU * frequency / rate);
        let mut m = [[one, C::ZERO], [C::ZERO, one]];
        for (channel, design) in &bands {
            use prism::engine::Channel;
            let h = design.transfer(&tone);
            let (near, far) = ((h + one) * 0.5, (h - one) * 0.5);
            let b = match channel {
                Channel::Stereo => [[h, C::ZERO], [C::ZERO, h]],
                Channel::Left => [[h, C::ZERO], [C::ZERO, one]],
                Channel::Right => [[one, C::ZERO], [C::ZERO, h]],
                Channel::Mid => [[near, far], [far, near]],
                Channel::Side => [[near, -far], [-far, near]],
            };
            let cell = |r: usize, c: usize| b[r][0] * m[0][c] + b[r][1] * m[1][c];
            m = [[cell(0, 0), cell(0, 1)], [cell(1, 0), cell(1, 1)]];
        }
        sum += if mono {
            (m[0][0] + m[0][1]).norm_sqr()
        } else {
            0.5 * m.iter().flatten().map(|h| h.norm_sqr()).sum::<f64>()
        };
    }
    -decibels(sum / steps as f64)
}

/// Settings of every kind, narrow and steep ones, on every channel.
fn varied() -> Vec<(&'static str, Settings)> {
    let steep = |slot, kind, frequency, q| {
        band(
            slot,
            &[
                ("Type", kind),
                ("Frequency", frequency),
                ("Slope", DB48),
                ("Q", q),
            ],
        )
    };
    vec![
        ("bell", bell(1, 1000.0, 9.0, 1.0)),
        ("narrowest boost", bell(1, 1037.0, 30.0, 40.0)),
        ("narrowest boost, high", bell(1, 15_300.0, 30.0, 40.0)),
        ("narrowest cut", bell(1, 1037.0, -30.0, 40.0)),
        ("resonant steep cut", steep(1, HIGH_CUT, 3010.0, 40.0)),
        (
            "steep cuts",
            [
                steep(1, LOW_CUT, 80.0, 0.707),
                steep(2, HIGH_CUT, 9000.0, 0.707),
            ]
            .concat(),
        ),
        (
            "band pass",
            band(1, &[("Type", BAND_PASS), ("Frequency", 700.0), ("Q", 0.7)]),
        ),
        (
            "overlapping narrow bells",
            [
                bell(1, 1000.0, 18.0, 20.0),
                bell(2, 1010.0, 18.0, 30.0),
                bell(3, 1000.0, -9.0, 2.0),
            ]
            .concat(),
        ),
        (
            "low shelf and bell",
            [
                band(
                    1,
                    &[("Type", LOW_SHELF), ("Frequency", 120.0), ("Gain", 8.0)],
                ),
                bell(2, 90.0, -6.0, 1.0),
            ]
            .concat(),
        ),
        ("left", on(1, LEFT, bell(1, 500.0, 12.0, 0.7))),
        ("right", on(1, RIGHT, bell(1, 500.0, 12.0, 0.7))),
        ("mid", on(1, MID, bell(1, 500.0, 12.0, 0.7))),
        ("side", on(1, SIDE, bell(1, 500.0, 12.0, 0.7))),
        (
            "left, then mid",
            [
                on(1, LEFT, bell(1, 900.0, 15.0, 0.5)),
                on(2, MID, steep(2, HIGH_CUT, 800.0, 0.707)),
            ]
            .concat(),
        ),
        (
            "mid, then left",
            [
                on(1, MID, steep(1, HIGH_CUT, 800.0, 0.707)),
                on(2, LEFT, bell(2, 900.0, 15.0, 0.5)),
            ]
            .concat(),
        ),
        (
            "all five",
            [
                on(1, SIDE, bell(1, 3000.0, 10.0, 0.6)),
                on(2, RIGHT, bell(2, 2500.0, -14.0, 0.8)),
                bell(3, 400.0, 6.0, 1.5),
                on(4, MID, steep(4, LOW_CUT, 150.0, 1.5)),
                on(5, LEFT, bell(5, 5000.0, 12.0, 6.0)),
            ]
            .concat(),
        ),
    ]
}

#[test]
fn it_agrees_with_the_response_taken_finely_at_every_rate_and_layout() {
    for (what, settings) in varied() {
        for (rate, channels) in [
            (RATE, 2),
            (RATE, 1),
            (44_100.0, 2),
            (192_000.0, 2),
            (22_050.0, 2),
        ] {
            let expected = reference(&settings, rate, channels == 1).clamp(-MAX_CUT, MAX_BOOST);
            assert_db(
                compensation_at(rate, channels, &settings),
                expected,
                0.1,
                &format!("{what}, {rate} Hz, {channels} channels"),
            );
        }
    }
}

#[test]
fn a_narrow_boost_sounds_as_loud_wherever_it_is_dragged() {
    // Points missing its top would make the gain waver.
    let along: Vec<f64> = (0..60)
        .map(|i| compensation(&bell(1, 1000.0 * 1.003f64.powi(i), 30.0, 40.0)))
        .collect();
    let (low, high) = along
        .iter()
        .fold((f64::MAX, f64::MIN), |(l, h), &v| (l.min(v), h.max(v)));
    assert!(high - low < 0.05, "from {low:.3} to {high:.3} dB");
}

#[test]
fn the_order_of_left_right_and_mid_bands_counts() {
    // A mid band mixes the channels: boosting the right one before it is not
    // the same as after.
    let left = |slot| on(slot, LEFT, bell(slot, 900.0, 15.0, 0.5));
    let right = |slot| on(slot, RIGHT, bell(slot, 900.0, -15.0, 0.5));
    let mid = |slot| on(slot, MID, bell(slot, 900.0, -20.0, 0.5));
    let between = [left(1), mid(2), right(3)].concat();
    let last = [left(1), right(2), mid(3)].concat();
    assert!((compensation(&between) - compensation(&last)).abs() > 0.5);
    for settings in [between, last] {
        let expected = reference(&settings, RATE, false);
        assert_db(compensation(&settings), expected, 0.1, "in order");
    }
}

#[test]
fn pink_noise_comes_out_as_loud_as_it_went_in() {
    let noise = pink_noise(RATE, 8.0);
    let mono = [noise[0].clone()];
    for (what, settings) in varied() {
        // A resonance hears so little of the noise that chance decides.
        if what.contains("narrow") || what.contains("resonant") {
            continue;
        }
        let output = build(RATE, 512, 2, true, &settings).process(&noise);
        assert_db(decibels(power(&output) / power(&noise)), 0.0, 0.4, what);
        let output = build(RATE, 512, 1, true, &settings).process(&mono);
        let what = format!("{what}, mono");
        assert_db(decibels(power(&output) / power(&mono)), 0.0, 0.4, &what);
    }
}

#[test]
fn it_does_not_follow_the_signal() {
    let settings = bell(1, 1000.0, 12.0, 1.0);
    let expected = compensation(&settings);
    let mut processor = build(RATE, BLOCK, 2, true, &settings);
    for (frequency, level) in [(1000.0, 0.001), (1000.0, 4.0), (60.0, 1.0), (9000.0, 0.1)] {
        let tone: Vec<f32> = sine(frequency, 4800).iter().map(|s| s * level).collect();
        processor.process(&[&tone, &tone]);
        assert_eq!(readout(&processor), expected);
    }
}

#[test]
fn it_multiplies_both_channels_by_the_same_gain() {
    // The left is boosted alone; the balance between them stays the bands'.
    let settings = on(1, LEFT, bell(1, 1000.0, 12.0, 1.0));
    let input = sine(700.0, 24_000);
    let plain = build(RATE, BLOCK, 2, false, &settings).process(&[&input, &input]);
    let matched = build(RATE, BLOCK, 2, true, &settings).process(&[&input, &input]);
    let gain = compensation(&settings);
    for channel in 0..2 {
        let change =
            decibels(power(&matched[channel..=channel]) / power(&plain[channel..=channel]));
        assert_db(change, gain, 1e-3, &format!("channel {channel}"));
    }
}

#[test]
fn extreme_settings_stay_within_the_limits() {
    let all = |fields: &[(&str, f64)]| -> Settings {
        (1..=24).flat_map(|slot| band(slot, fields)).collect()
    };
    let boost = all(&[("Frequency", 1000.0), ("Gain", 30.0), ("Q", 0.025)]);
    assert_db(compensation(&boost), -MAX_CUT, 1e-3, "every band boosting");
    let silent = all(&[("Type", HIGH_CUT), ("Frequency", 10.0), ("Slope", DB48)]);
    assert_db(compensation(&silent), MAX_BOOST, 1e-3, "everything cut");
    let resonant = all(&[
        ("Type", LOW_CUT),
        ("Frequency", 30_000.0),
        ("Slope", DB48),
        ("Q", 40.0),
    ]);
    for rate in [8000.0, 44_100.0, 384_000.0] {
        for channels in [1, 2] {
            let gain = compensation_at(rate, channels, &resonant);
            assert!(
                (-MAX_CUT - 1e-3..=MAX_BOOST + 1e-3).contains(&gain),
                "{gain}"
            );
        }
    }
}

#[test]
fn a_new_sample_rate_or_layout_is_measured_before_it_plays() {
    let settings = band(
        1,
        &[("Type", HIGH_SHELF), ("Frequency", 9000.0), ("Gain", 15.0)],
    );
    let mut processor = build(RATE, BLOCK, 2, true, &settings);
    for rate in [22_050.0, 96_000.0, 44_100.0] {
        processor.prepare(rate, BLOCK);
        processor.process_silence(BLOCK);
        assert_eq!(readout(&processor), compensation_at(rate, 2, &settings));
    }
}

#[test]
fn bypass_and_solo_suspend_it() {
    let settings = bell(1, 1000.0, 12.0, 1.0);
    let expected = compensation(&settings);
    let input = sine(1000.0, 24_000);
    let level = |output: &[Vec<f32>]| {
        let half = input.len() / 2;
        let of = |samples: &[f32]| power(&[samples[half..].to_vec()]);
        decibels(of(&output[0]) / of(&input))
    };
    let mut processor = build(RATE, BLOCK, 2, true, &settings);

    processor.state_mut().solo_band = 1;
    // Soloed, a bell plays through a band pass, at 0 dB in its middle.
    assert_db(
        level(&processor.process(&[&input, &input])),
        0.0,
        0.01,
        "solo",
    );
    assert_eq!(readout(&processor), 0.0);
    processor.state_mut().solo_band = 0;
    assert_db(
        level(&processor.process(&[&input, &input])),
        12.0 + expected,
        0.01,
        "after solo",
    );
    assert_db(readout(&processor), expected, 1e-4, "after solo");

    processor.set_parameter("bypass", 1.0);
    processor.process(&[&input, &input]);
    assert_eq!(readout(&processor), 0.0);
    assert_eq!(processor.process(&[&input, &input])[0], input);
    // Changed while bypassed, it is right from the first sample after.
    processor.set_parameter("band1Gain", -12.0);
    processor.process(&[&input, &input]);
    processor.set_parameter("bypass", 0.0);
    processor.process_silence(BLOCK);
    let expected = compensation(&bell(1, 1000.0, -12.0, 1.0));
    assert_db(readout(&processor), expected, 1e-4, "after bypass");
}

/// The loudest there is above 8 kHz in `samples`, in dBFS: where a click
/// shows and a low sine does not.
fn click(samples: &[f32]) -> f64 {
    let shape = Shape {
        filter_type: FilterType::LowCut,
        frequency: 8000.0,
        slope: Slope::Db48,
        ..Shape::default()
    };
    let design = Design::new(&shape, RATE);
    let mut state = State::default();
    let peak = samples
        .iter()
        .map(|&s| design.tick(&mut state, f64::from(s)).abs())
        .skip(2400)
        .fold(1e-12, f64::max);
    20.0 * peak.log10()
}

/// Plays a 150 Hz sine for a second in blocks, `change` setting parameters
/// before each.
fn play(
    processor: &mut TestProcessor<PluginProcessor>,
    mut change: impl FnMut(usize, &mut TestProcessor<PluginProcessor>),
) -> Vec<f32> {
    let input = sine(150.0, RATE as usize);
    let mut output = Vec::new();
    for (block, input) in input.chunks(BLOCK).enumerate() {
        change(block, processor);
        output.extend(processor.process(&[input, input]).swap_remove(0));
    }
    assert!(output.iter().all(|s| s.is_finite()));
    output
}

fn switch(processor: &mut TestProcessor<PluginProcessor>, on: bool) {
    processor.set_parameter("autoGain", f64::from(u8::from(on)));
}

#[test]
fn turning_it_on_and_off_while_playing_glides() {
    let settings = bell(1, 150.0, 18.0, 0.3);
    let expected = compensation(&settings);
    assert!(expected < -10.0);
    let mut processor = build(RATE, BLOCK, 2, false, &settings);
    let mut seen = Vec::new();
    let output = play(&mut processor, |block, processor| {
        if block > 0 {
            seen.push(readout(processor));
        }
        match block {
            100 => switch(processor, true),
            250 => switch(processor, false),
            _ => {}
        }
    });
    assert_eq!(seen[98], 0.0);
    assert_db(seen[240], expected, 1e-3, "on");
    assert_db(seen[370], 0.0, 1e-3, "off again");
    // Only ever toward where it is going: no overshoot, no stale value.
    assert!(seen[100..240].is_sorted_by(|a, b| a >= b));
    assert!(seen[260..].is_sorted());
    assert!(click(&output) < -70.0, "{:.1} dBFS", click(&output));
}

#[test]
fn toggling_it_every_block_does_not_click() {
    let mut processor = build(RATE, BLOCK, 2, false, &bell(1, 150.0, 18.0, 0.3));
    let output = play(&mut processor, |block, processor| {
        switch(processor, block % 2 == 0)
    });
    // So fast it modulates the sine, which adds a little to what one change does.
    assert!(click(&output) < -65.0, "{:.1} dBFS", click(&output));
}

#[test]
fn it_follows_automated_bands_and_leaves_the_output_gain_alone() {
    let settings = [bell(1, 150.0, 0.0, 0.5), bell(2, 3000.0, 6.0, 1.0)].concat();
    let mut processor = build(RATE, BLOCK, 2, true, &settings);
    let mut lowest = 0f64;
    let output = play(&mut processor, |block, processor| {
        // Everything at once: a band, the output gain and Auto Gain itself.
        let swing = (block as f64 * 0.05).sin();
        processor.set_parameter("band1Gain", 12.0 * swing);
        processor.set_parameter("outputGain", -6.0 * swing);
        switch(processor, block % 100 < 80);
        if block > 0 {
            lowest = lowest.min(readout(processor));
        }
        let gain = parameter(processor.parameters(), "outputGain").unwrap();
        assert!((gain + 6.0 * swing).abs() < 1e-5);
    });
    assert!(lowest < -4.0, "{lowest:.2} dB");
    assert!(click(&output) < -70.0, "{:.1} dBFS", click(&output));
    assert_eq!(processor.allocations(), 0);

    processor.set_parameter("band1Gain", 9.0);
    switch(&mut processor, true);
    processor.process_silence(24_000);
    let mut expected = settings;
    expected.push(("band1Gain".into(), 9.0));
    assert_db(
        readout(&processor),
        compensation(&expected),
        1e-3,
        "settled",
    );
}

#[test]
fn it_keeps_up_with_24_steep_bands_automated_without_end() {
    for rate in [44_100.0, 192_000.0] {
        let settings: Settings = (1..=24)
            .flat_map(|slot| {
                band(
                    slot,
                    &[
                        ("Type", if slot % 2 == 0 { LOW_CUT } else { HIGH_CUT }),
                        ("Slope", DB48),
                        ("Channel", (slot % 5) as f64),
                        ("Q", 4.0),
                        ("Frequency", if slot % 2 == 0 { 20.0 } else { 20_000.0 }),
                    ],
                )
            })
            .collect();
        let mut processor = build(rate, BLOCK, 2, true, &settings);
        processor.process_silence(BLOCK);
        let mut last = readout(&processor);
        let mut still = 0.0f64;
        let mut longest = 0.0f64;
        for block in 0..(rate as usize / BLOCK) {
            for slot in 1..=24 {
                let frequency = 1000.0 * (1.0 + 0.5 * ((block + slot) as f64 * 0.05).sin());
                processor.set_parameter(&format!("band{slot}Frequency"), frequency);
            }
            processor.process_silence(BLOCK);
            let now = readout(&processor);
            still = if now == last {
                still + BLOCK as f64 / rate
            } else {
                0.0
            };
            longest = longest.max(still);
            last = now;
        }
        assert!(longest < 0.1, "{rate} Hz: nothing new for {longest:.3} s");
        assert_eq!(processor.allocations(), 0);
    }
}

#[test]
fn the_output_does_not_depend_on_the_block_size() {
    let input = sine(440.0, 9000);
    let settings = varied().pop().unwrap().1;
    let outputs = [1, 7, 333, 4096].map(|block| {
        let mut processor = build(RATE, block, 2, true, &settings);
        let mut output = processor.process(&[&input, &input]);
        // A change measured while playing, at the same sample for all.
        processor.set_parameter("band3Gain", -12.0);
        output.extend(processor.process(&[&input, &input]));
        switch(&mut processor, false);
        output.extend(processor.process(&[&input, &input]));
        output
    });
    for output in &outputs[1..] {
        assert!(output == &outputs[0]);
    }
}
