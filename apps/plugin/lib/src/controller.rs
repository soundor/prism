//! The controller side: hands the processor the analyzer's settings.

use soundor::prelude::*;
use soundor::types::AnalyzerMode;

use crate::analyzer;

/// Prism's controller. The editor binds to the parameters and state
/// soundor.config declares; the controller only passes the analyzer's
/// settings on, as the processor cannot read enum state itself.
pub struct PluginController;

impl Controller for PluginController {
    type Local = ();
    type Shared = ();

    /// Ends a solo as a project is restored under an open editor, which
    /// keeps editor state as it is: it was for the bands from before.
    fn restored(ctx: &mut TaskContext<'_, Self>, _report: &RestoreReport) {
        ctx.state.solo_band.set(0);
    }

    /// Stops the analyzer with the last editor. The editor cannot do it
    /// itself: a DAW closes it without running its cleanup.
    fn editor_closed(ctx: &mut TaskContext<'_, Self>, _editor: &Editor) {
        if ctx.editor_count() == 0 {
            ctx.processor.resources().analyzer.publish(Vec::new());
        }
    }
}

impl NativeMethods for PluginController {
    /// Publishes the analyzer's settings from state to the processor, which
    /// analyzes while the editor shows the analyzer or the spectrogram (see
    /// `analyzer::Settings::decode` for the layout). The editor calls it when
    /// it opens and when a setting changes.
    fn analyze(ctx: &mut TaskContext<'_, Self>) {
        let state = &ctx.state;
        let mut shown = 0;
        if state.analyzer_mode.get() != AnalyzerMode::Off {
            shown |= analyzer::SPECTRUM;
        }
        if state.show_spectrogram.get() {
            shown |= analyzer::SPECTROGRAM;
        }
        if shown != 0 && state.analyzer_peak_hold.get() {
            shown |= analyzer::PEAK_HOLD;
        }
        let settings = [
            state.analyzer_fft_size.get() as u32,
            state.analyzer_window.get() as u32,
            state.analyzer_speed.get() as u32,
            state.analyzer_smoothing.get() as u32,
            state.analyzer_tilt.get().to_bits(),
            shown,
        ];
        ctx.processor
            .resources()
            .analyzer
            .publish(settings.to_vec());
    }
}
