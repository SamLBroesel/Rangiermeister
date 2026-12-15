// Auf Standorten nur für Loks („Wagen erlaubt“ aus) dürfen keine Wagen abgestellt werden:
// weder als Auftragsziel noch zwischendurch in einer Musterlösung. Mit Wagen hineinfahren, um zu
// wenden, ist erlaubt (Regel vom 15.12.2026), wenn das Gleis leer ist und danach alles weiterfährt.
import { describe, expect, it } from 'vitest';
import type { Placement, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, possibleMoves, turnSegment } from '../src/domain/shunting/state';
import { updateLocation } from '../src/domain/track/locations';
import { generateOrders } from '../src/generator/orders';
import { replay } from '../src/solver/replay';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

const vehicles: SessionVehicle[] = [
  vehicle('L', 'locomotive', 110),
  vehicle('W1', 'wagon', 100),
  vehicle('W2', 'wagon', 100),
];
const placements: Placement[] = [
  { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 0 },
  { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G1', slotId: '', offsetMm: 220 },
];

describe('Gleise nur für Loks', () => {
  const { content: base } = shuntingLayout();
  const content = updateLocation(base, 'G2', { allowWagons: false, allowLocomotives: true });
  const network = buildNetwork(content, system);
  const model = createModel(network, vehicles);
  const g2 = network.locations.get('G2')!.segmentId;

  // Lok und Wagen im Ausziehgleis (von dort führen Fahrwege in beide Gleise).
  const headIndex = network.segments.findIndex((segment) => segment.locationId === null);
  const inHeadshunt = (list: string[]) => ({
    segments: network.segments.map((_, index) => (index === headIndex ? list : [])),
  });

  it('die Lok darf allein hinein, mit Wagen nur zum Wenden', () => {
    expect(network.segments.find((s) => s.id === g2)?.wagonsAllowed).toBe(false);
    const g2Index = network.segments.findIndex((s) => s.id === g2);
    for (const list of [['W1', 'L'], ['L', 'W1'], ['L']]) {
      const intoG2 = possibleMoves(model, inHeadshunt(list), ['L']).filter(
        (m) => m.move.toSegment === g2,
      );
      expect(intoG2.length).toBeGreaterThan(0);
      for (const option of intoG2) {
        // Vom Wendehalt im Ausziehgleis fährt der ganze Verband weiter.
        expect(option.wagons.length).toBe(list.length - 1);
        expect(turnSegment(model, option.next)).toBe(list.length > 1 ? g2Index : -1);
      }
    }
    // Vom Wendehalt in Gleis 2 geht es nur vollständig weiter (nichts bleibt dort stehen).
    const halted = {
      segments: network.segments.map((_, index) => (index === g2Index ? ['W1', 'L'] : [])),
    };
    const onward = possibleMoves(model, halted, ['L']);
    expect(onward.length).toBeGreaterThan(0);
    for (const option of onward) expect(option.next.segments[g2Index]).toEqual([]);
  });

  it('Wendehalt mit Wagen nur auf leerem Gleis (dort parkt schon eine Lok: nicht)', () => {
    const withL2 = createModel(network, [...vehicles, vehicle('L2', 'locomotive', 110)]);
    const g2Index = network.segments.findIndex((s) => s.id === g2);
    const state = {
      segments: network.segments.map((_, index) =>
        index === headIndex ? ['W1', 'L'] : index === g2Index ? ['L2'] : [],
      ),
    };
    const intoG2 = possibleMoves(withL2, state, ['L']).filter((m) => m.move.toSegment === g2);
    expect(intoG2).toEqual([]);
  });

  it('Aufträge stellen dort nie Wagen ab, auch nicht zwischendurch', () => {
    const result = generateOrders({
      content,
      system,
      vehicles,
      locomotives: [{ vehicleId: 'L', traitId: '' }],
      placements,
      stateRevision: 1,
      seed: 5,
      count: 6,
      difficulties: [],
      budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
      totalTimeMs: 120_000,
    });
    if (result.status !== 'ok') throw new Error('Generator');
    for (const offer of result.offers) {
      for (const condition of offer.goal.conditions) {
        if (condition.kind !== 'vehicleIn' && condition.locationId === 'G2') {
          expect(condition.wagonIds).toEqual([]);
        }
      }
      for (const move of offer.solution.moves) {
        if (move.toSegment === g2) expect(move.pulled).toBe(0);
      }
    }
  });

  it('Replay lehnt das Abstellen von Wagen dort ab', () => {
    // Lok schiebt W1 nach Gleis 2 und endet dort: nur ein Wendehalt, kein Abstellen.
    const state = inHeadshunt(['W1', 'L', 'W2']);
    const into = possibleMoves(model, state, ['L']).find(
      (m) => m.move.toSegment === g2 && m.wagons.length > 0,
    );
    expect(into).toBeDefined();
    const checked = replay(content, system, model, state, [into!.move], { conditions: [] });
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.reason).toMatch(/Wendehalt/);
  });
});
