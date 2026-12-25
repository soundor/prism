//! Dynamic bands: how far a level moves a band's gain, how fast, and what it
//! listens to.

use prism::engine::{Channel, Dynamics, Engine, LEVEL_FLOOR, Settings};
use prism::filter::{FilterType, Shape, Slope};
use prism::{BANDS, BandParameters, PluginProcessor};
use soundor::testing::{CountingAllocator, TestProcessor};

#[global_allocator]
static ALLOCATOR: CountingAllocator = CountingAllocator;

const RATE: f64 = 48_000.0;

/// 8 dB down at most, by two thirds of what is over -20 dBFS.
const DUCK: Dynamics = Dynamics {
    enabled: true,
    range: -8.0,
    threshold: -20.0,
    ratio: 3.0,
    attack: 0.01,
    release: 0.12,
};

fn band(filter_type: FilterType, frequency: f64, gain: f64, dynamics: Dynamics) -> BandParameters {
    BandParameters {
        active: true,
        enabled: true,
        shape: Shape {
            filter_type,
            frequency,
            gain,
            q: 1.0,
            slope: Slope::Db24,
        },
        channel: Channel::Stereo,
        dynamics,
    }
}

fn bell(gain: f64, dynamics: Dynamics) -> BandParameters {
    band(FilterType::Bell, 1000.0, gain, dynamics)
}

fn slots(used: &[BandParameters]) -> [BandParameters; BANDS] {
    let mut bands = [BandParameters::default(); BANDS];
    bands[..used.len()].copy_from_slice(used);
    bands
}

/// An engine and the bands it plays, run a block at a time.
struct Rig {
    engine: Engine,
    bands: [BandParameters; BANDS],
    bypass: bool,
}

impl Rig {
    fn new(rate: f64, used: &[BandParameters]) -> Self {
        let bands = slots(used);
        Self {
            engine: Engine::new(rate, false, &settings(&bands, false)),
            bands,
            bypass: false,
        }
    }

    fn run(&mut self, left: &[f32], right: &[f32]) -> (Vec<f32>, Vec<f32>) {
        let (mut l, mut r) = (left.to_vec(), right.to_vec());
        for (l, r) in l.chunks_mut(64).zip(r.chunks_mut(64)) {
            self.engine
                .process(&settings(&self.bands, self.bypass), l, Some(r));
        }
        (l, r)
    }

    /// The first band's level and gain change.
    fn first(&self) -> (f64, f64) {
        self.engine.dynamics()[0]
    }
}

fn settings(bands: &[BandParameters; BANDS], bypass: bool) -> Settings<'_> {
    Settings {
        bands,
        solo_band: 0,
        delta_listening: false,
        bypass,
        auto_gain: false,
        input_gain: 0.0,
        output_gain: 0.0,
    }
}

/// A sine peaking at `dbfs`.
fn sine(rate: f64, frequency: f64, dbfs: f64, seconds: f64) -> Vec<f32> {
    let amplitude = 10f64.powf(dbfs / 20.0);
    (0..(rate * seconds) as usize)
        .map(|i| (amplitude * (std::f64::consts::TAU * frequency * i as f64 / rate).sin()) as f32)
        .collect()
}

/// The gain from `input` to `output` over their last quarter, in dB.
fn gain(input: &[f32], output: &[f32]) -> f64 {
    let power = |s: &[f32]| -> f64 {
        s[s.len() * 3 / 4..]
            .iter()
            .map(|&x| f64::from(x).powi(2))
            .sum()
    };
    10.0 * (power(output) / power(input)).log10()
}

fn assert_near(got: f64, expected: f64, tolerance: f64, what: &str) {
    assert!(
        (got - expected).abs() < tolerance,
        "{what}: {got:.3}, expected {expected:.3}"
    );
}

#[test]
fn a_level_over_the_threshold_moves_the_gain_by_the_ratio_up_to_the_range() {
    let lift = Dynamics {
        range: 7.0,
        threshold: -18.0,
        ratio: 4.0,
        ..DUCK
    };
    // The band's settings, a sine's level, and the gain that comes out.
    let cases = [
        ("below the threshold", 3.0, DUCK, -26.0, 3.0),
        ("turned down", 3.0, DUCK, -12.0, 3.0 - 16.0 / 3.0),
        ("turned down as far as it goes", 3.0, DUCK, -2.0, -5.0),
        ("turned up", -2.0, lift, -12.0, 2.5),
        ("turned up as far as it goes", -2.0, lift, -4.0, 5.0),
        (
            "a range of zero",
            3.0,
            Dynamics { range: 0.0, ..DUCK },
            -6.0,
            3.0,
        ),
    ];
    for rate in [44_100.0, 48_000.0, 96_000.0] {
        for (what, own, dynamics, level, expected) in cases {
            let input = sine(rate, 1000.0, level, 1.5);
            let mut rig = Rig::new(rate, &[bell(own, dynamics)]);
            let (l, r) = rig.run(&input, &input);
            let what = format!("{what} at {rate} Hz");
            assert_near(gain(&input, &l), expected, 0.1, &what);
            assert_near(gain(&input, &r), expected, 0.1, &what);
            assert_near(rig.first().0, level, 0.1, &format!("{what}, level"));
            assert_near(
                rig.first().1,
                expected - own,
                0.1,
                &format!("{what}, change"),
            );
        }
    }
}

