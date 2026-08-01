import type { SDKModel } from "../types";

interface ModelSelectorProps {
  models: SDKModel[];
  value: string;
  onChange: (modelId: string) => void;
  disabled?: boolean;
}

export function ModelSelector({ models, value, onChange, disabled }: ModelSelectorProps) {
  return (
    <select
      className="model-selector"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {models.length === 0 && <option value={value}>{value}</option>}
      {models.map((model) => (
        <option key={model.id} value={model.id}>
          {model.displayName}
        </option>
      ))}
    </select>
  );
}
