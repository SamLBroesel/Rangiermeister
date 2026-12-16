// Einstellungen: Lokeigenschaften einzeln ein- und ausschalten und gewichten (aus, selten,
// normal, häufig) für alle Betriebstage. Die Schalter Bonus/Malus der Aufstellung gelten weiter.
import { useBaseChances, useTraitFrequencies } from '../../app/eventFrequencies';
import { frequencyWeights } from '../../domain/frequency';
import { traitLibrary } from '../../library/traits';
import { Button, Panel } from '../../ui/components';
import { BaseChanceSlider } from './BaseChanceSlider';
import { FrequencyRow } from './FrequencyRow';

const groups = [
  { title: 'Bonus-Eigenschaften (positiv)', type: 'Positiv' },
  { title: 'Malus-Eigenschaften (negativ)', type: 'Negativ' },
] as const;

export function TraitFrequencyPanel() {
  const [values, setValues] = useTraitFrequencies();
  const [chances, setChances] = useBaseChances();
  const known = new Set<string>(groups.map((group) => group.type));
  const sections = [
    ...groups,
    ...(traitLibrary.some((trait) => !known.has(trait.type))
      ? [{ title: 'Weitere Eigenschaften', type: null }]
      : []),
  ];
  return (
    <Panel title="Lokeigenschaften">
      <p className="small muted">
        Ob eine Lok eine Eigenschaft erhält, bestimmt der Basiswert. Welche sie erhält, bestimmen
        diese Häufigkeiten (selten 1, normal 2, häufig 4 Anteile, je Gruppe). Ausgeschaltete
        Eigenschaften werden nie gezogen, auch nicht beim Lokwechsel.
      </p>
      <BaseChanceSlider
        id="base-trait-chance"
        label="Loks mit Eigenschaft"
        value={chances.trait}
        onChange={(trait) => setChances({ ...chances, trait })}
        help="Basiswert: Beim Start erhält jede aufgestellte Lok mit dieser Wahrscheinlichkeit eine Eigenschaft."
      />
      {sections.map((section) => {
        const traits = traitLibrary.filter((trait) =>
          section.type === null ? !known.has(trait.type) : trait.type === section.type,
        );
        const total = traits.reduce(
          (sum, trait) => sum + frequencyWeights[values[trait.id] ?? 'normal'],
          0,
        );
        return (
          <div key={section.title} className="setup-options__group">
            <h3 className="section-title">{section.title}</h3>
            <div className="event-frequencies">
              {traits.map((trait) => (
                <FrequencyRow
                  key={trait.id}
                  label={trait.name}
                  value={values[trait.id] ?? 'normal'}
                  total={total}
                  description={trait.text}
                  onChange={(value) => setValues({ ...values, [trait.id]: value })}
                />
              ))}
            </div>
          </div>
        );
      })}
      <Button
        size="small"
        variant="ghost"
        onClick={() =>
          setValues(Object.fromEntries(traitLibrary.map((trait) => [trait.id, 'normal'])))
        }
      >
        Alle auf normal
      </Button>
    </Panel>
  );
}
