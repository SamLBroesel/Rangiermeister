// Wiederverwendbare Grundbausteine. Farben ausschließlich über CSS-Klassen und Tokens.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { assetUrl, iconUrl, imageIssues, type IconName } from '../assets';
import type { Difficulty, TraitType } from '../model/types';

export function Icon({
  name,
  size = 20,
  label,
}: {
  name: IconName;
  size?: number;
  label?: string;
}) {
  return (
    <span
      className="icon"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        width: size,
        height: size,
        maskImage: `url("${iconUrl(name)}")`,
        WebkitMaskImage: `url("${iconUrl(name)}")`,
      }}
    />
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  children?: ReactNode | undefined;
  variant?: ButtonVariant | undefined;
  icon?: IconName | undefined;
  onClick?: (() => void) | undefined;
  disabled?: boolean | undefined;
  type?: 'button' | 'submit' | undefined;
  size?: 'normal' | 'large' | 'small' | undefined;
  block?: boolean | undefined;
  ariaLabel?: string | undefined;
  ariaPressed?: boolean | undefined;
  title?: string | undefined;
}

export function Button({
  children,
  variant = 'secondary',
  icon,
  onClick,
  disabled,
  type = 'button',
  size = 'normal',
  block,
  ariaLabel,
  ariaPressed,
  title,
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn--${variant} btn--${size}${block ? ' btn--block' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      title={title}
    >
      {icon && <Icon name={icon} size={size === 'large' ? 22 : 18} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Panel({
  title,
  actions,
  children,
  framed,
  className = '',
  headingLevel = 2,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  framed?: boolean;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={`panel${framed ? ' panel--framed' : ''} ${className}`}>
      {(title || actions) && (
        <header className="panel__header">
          {title && <Heading className="panel__title">{title}</Heading>}
          {actions && <div className="panel__actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export type BadgeKind =
  'locomotive' | 'wagon' | 'location' | 'order' | 'position' | 'positive' | 'negative' | 'neutral';

export function Badge({
  kind,
  children,
  icon,
}: {
  kind: BadgeKind;
  children: ReactNode;
  icon?: IconName;
}) {
  return (
    <span className={`badge badge--${kind}`}>
      {icon ? <Icon name={icon} size={14} /> : <span className="badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function TraitBadge({ type, name }: { type: TraitType; name: string }) {
  return (
    <Badge
      kind={type === 'Positiv' ? 'positive' : 'negative'}
      icon={type === 'Positiv' ? 'positive' : 'negative'}
    >
      {name} <span className="visually-hidden">({type})</span>
    </Badge>
  );
}

/** Kennzeichnung simulierter oder vorläufiger Inhalte. */
export function DemoTag({ children = 'Demo' }: { children?: ReactNode }) {
  return <span className="demo-tag">{children}</span>;
}

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning' | 'success';
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'warning' ? 'note' : undefined}>
      <Icon
        name={tone === 'success' ? 'check' : tone === 'warning' ? 'negative' : 'help'}
        size={20}
      />
      <div>
        {title && <strong className="notice__title">{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  description,
  disabled,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={`toggle${disabled ? ' toggle--disabled' : ''}`}>
      <div className="toggle__text">
        <label htmlFor={id} className="toggle__label">
          {label}
        </label>
        {description && <span className="toggle__description">{description}</span>}
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="toggle__input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={`segmented__option${option.value === value ? ' is-active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {hint && <span className="field__hint">{hint}</span>}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="stepper__btn"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`${label} verringern`}
      >
        −
      </button>
      <output className="stepper__value" aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className="stepper__btn"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`${label} erhöhen`}
      >
        +
      </button>
    </div>
  );
}

const difficultyImage: Record<Difficulty, string> = {
  Leicht: 'icons/leicht.webp',
  Mittel: 'icons/mittel.webp',
  Schwer: 'icons/schwer.webp',
};

/** Messingplakette für die Schwierigkeit – Einstufung, keine Punktwertung. */
export function DifficultyPlate({
  difficulty,
  size = 'normal',
}: {
  difficulty: Difficulty;
  size?: 'small' | 'normal';
}) {
  return (
    <span className={`difficulty difficulty--${size}`}>
      <img src={assetUrl(difficultyImage[difficulty])} alt="" loading="lazy" />
      <span className="difficulty__label">{difficulty}</span>
    </span>
  );
}

export function AssetImage({
  path,
  alt,
  className = '',
  showIssue = true,
}: {
  path: string;
  alt: string;
  className?: string;
  showIssue?: boolean;
}) {
  const issue = imageIssues[path];
  return (
    <span className={`asset-image ${className}${issue ? ' asset-image--issue' : ''}`}>
      <img src={assetUrl(path)} alt={alt} loading="lazy" decoding="async" />
      {issue && showIssue && (
        <span className="asset-image__issue" title={issue}>
          Grafik prüfen
        </span>
      )}
    </span>
  );
}

export function Dialog({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby={`${title}-title`}>
      <header className="dialog__header">
        <h2 id={`${title}-title`}>{title}</h2>
        <Button variant="ghost" icon="close" ariaLabel="Schließen" onClick={onClose} />
      </header>
      <div className="dialog__body">{children}</div>
      {footer && <footer className="dialog__footer">{footer}</footer>}
    </dialog>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="stat">
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
      {hint && <span className="stat__hint">{hint}</span>}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <img src={assetUrl('backgrounds/kartenrueckseite.webp')} alt="" className="empty__card" />
      <div>
        <h3>{title}</h3>
        {children}
        {action && <div className="empty__action">{action}</div>}
      </div>
    </div>
  );
}
