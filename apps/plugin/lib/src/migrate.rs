use soundor::Document;
use soundor::json::{Json, StateValue};

pub fn migrate(from: u32, doc: &mut Document) {
    if from >= 2 {
        return;
    }

    if let Some(other) = doc.state("compareOther")
        && !matches!(member(other, "kind"), Some(Json::String(kind)) if kind == "preset")
        && !matches!(other, Json::Null)
    {
        if let Some(settings) = legacy_parameters(other, false) {
            let mut preset = Document::preset(2);
            for (id, value) in settings {
                preset.set_parameter(&id, value);
            }
            doc.set_state("compareOther", preset);
        } else {
            doc.remove_state("compareOther");
        }
    }

    // Only write project parameters once the entire original sound is readable.
    if doc.state("audition").is_some()
        && let Some(audition) = doc.remove_state("audition")
        && let Some(setup) = member(&audition, "setup")
        && let Some(settings) = legacy_parameters(setup, true)
    {
        for (id, value) in settings {
            doc.set_parameter(&id, value);
        }
    }
}

fn member<'a>(object: &'a Json, field: &str) -> Option<&'a Json> {
    let Json::Object(fields) = object else {
        return None;
    };
    fields
        .iter()
        .find(|(key, _)| key == field)
        .map(|(_, value)| value)
}

// Version 1 slot IDs and defaults, including those used for omitted slots.
const LEGACY_SLOTS: usize = 24;
const FILTERS: &[&str] = &[
    "bell",
    "lowShelf",
    "highShelf",
    "lowCut",
    "highCut",
    "notch",
    "bandPass",
];
const SLOPES: &[&str] = &["db6", "db12", "db24", "db36", "db48"];
const CHANNELS: &[&str] = &["stereo", "left", "right", "mid", "side"];

fn valid(value: &Json, default: &Json, choices: &[&str]) -> bool {
    match (value, default) {
        (Json::Bool(_), Json::Bool(_)) => true,
        (Json::Number(_), Json::Number(_)) => f32::read_json(value).is_ok_and(f32::is_finite),
        (Json::String(value), Json::String(_)) => choices.contains(&value.as_str()),
        _ => false,
    }
}

