import { SegmentedToggle, type SegmentedOption } from "./SegmentedToggle";

import type { ClassificationMethod } from "../../lib/classify";

export const CLASSIFICATION_LABELS: Record<ClassificationMethod, string> = {
  quantile: "Kuantil",
  jenks: "Jenks"
};

const OPTIONS: readonly SegmentedOption<ClassificationMethod>[] = [
  { value: "quantile", label: CLASSIFICATION_LABELS.quantile },
  { value: "jenks", label: CLASSIFICATION_LABELS.jenks }
];

interface ClassificationToggleProps {
  value: ClassificationMethod;
  onChange: (method: ClassificationMethod) => void;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}

/** Kuantil | Jenks switch for the map legend. */
export function ClassificationToggle({ value, onChange, disabled, disabledReason, className }: ClassificationToggleProps) {
  return (
    <SegmentedToggle
      label="Metode klasifikasi"
      options={OPTIONS}
      value={value}
      onChange={onChange}
      disabled={disabled}
      disabledReason={disabledReason}
      size="sm"
      className={className}
    />
  );
}
