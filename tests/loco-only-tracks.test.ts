// Auf Standorten nur für Loks („Wagen erlaubt“ aus) dürfen keine Wagen abgestellt werden:
// weder als Auftragsziel noch zwischendurch in einer Musterlösung.
import { describe, expect, it } from 'vitest';
import type { Placement, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, possibleMoves } from '../src/domain/shunting/state';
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

  it('die Lok darf allein hinein, mit Wagen nicht', () => {
    expect(network.segments.find((s) => s.id === g2)?.wagonsAllowed).toBe(false);
    for (const list of [['W1', 'L'], ['L', 'W1'], ['L']]) {
      const intoG2 = possibleMoves(model, inHeadshunt(list), ['L']).filter(
        (m) => m.move.toSegment === g2,
      );
      for (const option of intoG2) expect(option.wagons).toEqual([]);
      if (list.length === 1) expect(intoG2.length).toBeGreaterThan(0);
    }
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
    // Dieselbe Fahrt ist auf der Anlage ohne Einschränkung möglich (Lok schiebt W1 nach Gleis 2).
    const free = createModel(buildNetwork(base, system), vehicles);
    const state = inHeadshunt(['W1', 'L', 'W2']);
    const forged = possibleMoves(free, state, ['L']).find(
      (m) => m.move.toSegment === g2 && m.wagons.length > 0,
    );
    expect(forged).toBeDefined();
    const checked = replay(content, system, model, state, [forged!.move], { conditions: [] });
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.reason).toMatch(/nur für Loks/);
  });
});
