//! Delta listening: the bands' output less their input, how it meets bypass,
//! solo, Auto Gain and the gains, and that nothing saves it.

use prism::engine::{Channel, Engine, Settings};
use prism::filter::{FilterType, NEUTRAL_Q, Shape, Slope};
use prism::{BANDS, BandParameters, PluginController, PluginProcessor};
use soundor::RestoreReport;
use soundor::testing::{CountingAllocator, TestController, TestEditor, TestProcessor};

#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

const RATE: f64 = 48_000.0;
const BLOCK: usize = 128;

type Bands = [BandParameters; BANDS];

/// Settings with delta off, and nothing else on.
fn settings(bands: &Bands) -> Settings<'_> {
    Settings {
        bands,
        solo_band: 0,
        delta_listening: false,
        bypass: false,
        auto_gain: false,
        input_gain: 0.0,
        output_gain: 0.0,
    }
}

fn band(filter_type: FilterType, frequency: f64, gain: f64, channel: Channel) -> BandParameters {
    BandParameters {
        active: true,
        enabled: true,
        shape: Shape {
            filter_type,
            frequency,
            gain,
            q: NEUTRAL_Q,
            slope: Slope::Db24,
        },
        channel,
        ..BandParameters::default()
    }
}

fn bands(used: &[BandParameters]) -> Bands {
    let mut bands = Bands::default();
    bands[..used.len()].copy_from_slice(used);
    bands
}

/// Noise, the same every time: every frequency, and unrelated for each seed.
fn noise(seed: u32, frames: usize) -> Vec<f32> {
    let mut state = seed;
    (0..frames)
        .map(|_| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (f64::from(state) / f64::from(u32::MAX) - 0.5) as f32 * 0.5
        })
        .collect()
}

fn sine(frequency: f64, frames: usize) -> Vec<f32> {
    (0..frames)
        .map(|i| (0.25 * (std::f64::consts::TAU * frequency * i as f64 / RATE).sin()) as f32)
        .collect()
}

/// Two channels of `input` through a new engine at `settings`.
fn stereo(settings: &Settings, input: &[Vec<f32>; 2]) -> [Vec<f32>; 2] {
    let mut engine = Engine::new(RATE, false, settings);
    let [mut left, mut right] = input.clone();
    for (left, right) in left.chunks_mut(BLOCK).zip(right.chunks_mut(BLOCK)) {
        engine.process(settings, left, Some(right));
    }
    [left, right]
}

fn mono(settings: &Settings, input: &[f32]) -> Vec<f32> {
    let mut engine = Engine::new(RATE, true, settings);
    let mut output = input.to_vec();
    for block in output.chunks_mut(BLOCK) {
        engine.process(settings, block, None);
    }
    output
}

fn assert_same(got: &[f32], expected: impl Iterator<Item = f64>, what: &str) {
    for (i, (got, expected)) in got.iter().zip(expected).enumerate() {
        assert!(
            (f64::from(*got) - expected).abs() < 1e-6,
            "{what}, sample {i}: {got}, expected {expected}"
        );
    }
}

fn peak(samples: &[f32]) -> f32 {
    samples.iter().fold(0.0, |peak, s| peak.max(s.abs()))
}

fn linear(decibels: f64) -> f64 {
    10f64.powf(decibels / 20.0)
}

/// Every kind of routing there is, alone and combined.
fn setups() -> Vec<(&'static str, Bands)> {
    use Channel::{Left, Mid, Right, Side, Stereo};
    use FilterType::{Bell, HighShelf, LowCut, LowShelf, Notch};
    let boost = |channel| bands(&[band(Bell, 1000.0, 9.0, channel)]);
    vec![
        ("a boost", boost(Stereo)),
        ("a cut", bands(&[band(Bell, 1000.0, -9.0, Stereo)])),
        ("left", boost(Left)),
        ("right", boost(Right)),
        ("mid", boost(Mid)),
        ("side", boost(Side)),
        (
            "left into mid into side into right",
            bands(&[
                band(LowShelf, 200.0, 6.0, Left),
                band(Bell, 1000.0, -12.0, Mid),
                band(HighShelf, 6000.0, 8.0, Side),
                band(Notch, 3000.0, 0.0, Right),
                band(LowCut, 60.0, 0.0, Stereo),
            ]),
        ),
    ]
}