fn legacy_parameters(setup: &Json, recovering_audition: bool) -> Option<Vec<(String, Json)>> {
    let Some(Json::Array(bands)) = member(setup, "bands") else {
        return None;
    };
    let mut parameters = Vec::new();
    for (field, default) in [
        ("inputGain", 0.0.into()),
        ("outputGain", 0.0.into()),
        ("autoGain", false.into()),
    ] {
        let saved = member(setup, field);
        let value = match saved {
            Some(value) if valid(value, &default, &[]) => value.clone(),
            None if field == "autoGain" => default,
            _ => return None,
        };
        parameters.push((field.to_owned(), value));
    }

    let fields = [
        ("active", "Active", false.into(), &[][..]),
        ("enabled", "Enabled", true.into(), &[][..]),
        ("type", "Type", "bell".into(), FILTERS),
        ("frequency", "Frequency", 1000.0.into(), &[][..]),
        ("gain", "Gain", 0.0.into(), &[][..]),
        ("q", "Q", 0.707_f32.into(), &[][..]),
        ("slope", "Slope", "db24".into(), SLOPES),
        ("channel", "Channel", "stereo".into(), CHANNELS),
    ];
    for slot in 1..=LEGACY_SLOTS {
        let band = bands
            .get(slot - 1)
            .filter(|band| !matches!(band, Json::Null));
        if band.is_some_and(|band| !matches!(band, Json::Object(_))) {
            return None;
        }
        for (field, suffix, default, choices) in &fields {
            let value = match band.and_then(|band| member(band, field)) {
                Some(value) if valid(value, default, choices) => value,
                _ if recovering_audition && band.is_some() => return None,
                _ => default,
            };
            parameters.push((format!("band{slot}{suffix}"), value.clone()));
        }
    }
    Some(parameters)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn other(doc: &Document) -> Document {
        doc.state_value("compareOther").unwrap()
    }

    #[test]
    fn null_and_absent_other_side_are_preserved() {
        let init = include_str!("../tests/fixtures/v1-init.json");
        let mut doc = Document::from_json(init).unwrap();
        let mut expected = doc.clone();
        expected.remove_state("audition");
        migrate(1, &mut doc);
        assert_eq!(doc, expected);

        let mut doc = Document::from_json(r#"{"version":1,"parameters":{"inputGain":4}}"#).unwrap();
        let expected = doc.clone();
        migrate(1, &mut doc);
        assert_eq!(doc, expected);
    }

    #[test]
    fn short_snapshot_preserves_options_and_defaults_missing_slots_and_auto_gain() {
        let mut doc = Document::from_json(include_str!("../tests/fixtures/v1-short.json")).unwrap();
        migrate(1, &mut doc);
        let preset = other(&doc);
        assert_eq!(preset.parameter_bool("band1Active"), Some(true));
        assert_eq!(preset.parameter_bool("band1Enabled"), Some(false));
        assert_eq!(preset.parameter_str("band1Type"), Some("lowCut"));
        assert_eq!(preset.parameter_f64("band1Frequency"), Some(120.0));
        assert_eq!(preset.parameter_f64("band1Gain"), Some(4.0));
        assert_eq!(preset.parameter_f64("band1Q"), Some(1.25));
        assert_eq!(preset.parameter_str("band1Slope"), Some("db12"));
        assert_eq!(preset.parameter_str("band1Channel"), Some("mid"));
        assert_eq!(preset.parameter_bool("band24Active"), Some(false));
        assert_eq!(preset.parameter_f64("band24Frequency"), Some(1000.0));
        assert_eq!(preset.parameter_str("band24Slope"), Some("db24"));
        assert_eq!(preset.parameter_f64("inputGain"), Some(-3.0));
        assert_eq!(preset.parameter_f64("outputGain"), Some(2.0));
        assert_eq!(preset.parameter_bool("autoGain"), Some(false));
        assert_eq!(preset.parameter("band1Solo"), None);
        assert_eq!(preset.parameter("bypass"), None);
        assert_eq!(preset.state("soloBand"), None);
        assert!(preset.to_json().contains(r#""kind":"preset","schema":2"#));
        assert!(!preset.to_json().contains(r#""preset":{"source""#));
        assert_eq!(doc.parameter_bool("bypass"), Some(true));
        assert_eq!(doc.parameter_f64("band1Gain"), Some(-6.0));
        assert_eq!(
            doc.state_value::<String>("compareSide").as_deref(),
            Some("b")
        );
        assert_eq!(doc.state_value::<bool>("showKeyboard"), Some(true));
    }

    #[test]
    fn interrupted_vst3_audition_restores_the_original_sound_and_inactive_side() {
        let mut doc =
            Document::from_json(include_str!("../tests/fixtures/v1-audition.json")).unwrap();
        assert_eq!(doc.parameter_str("band1Type"), Some("lowCut"));
        migrate(1, &mut doc);
        assert_eq!(doc.parameter_str("band1Type"), Some("bell"));
        assert_eq!(doc.parameter_f64("band1Gain"), Some(6.0));
        assert_eq!(doc.parameter_bool("band2Active"), Some(false));
        assert_eq!(doc.parameter_f64("outputGain"), Some(-2.0));
        assert_eq!(doc.state("audition"), None);
        assert_eq!(
            doc.state_value::<String>("compareSide").as_deref(),
            Some("b")
        );
        let preset = other(&doc);
        assert_eq!(preset.parameter_f64("inputGain"), Some(3.0));
        assert_eq!(preset.parameter_bool("autoGain"), Some(true));
        assert_eq!(preset.parameter_bool("band12Active"), Some(false));
        assert_eq!(preset.parameter_f64("band12Frequency"), Some(4321.0));
        assert_eq!(preset.parameter_f64("band12Gain"), Some(-7.0));
        assert_eq!(preset.parameter_f64("band11Frequency"), Some(1000.0));
    }

    #[test]
    fn historical_empty_audition_setup_restores_defaults_and_keeps_project_metadata() {
        let mut doc = Document::from_json(
            r#"{"version":1,"preset":{"source":"factory","id":"init","name":"Init"},"parameters":{"band24Active":true,"autoGain":true,"bypass":true},"state":{"audition":{"setup":{"bands":[],"inputGain":2,"outputGain":-3}}}}"#,
        ).unwrap();
        migrate(1, &mut doc);
        assert_eq!(doc.parameter_bool("bypass"), Some(true));
        assert_eq!(doc.parameter_bool("band24Active"), Some(false));
        assert_eq!(doc.parameter_bool("autoGain"), Some(false));
        assert_eq!(doc.parameter_f64("inputGain"), Some(2.0));
        assert_eq!(doc.parameter_f64("outputGain"), Some(-3.0));
        assert_eq!(doc.state("audition"), None);
        assert!(
            doc.to_json()
                .contains(r#""preset":{"source":"factory","id":"init","name":"Init"}"#)
        );
    }

    #[test]
    fn malformed_snapshots_leave_current_sound_intact() {
        let mut doc =
            Document::from_json(include_str!("../tests/fixtures/v1-malformed.json")).unwrap();
        let mut expected = doc.clone();
        expected.remove_state("audition");
        expected.remove_state("compareOther");
        migrate(1, &mut doc);
        assert_eq!(doc, expected);
    }

    #[test]
    fn native_preset_values_are_left_for_the_runtime_to_migrate() {
        let fixture = include_str!("../tests/fixtures/v2-native.json");
        let expected = Document::from_json(fixture).unwrap();
        for from in [1, 2, 3] {
            let mut doc = expected.clone();
            migrate(from, &mut doc);
            assert_eq!(doc, expected);
        }
    }
}