#[test]
fn shelves_go_by_what_is_on_their_side() {
    for (filter_type, inside, outside) in [
        (FilterType::LowShelf, 40.0, 12_000.0),
        (FilterType::HighShelf, 12_000.0, 40.0),
    ] {
        let shelf = band(filter_type, 700.0, 4.0, DUCK);
        for (frequency, change) in [(inside, -16.0 / 3.0), (outside, 0.0)] {
            let input = sine(RATE, frequency, -12.0, 1.5);
            let mut rig = Rig::new(RATE, &[shelf]);
            rig.run(&input, &input);
            let what = format!("{filter_type:?}, {frequency} Hz");
            assert_near(rig.first().1, change, 0.15, &what);
        }
    }
}

#[test]
fn a_band_goes_by_its_part_of_the_input_and_not_by_the_other_bands() {
    let far = sine(RATE, 60.0, -3.0, 1.0);
    let mut rig = Rig::new(RATE, &[bell(0.0, DUCK)]);
    rig.run(&far, &far);
    assert_eq!(rig.first().1, 0.0, "a loud sound elsewhere");

    // A boost before it would have taken the level over the threshold.
    let input = sine(RATE, 1000.0, -24.0, 1.0);
    let boost = bell(18.0, Dynamics::default());
    let mut rig = Rig::new(RATE, &[boost, bell(0.0, DUCK)]);
    rig.run(&input, &input);
    assert_eq!(rig.engine.dynamics()[1].1, 0.0, "after a boost");
}

#[test]
fn a_band_goes_by_the_channel_it_is_on() {
    let loud = sine(RATE, 1000.0, -12.0, 1.0);
    let quiet = vec![0.0f32; loud.len()];
    let inverse: Vec<f32> = loud.iter().map(|s| -s).collect();
    let full = -16.0 / 3.0;
    let cases = [
        // The louder channel moves both.
        (Channel::Stereo, &quiet, full),
        (Channel::Left, &quiet, full),
        (Channel::Right, &quiet, 0.0),
        (Channel::Mid, &loud, full),
        (Channel::Side, &loud, 0.0),
        (Channel::Mid, &inverse, 0.0),
        (Channel::Side, &inverse, full),
    ];
    for (channel, right, change) in cases {
        let on = BandParameters {
            channel,
            ..bell(0.0, DUCK)
        };
        let mut rig = Rig::new(RATE, &[on]);
        rig.run(&loud, right);
        assert_near(rig.first().1, change, 0.1, &format!("{channel:?}"));
    }
}

#[test]
fn attack_and_release_are_time_constants() {
    for (attack, release) in [(0.05, 0.12), (0.1, 0.4)] {
        let dynamics = Dynamics {
            attack,
            release,
            ..DUCK
        };
        // High enough up that the detector itself takes no time to speak of.
        let mut rig = Rig::new(RATE, &[band(FilterType::Bell, 7123.0, 0.0, dynamics)]);
        let full = -16.0 / 3.0;
        let burst = sine(RATE, 7123.0, -12.0, attack);
        rig.run(&burst, &burst);
        assert_near(rig.first().1 / full, 0.632, 0.04, "after the attack");
        let hold = sine(RATE, 7123.0, -12.0, 1.5);
        rig.run(&hold, &hold);
        assert_near(rig.first().1, full, 0.05, "held");
        let silence = vec![0.0f32; (release * RATE) as usize];
        rig.run(&silence, &silence);
        assert_near(rig.first().1 / full, 0.368, 0.04, "after the release");
    }
}

#[test]
fn a_low_note_moves_the_gain_smoothly() {
    let input = sine(RATE, 40.0, -12.0, 1.0);
    for filter_type in [FilterType::Bell, FilterType::LowShelf] {
        let frequency = if filter_type == FilterType::Bell {
            40.0
        } else {
            200.0
        };
        let mut rig = Rig::new(RATE, &[band(filter_type, frequency, 0.0, DUCK)]);
        rig.run(&input, &input);
        let (mut low, mut high) = (f64::MAX, f64::MIN);
        // The gain does not follow the wave itself.
        for block in input.chunks(64) {
            rig.run(block, block);
            low = low.min(rig.first().1);
            high = high.max(rig.first().1);
        }
        assert!(high - low < 0.2, "{filter_type:?}: {:.3} dB", high - low);
    }
}