#[test]
fn delta_is_what_the_bands_put_out_less_what_they_were_given() {
    let input = [noise(1, 9600), noise(2, 9600)];
    for (what, bands) in setups() {
        let normal = settings(&bands);
        let delta = Settings {
            delta_listening: true,
            ..settings(&bands)
        };
        // From the first sample on: a delay of even one would show in noise.
        let equalized = stereo(&normal, &input);
        let difference = stereo(&delta, &input);
        for channel in 0..2 {
            let expected = equalized[channel]
                .iter()
                .zip(&input[channel])
                .map(|(eq, dry)| f64::from(*eq) - f64::from(*dry));
            assert_same(&difference[channel], expected, what);
        }
        assert!(peak(&difference[0]).max(peak(&difference[1])) > 0.01);

        let equalized = mono(&normal, &input[0]);
        let expected = equalized
            .iter()
            .zip(&input[0])
            .map(|(eq, dry)| f64::from(*eq) - f64::from(*dry));
        assert_same(&mono(&delta, &input[0]), expected, what);
    }
}

#[test]
fn a_channel_no_band_filters_is_silent() {
    let input = [noise(1, 4800), noise(2, 4800)];
    let left = bands(&[band(FilterType::Bell, 1000.0, 9.0, Channel::Left)]);
    let output = stereo(
        &Settings {
            delta_listening: true,
            ..settings(&left)
        },
        &input,
    );
    assert!(peak(&output[0]) > 0.01);
    assert_eq!(peak(&output[1]), 0.0);
}

#[test]
fn an_eq_that_changes_nothing_is_silent() {
    use FilterType::{Bell, HighShelf, LowCut, LowShelf};
    let input = [noise(1, 9600), noise(2, 9600)];
    let off = BandParameters {
        enabled: false,
        ..band(LowCut, 500.0, 0.0, Channel::Stereo)
    };
    let unused = BandParameters {
        active: false,
        ..band(Bell, 500.0, 12.0, Channel::Stereo)
    };
    let cases = [
        ("no bands", bands(&[])),
        ("bands off or not in use", bands(&[off, unused])),
        (
            "flat bands",
            bands(&[
                band(Bell, 1000.0, 0.0, Channel::Stereo),
                band(LowShelf, 100.0, 0.0, Channel::Left),
                band(HighShelf, 8000.0, 0.0, Channel::Side),
            ]),
        ),
    ];
    for (what, bands) in cases {
        let output = stereo(
            &Settings {
                delta_listening: true,
                auto_gain: true,
                input_gain: 12.0,
                output_gain: 24.0,
                ..settings(&bands)
            },
            &input,
        );
        let peak = peak(&output[0]).max(peak(&output[1]));
        assert!(peak < 1e-6, "{what}: {peak}");
    }
}

/// The delta's amplitude for a sine, over its input's, once settled.
fn ratio(parameters: BandParameters, frequency: f64) -> f64 {
    let bands = bands(&[parameters]);
    let input = sine(frequency, RATE as usize);
    let output = mono(
        &Settings {
            delta_listening: true,
            ..settings(&bands)
        },
        &input,
    );
    let half = input.len() / 2;
    f64::from(peak(&output[half..])) / f64::from(peak(&input[half..]))
}

#[test]
fn a_boost_and_a_cut_leave_what_they_add_and_take() {
    let bell = |gain| band(FilterType::Bell, 1000.0, gain, Channel::Stereo);
    // At its centre a bell shifts no phase: what is left is |gain - 1|.
    for gain in [12.0, 3.0, -3.0, -12.0] {
        let expected = (linear(gain) - 1.0).abs();
        let got = ratio(bell(gain), 1000.0);
        assert!((got - expected).abs() < 1e-3, "{gain} dB: {got}");
    }
    // Far away it does next to nothing.
    assert!(ratio(bell(12.0), 20.0) < 0.1);
}

