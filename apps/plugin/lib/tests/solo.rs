//! When a solo ends: with the editor, a preset or a restored project.

use prism::PluginController;
use soundor::RestoreReport;
use soundor::testing::{TestController, TestEditor};

fn soloed() -> (TestController<PluginController>, u64) {
    let controller = TestController::new();
    let editor = controller.open_editor(TestEditor::new(1200.0, 760.0));
    controller.task(|ctx| ctx.state.solo_band.set(3));
    assert_eq!(solo(&controller), 3);
    (controller, editor)
}

fn solo(controller: &TestController<PluginController>) -> u8 {
    controller.task(|ctx| ctx.state.solo_band.get())
}

#[test]
fn it_ends_as_the_editor_closes() {
    let (controller, editor) = soloed();
    controller.close_editor(editor);
    assert_eq!(solo(&controller), 0);
}

#[test]
fn it_ends_as_a_project_is_restored() {
    let (controller, _) = soloed();
    controller.restored(&RestoreReport::default());
    assert_eq!(solo(&controller), 0);
    // Hosts also restore with no editor open.
    let controller = TestController::<PluginController>::new();
    controller.restored(&RestoreReport::default());
    assert_eq!(solo(&controller), 0);
}
