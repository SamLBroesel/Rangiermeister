import type { ValidationIssue, ValidationResult } from '../../domain/track/validation';
import { Badge } from '../../ui/components';

/** Fehler und Hinweise der Anlagenprüfung; ein Eintrag hebt die betroffenen Stellen hervor. */
export function ValidationPanel({
  validation,
  active,
  onPick,
}: {
  validation: ValidationResult;
  active: ValidationIssue | null;
  onPick: (issue: ValidationIssue | null) => void;
}) {
  const errors = validation.issues.filter((issue) => issue.severity === 'error');
  const warnings = validation.issues.filter((issue) => issue.severity === 'warning');
  return (
    <section className="validation-panel" aria-label="Prüfung">
      <p className="validation-panel__summary">
        {errors.length === 0 ? (
          <Badge kind="positive" icon="check">
            Keine Fehler
          </Badge>
        ) : (
          <Badge kind="negative" icon="negative">
            {errors.length} {errors.length === 1 ? 'Fehler' : 'Fehler'}
          </Badge>
        )}{' '}
        {warnings.length > 0 && (
          <Badge kind="order" icon="help">
            {warnings.length} {warnings.length === 1 ? 'Hinweis' : 'Hinweise'}
          </Badge>
        )}
      </p>
      {validation.issues.length > 0 && (
        <ul className="issue-list">
          {validation.issues.map((issue, index) => {
            const isActive = active === issue;
            return (
              <li key={`${issue.code}-${index}`}>
                <button
                  type="button"
                  className={`issue issue--${issue.severity}${isActive ? ' is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => onPick(isActive ? null : issue)}
                >
                  <span className="issue__severity">
                    {issue.severity === 'error' ? 'Fehler' : 'Hinweis'}
                  </span>
                  <span>{issue.message}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