#[test]
fn a_phase_shift_alone_is_heard() {
    // A 24 dB/oct low cut at its own frequency, a Butterworth filter, is at
    // -3 dB and turned half way round: the difference is 1 + 0.707, more
    // than the 0.293 the levels alone would leave.
    let cut = band(FilterType::LowCut, 1000.0, 0.0, Channel::Stereo);
    let got = ratio(cut, 1000.0);
    assert!((got - 1.7071).abs() < 5e-3, "{got}");
}

#[test]
fn input_and_output_gain_scale_it_and_auto_gain_does_not() {
    let input = [noise(3, 9600), noise(4, 9600)];
    let (_, bands) = setups().pop().unwrap();
    let plain = stereo(
        &Settings {
            delta_listening: true,
            ..settings(&bands)
        },
        &input,
    );
    for (input_gain, output_gain, auto_gain) in [
        (-6.0, 0.0, false),
        (0.0, 9.0, false),
        (5.0, -11.0, true),
        (0.0, 0.0, true),
    ] {
        let output = stereo(
            &Settings {
                delta_listening: true,
                auto_gain,
                input_gain,
                output_gain,
                ..settings(&bands)
            },
            &input,
        );
        let gain = linear(input_gain + output_gain);
        for channel in 0..2 {
            let expected = plain[channel].iter().map(|s| f64::from(*s) * gain);
            assert_same(
                &output[channel],
                expected,
                &format!("{input_gain} dB in, {output_gain} dB out, Auto Gain {auto_gain}"),
            );
        }
    }
}

// The processor, reading delta from the editor's state.

struct Plugin {
    processor: TestProcessor<PluginProcessor>,
}

/// A wide 12 dB bell at 1 kHz in slot 1.
fn plugin() -> Plugin {
    let processor = TestProcessor::<PluginProcessor>::new()
        .sample_rate(RATE)
        .block_size(BLOCK)
        .channels(2)
        .parameter("band1Active", 1.0)
        .parameter("band1Gain", 12.0)
        .parameter("band1Q", 0.5)
        .build();
    Plugin { processor }
}

impl Plugin {
    fn delta(&mut self, on: bool) {
        self.processor.state_mut().delta_listening = on;
    }

    /// What a 1 kHz sine's level is multiplied by, once settled.
    fn ratio(&mut self) -> f64 {
        let input = sine(1000.0, 24_000);
        let output = self.processor.process(&[&input, &input]);
        f64::from(peak(&output[0][12_000..])) / f64::from(peak(&input[12_000..]))
    }

    fn assert_ratio(&mut self, expected: f64, what: &str) {
        let got = self.ratio();
        assert!(
            (got - expected).abs() < 1e-3 * expected.max(1.0),
            "{what}: {got}, expected {expected}"
        );
    }

    fn compensation(&self) -> f64 {
        self.processor.stream("compensation").expect("published")
    }
}

#[test]
fn it_is_off_until_asked_for_and_off_again_after() {
    let mut plugin = plugin();
    plugin.assert_ratio(linear(12.0), "a new instance");
    plugin.delta(true);
    plugin.assert_ratio(linear(12.0) - 1.0, "delta");
    plugin.delta(false);
    plugin.assert_ratio(linear(12.0), "after delta");
}

#[test]
fn with_delta_off_again_the_output_is_as_if_it_had_never_been_on() {
    let (mut used, mut untouched) = (plugin(), plugin());
    let input = noise(5, 9600);
    let run = |plugin: &mut Plugin| plugin.processor.process(&[&input, &input]);
    used.delta(true);
    assert_ne!(run(&mut used), run(&mut untouched));
    used.delta(false);
    run(&mut used);
    run(&mut untouched);
    // The filters ran on meanwhile, so there is nothing to catch up with.
    assert_eq!(run(&mut used), run(&mut untouched));
}

