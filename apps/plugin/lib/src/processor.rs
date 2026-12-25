//! The audio side: the [`Engine`] run over each block the host sends, and
//! the output measured for the editor's meter and analyzer.

use soundor::StateSnapshot;
use soundor::prelude::*;

use crate::analyzer::{self, Analyzer, Measured, SPECTRUM_LENGTH};
use crate::engine::{Engine, Settings};
use crate::meter::Meter;
use crate::parameters::{BANDS, BandParameters, band_parameters};

fn settings<'a>(
    p: &Parameters,
    state: &StateSnapshot,
    bands: &'a [BandParameters; BANDS],
) -> Settings<'a> {
    Settings {
        bands,
        solo_band: state.solo_band,
        delta_listening: state.delta_listening,
        bypass: p.bypass,
        auto_gain: p.auto_gain,
        input_gain: f64::from(p.input_gain),
        output_gain: f64::from(p.output_gain),
    }
}

/// Prism's processor: the [`Engine`] over the main bus's first two channels,
/// or its only one, with the `Meter` after it and the [`Analyzer`] around
/// it.
#[derive(Default)]
pub struct PluginProcessor {
    engine: Option<Engine>,
    meter: Option<Meter>,
    analyzer: Option<Analyzer>,
}

impl Processor for PluginProcessor {
    fn prepare(&mut self, ctx: &PrepareContext) {
        let bands = band_parameters(ctx.params);
        self.engine = Some(Engine::new(
            ctx.sample_rate,
            ctx.layout.main_output_channels() == 1,
            &settings(ctx.params, ctx.state, &bands),
        ));
        self.meter = Some(Meter::new(ctx.sample_rate));
        self.analyzer = Some(Analyzer::new(ctx.sample_rate));
    }

    fn process(&mut self, ctx: &mut ProcessContext) {
        let (Some(engine), Some(meter), Some(analyzer)) =
            (&mut self.engine, &mut self.meter, &mut self.analyzer)
        else {
            return;
        };
        let bands = band_parameters(ctx.params);
        let settings = settings(ctx.params, ctx.state, &bands);
        analyzer.configure(if ctx.editors.open() {
            analyzer::Settings::from_state(ctx.state)
        } else {
            None
        });
        // What the EQ hears: the input after its gain, or as it is when bypassed.
        let pre_gain = if settings.bypass {
            1.0
        } else {
            10f32.powf(ctx.params.input_gain / 20.0)
        };
        let mut measured = Measured::default();
        let mut channels = ctx.audio.channels();
        if let Some(left) = channels.next() {
            let mut right = channels.next();
            analyzer.capture_pre(left, right.as_deref(), pre_gain);
            engine.process(&settings, left, right.as_deref_mut());
            meter.process(left, right.as_deref());
            measured = analyzer.capture_post(left, right.as_deref(), ctx.transport.playing);
        }
        ctx.streams.output_levels.publish(&meter.levels());
        if ctx.editors.open() {
            let mut published = [0.0f32; 2 * BANDS];
            let (levels, changes) = published.split_at_mut(BANDS);
            for (slot, (level, change)) in engine.dynamics().into_iter().enumerate() {
                levels[slot] = level as f32;
                changes[slot] = change as f32;
            }
            ctx.streams.dynamics.publish(&published);
        }
        ctx.streams
            .compensation
            .publish(engine.compensation() as f32);
        if measured.spectrum {
            let spectrum = ctx.streams.spectrum.buffer_mut();
            if spectrum.len() >= SPECTRUM_LENGTH {
                analyzer.spectrum(&mut spectrum[..SPECTRUM_LENGTH]);
                ctx.streams.spectrum.commit(SPECTRUM_LENGTH);
            }
        }
        if measured.spectrogram {
            ctx.streams.spectrogram.publish(analyzer.spectrogram());
        }
    }

    fn reset(&mut self) {
        if let Some(engine) = &mut self.engine {
            engine.reset();
        }
        if let Some(meter) = &mut self.meter {
            meter.reset();
        }
        if let Some(analyzer) = &mut self.analyzer {
            analyzer.reset();
        }
    }
}