#[test]
fn types_without_gain_are_never_dynamic() {
    let input = sine(RATE, 1000.0, -6.0, 0.25);
    for filter_type in [
        FilterType::LowCut,
        FilterType::HighCut,
        FilterType::Notch,
        FilterType::BandPass,
    ] {
        let mut dynamic = Rig::new(RATE, &[band(filter_type, 900.0, 0.0, DUCK)]);
        let plain = band(filter_type, 900.0, 0.0, Dynamics::default());
        let mut plain = Rig::new(RATE, &[plain]);
        assert_eq!(dynamic.run(&input, &input), plain.run(&input, &input));
        assert_eq!(dynamic.first(), (LEVEL_FLOOR, 0.0));
    }
}

#[test]
fn a_band_that_is_not_dynamic_or_not_heard_changes_nothing() {
    let input = sine(RATE, 1000.0, -6.0, 0.5);
    let mut rig = Rig::new(RATE, &[bell(3.0, DUCK)]);
    rig.run(&input, &input);
    assert!(rig.first().1 < -5.0);
    rig.bypass = true;
    rig.run(&input, &input);
    assert_eq!(rig.first(), (LEVEL_FLOOR, 0.0), "bypassed");
    rig.bypass = false;
    rig.run(&input, &input);
    assert!(rig.first().1 < -5.0, "back from bypass");

    // Turned off, it goes back to its own gain, exactly.
    rig.bands[0].dynamics.enabled = false;
    rig.run(&input, &input);
    assert_eq!(rig.first(), (LEVEL_FLOOR, 0.0), "dynamics off");
    let (l, _) = rig.run(&input, &input);
    assert_near(gain(&input, &l), 3.0, 0.01, "its own gain");

    rig.bands[0].dynamics.enabled = true;
    rig.bands[0].enabled = false;
    rig.run(&input, &input);
    assert_eq!(rig.first(), (LEVEL_FLOOR, 0.0), "band off");
}

#[test]
fn a_reset_forgets_the_level() {
    let input = sine(RATE, 1000.0, -6.0, 0.5);
    let mut rig = Rig::new(RATE, &[bell(3.0, DUCK)]);
    let fresh = rig.run(&input, &input);
    rig.engine.reset();
    assert_eq!(rig.first(), (LEVEL_FLOOR, 0.0));
    // The control step may fall elsewhere in the block, so nearly the same.
    let again = rig.run(&input, &input);
    for (a, b) in fresh.0.iter().zip(&again.0) {
        assert!((a - b).abs() < 1e-3);
    }
}

#[test]
fn a_broken_sample_does_not_stick() {
    let mut input = sine(RATE, 1000.0, -12.0, 1.0);
    let mut rig = Rig::new(RATE, &[bell(0.0, DUCK)]);
    input[1000] = f32::NAN;
    input[2000] = f32::INFINITY;
    rig.run(&input, &input);
    let input = sine(RATE, 1000.0, -12.0, 1.0);
    let (l, _) = rig.run(&input, &input);
    assert!(l.iter().all(|s| s.is_finite()));
    assert_near(rig.first().1, -16.0 / 3.0, 0.1, "change");
}

fn dynamic_processor(block: usize) -> TestProcessor<PluginProcessor> {
    TestProcessor::<PluginProcessor>::new()
        .sample_rate(RATE)
        .block_size(block)
        .channels(2)
        .parameter("band2Active", 1.0)
        .parameter("band2Gain", 3.0)
        .parameter("band2Q", 1.0)
        .parameter("band2Dynamic", 1.0)
        .parameter("band2Range", -8.0)
        .parameter("band2Threshold", -20.0)
        .parameter("band2Ratio", 3.0)
        .parameter("band2Attack", 10.0)
        .parameter("band2Release", 120.0)
        .build()
}

#[test]
fn the_parameters_reach_the_band_and_the_editor_sees_what_they_do() {
    let input = sine(RATE, 1000.0, -12.0, 1.5);
    let mut processor = dynamic_processor(256);
    let output = processor.process(&[&input, &input]);
    assert_near(gain(&input, &output[1]), 3.0 - 16.0 / 3.0, 0.1, "gain");
    assert_eq!(processor.stream_buffer::<f32>("dynamics"), None);

    processor.open_editor();
    processor.process(&[&input, &input]);
    let shown = processor.stream_buffer::<f32>("dynamics").unwrap();
    assert_eq!(shown.len(), 2 * BANDS);
    assert_near(f64::from(shown[1]), -12.0, 0.1, "level");
    assert_near(f64::from(shown[BANDS + 1]), -16.0 / 3.0, 0.1, "change");
    assert_eq!((shown[0], shown[BANDS]), (-60.0, 0.0));
    assert_eq!(processor.allocations(), 0);
}

#[test]
fn dynamics_do_not_depend_on_the_block_size() {
    let mut input = sine(RATE, 1000.0, -6.0, 0.1);
    input.extend(sine(RATE, 1000.0, -40.0, 0.1));
    let outputs =
        [1, 7, 64, 333, 4096].map(|block| dynamic_processor(block).process(&[&input, &input]));
    for output in &outputs[1..] {
        assert_eq!(output, &outputs[0]);
    }
}