#[test]
fn it_ends_with_the_last_editor_or_a_restored_project() {
    let controller = TestController::<PluginController>::new();
    let on = || controller.task(|ctx| ctx.state.delta_listening.get());
    let start = || {
        controller.task(|ctx| ctx.state.delta_listening.set(true));
        assert!(on());
    };
    assert!(!on());
    let first = controller.open_editor(TestEditor::new(1200.0, 720.0));
    let second = controller.open_editor(TestEditor::new(1200.0, 720.0));
    start();
    controller.close_editor(first);
    assert!(on(), "another editor is still open");
    controller.close_editor(second);
    assert!(!on());

    controller.open_editor(TestEditor::new(1200.0, 720.0));
    assert!(!on());
    start();
    controller.restored(&RestoreReport::default());
    assert!(!on());
}

#[test]
fn switching_it_at_every_block_does_not_click() {
    // A low sine: whatever moves faster than it can is a click.
    let mut plugin = plugin();
    let input = sine(60.0, 9600);
    let mut output = Vec::new();
    for (index, block) in input.chunks(BLOCK).enumerate() {
        plugin.delta(index % 3 == 0);
        output.extend(plugin.processor.process(&[block, block]).remove(0));
    }
    let step = |s: &[f32]| s.windows(2).fold(0.0f32, |m, w| m.max((w[1] - w[0]).abs()));
    // A 10 ms fade over 480 samples moves the 0.25 sine by 0.25 / 480 more.
    let limit = 1.5 * step(&input) + 0.25 / 480.0;
    // Past the filter's answer to the sine starting.
    let step = step(&output[2400..]);
    assert!(step < limit, "{step} of {limit}");
}

#[test]
fn it_works_at_every_sample_rate() {
    let bands = bands(&[band(FilterType::Bell, 1000.0, 12.0, Channel::Stereo)]);
    let normal = settings(&bands);
    let delta = Settings {
        delta_listening: true,
        ..settings(&bands)
    };
    for rate in [22_050.0, 44_100.0, 96_000.0, 192_000.0] {
        let input = noise(9, 4800);
        let run = |settings: &Settings| {
            let mut output = input.clone();
            Engine::new(rate, true, settings).process(settings, &mut output, None);
            output
        };
        let expected = run(&normal);
        let expected = expected.iter().zip(&input);
        let expected = expected.map(|(eq, dry)| f64::from(*eq) - f64::from(*dry));
        assert_same(&run(&delta), expected, &format!("{rate} Hz"));
    }
}

#[test]
fn it_goes_on_when_the_host_prepares_again() {
    let mut plugin = plugin();
    plugin.delta(true);
    plugin.ratio();
    plugin.processor.prepare(RATE, 64);
    // From the first sample: no burst of the full signal as playback starts.
    let input = vec![0.25f32; 64];
    let output = plugin.processor.process(&[&input, &input]);
    assert!(output[0][0].abs() < 0.2, "{}", output[0][0]);
    plugin.assert_ratio(linear(12.0) - 1.0, "prepared again");
}

#[test]
fn bypass_comes_first_also_when_automated() {
    let mut plugin = plugin();
    plugin.delta(true);
    plugin.ratio();
    let input = noise(6, 4800);
    for _ in 0..2 {
        plugin.processor.set_parameter("bypass", 1.0);
        plugin.processor.process(&[&input, &input]); // the crossfade
        assert_eq!(plugin.processor.process(&[&input, &input])[0], input);
        plugin.processor.set_parameter("bypass", 0.0);
        plugin.assert_ratio(linear(12.0) - 1.0, "after bypass");
    }
}

#[test]
fn solo_and_delta_come_and_go_on_their_own() {
    let mut plugin = plugin();
    // A second band at the same place: 12 dB and 6 dB, one after the other.
    plugin.processor.set_parameter("band2Active", 1.0);
    plugin.processor.set_parameter("band2Gain", 6.0);
    let (first, both) = (linear(12.0), linear(18.0));
    plugin.delta(true);
    plugin.assert_ratio(both - 1.0, "delta");
    plugin.processor.state_mut().solo_band = 1;
    plugin.assert_ratio(first - 1.0, "delta of band 1");
    plugin.processor.state_mut().solo_band = 2;
    plugin.assert_ratio(both - first, "delta of band 2");
    assert_eq!(plugin.compensation(), 0.0);
    // Turning the soloed band off pauses the solo: the whole delta plays.
    plugin.processor.set_parameter("band2Enabled", 0.0);
    plugin.assert_ratio(first - 1.0, "with the soloed band off");
    plugin.processor.set_parameter("band2Enabled", 1.0);
    plugin.delta(false);
    plugin.assert_ratio(1.0, "solo");
    plugin.delta(true);
    plugin.processor.state_mut().solo_band = 0;
    plugin.assert_ratio(both - 1.0, "after solo");
}

