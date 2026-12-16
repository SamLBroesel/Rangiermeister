// Basiswert in Prozent (Einstellungen): wie oft eine Eigenschaft bzw. ein Ereignis eintritt.
export function BaseChanceSlider({
  id,
  label,
  value,
  help,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  help: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="setup-range">
      <label className="setup-range__label" htmlFor={id}>
        {label}: <strong>{value} %</strong>
      </label>
      <input
        id={id}
        className="setup-range__input"
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        aria-valuetext={`${value} Prozent`}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="small muted">{help}</span>
    </div>
  );
}
