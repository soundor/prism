import {
  Knob,
  ValueField,
  type MixedRangeProps,
  type RangeParameter,
  type ValueFieldProps,
} from '@soundor/components';
import { useCallback, useRef, useState } from 'react';
import { parameters } from 'soundor:parameters';

import { bandParameterId, type Band } from '../bands/catalog';
import { beginBandsEdit, type BandsEdit, type ContinuousField } from '../bands/edit';
import { getSelection, selectionSource } from '../bands/selection';
import { sameItems, useSelector } from '../utils/store';

// The controls of a band's continuous settings: a knob and a value field, or
// the field alone. One band binds them to its parameters. Several bands with one value edit them all to the same
// value; several with different values edit each by the same offset (octaves
// for frequency, dB for levels, a ratio for the others), which the field shows while it
// lasts and "Mixed" otherwise.

export interface RangeSpec {
  field: ContinuousField;
  /** What assistive technology calls the field. */
  label: string;
  fieldWidth: number;
  min: number;
  max: number;
  scale: 'log' | 'linear';
  format: (value: number) => string;
  parse: (text: string) => number | null;
  /** Edits of several bands that differ. */
  offset: {
    min: number;
    max: number;
    step: number;
    format: (offset: number) => string;
    parse: (text: string) => number | null;
    /** A band's value moved by `offset` from where it started. */
    apply: (start: number, offset: number) => number;
  };
}

const rangeParameter = (slot: number, field: ContinuousField) =>
  (parameters as unknown as Record<string, RangeParameter>)[bandParameterId(slot, field)]!;

/** The controls for one band, `slot`, or for the selected bands when it is null. */
export function RangeControls({ spec, slot }: { spec: RangeSpec; slot: number | null }) {
  const range = useRange(spec, slot);
  return (
    <>
      <RangeKnob spec={spec} range={range} />
      <RangeField spec={spec} range={range} />
    </>
  );
}

/**
 * What the controls of one setting are bound to: a band's parameter, a value
 * the selected bands share, or an offset for those that differ.
 */
export type Range =
  | { kind: 'parameter'; props: { parameter: RangeParameter } }
  | { kind: 'shared' | 'mixed'; props: MixedRangeProps };

const every = () => true;

/**
 * One band's setting, by `slot`, or for null that of the selected bands, or
 * of those of them that `among` picks: give it a stable function. It follows
 * several bands' values itself, as the rest of the inspector does not.
 */
export function useRange(
  spec: RangeSpec,
  slot: number | null,
  among: (band: Band) => boolean = every,
): Range {
  const values = useSelector(
    selectionSource,
    useCallback(
      (selected: readonly Band[]) =>
        slot === null ? selected.filter(among).map((band) => band[spec.field]) : NO_VALUES,
      [slot, among, spec],
    ),
    sameItems,
  );
  const edit = useRef<BandsEdit | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  if (slot !== null)
    return { kind: 'parameter', props: { parameter: rangeParameter(slot, spec.field) } };

  const gesture = {
    onChangeStart: () => {
      edit.current = beginBandsEdit(
        getSelection().filter(among),
        spec.field,
        `Change ${spec.label.toLowerCase()}`,
      );
    },
    onChangeEnd: () => {
      edit.current?.end();
      edit.current = null;
      setOffset(null);
    },
  };
  const first = values[0] ?? spec.min;
  // An offset that has just made them alike is still an offset until it ends.
  if (offset === null && values.every((value) => value === first))
    return {
      kind: 'shared',
      props: {
        ...gesture,
        value: first,
        min: spec.min,
        max: spec.max,
        scale: spec.scale,
        onChange: (value: number) => edit.current?.update(() => value),
      },
    };
  return {
    kind: 'mixed',
    props: {
      ...gesture,
      mixed: true,
      mixedStart: 0,
      mixedLabel: offset === null ? 'Mixed' : spec.offset.format(offset),
      value: 0,
      min: spec.offset.min,
      max: spec.offset.max,
      step: spec.offset.step,
      onChange: (value: number) => {
        setOffset(value);
        edit.current?.update((start) => spec.offset.apply(start, value));
      },
    },
  };
}

const NO_VALUES: readonly number[] = [];

/** A control bound to a parameter does not carry on as one of several bands. */
const keyOf = (range: Range) => (range.kind === 'parameter' ? 'one' : 'several');

/** What assistive technology calls the setting: an offset while the bands differ. */
const nameOf = (spec: RangeSpec, range: Range) =>
  range.kind === 'mixed' ? `${spec.label} offset` : spec.label;

function RangeKnob({ spec, range }: { spec: RangeSpec; range: Range }) {
  return (
    <Knob
      key={keyOf(range)}
      {...range.props}
      size="sm"
      showLabel={false}
      showValue={false}
      accessibilityLabel={`${nameOf(spec, range)} knob`}
    />
  );
}

export function RangeField({
  spec,
  range,
  name = nameOf(spec, range),
  disabled = false,
  styles,
}: {
  spec: RangeSpec;
  range: Range;
  /** For assistive technology, where the setting's own name is not enough. */
  name?: string;
  disabled?: boolean;
  styles?: ValueFieldProps['styles'];
}) {
  const { format, parse } = range.kind === 'mixed' ? spec.offset : spec;
  return (
    <ValueField
      key={keyOf(range)}
      {...range.props}
      label=""
      width={spec.fieldWidth}
      format={format}
      parse={parse}
      disabled={disabled}
      styles={styles}
      accessibilityLabel={name}
    />
  );
}