#[test]
fn with_a_solo_it_is_what_that_band_alone_changes_where_it_sits() {
    let input = [noise(10, 9600), noise(11, 9600)];
    let (_, all) = setups().pop().unwrap();
    for slot in 0..5 {
        // The chain up to the band, with it and without it.
        let (mut with, mut without) = (Bands::default(), Bands::default());
        with[..=slot].copy_from_slice(&all[..=slot]);
        without[..slot].copy_from_slice(&all[..slot]);
        let after = stereo(&settings(&with), &input);
        let before = stereo(&settings(&without), &input);
        let output = stereo(
            &Settings {
                delta_listening: true,
                solo_band: slot as u8 + 1,
                auto_gain: true,
                ..settings(&all)
            },
            &input,
        );
        for channel in 0..2 {
            let expected = after[channel]
                .iter()
                .zip(&before[channel])
                .map(|(after, before)| f64::from(*after) - f64::from(*before));
            assert_same(&output[channel], expected, &format!("band {}", slot + 1));
        }
        assert!(peak(&output[0]).max(peak(&output[1])) > 0.01);
    }
}

#[test]
fn a_soloed_band_that_changes_nothing_is_silent() {
    let bands = bands(&[
        band(FilterType::Bell, 1000.0, 12.0, Channel::Stereo),
        band(FilterType::Bell, 2000.0, 0.0, Channel::Stereo),
    ]);
    let output = mono(
        &Settings {
            delta_listening: true,
            solo_band: 2,
            ..settings(&bands)
        },
        &noise(12, 9600),
    );
    assert!(peak(&output) < 1e-6);
}

#[test]
fn auto_gain_is_suspended_and_then_resumes() {
    let mut plugin = plugin();
    plugin.processor.set_parameter("autoGain", 1.0);
    let matched = plugin.ratio();
    let compensation = plugin.compensation();
    assert!(compensation < -1.0, "{compensation}");

    plugin.delta(true);
    plugin.assert_ratio(linear(12.0) - 1.0, "delta");
    assert_eq!(plugin.compensation(), 0.0);
    assert!(plugin.processor.parameters().auto_gain);

    plugin.delta(false);
    plugin.assert_ratio(matched, "after delta");
    assert!((plugin.compensation() - compensation).abs() < 1e-4);
}

#[test]
fn the_meter_reads_the_delta() {
    let mut plugin = plugin();
    plugin.delta(true);
    let ratio = plugin.ratio();
    let levels = plugin
        .processor
        .stream_buffer::<f32>("outputLevels")
        .expect("levels published");
    let expected = 20.0 * (0.25 * ratio).log10();
    assert!((f64::from(levels[0]) - expected).abs() < 0.05, "{levels:?}");
}

#[test]
fn switching_it_does_not_allocate_and_stays_finite() {
    let mut plugin = plugin();
    let input = noise(7, 1024);
    for on in [true, false, true] {
        plugin.delta(on);
        let output = plugin.processor.process(&[&input, &input]);
        assert!(output.iter().flatten().all(|s| s.is_finite()));
    }
    assert_eq!(plugin.processor.allocations(), 0);
}

#[test]
fn the_output_does_not_depend_on_the_block_size() {
    let (_, bands) = setups().pop().unwrap();
    let settings = Settings {
        delta_listening: true,
        ..settings(&bands)
    };
    let input = noise(8, 5000);
    let run = |block: usize| {
        let mut engine = Engine::new(RATE, false, &settings);
        let (mut left, mut right) = (input.clone(), input.clone());
        for (left, right) in left.chunks_mut(block).zip(right.chunks_mut(block)) {
            engine.process(&settings, left, Some(right));
        }
        (left, right)
    };
    let whole = run(5000);
    for block in [1, 7, 333] {
        assert_eq!(run(block), whole);
    }
}
