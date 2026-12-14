// In der Aufstellung abgewählte Standorte sind im Betriebstag (und in daraus gespeicherten
// Szenarien) quasi nicht vorhanden: kein Ziel, nicht befahrbar, keine Fahrzeuge.
import { describe, expect, it } from 'vitest';
import type { Placement, SessionVehicle } from '../src/domain/session/session';
import { checkCapturedState } from '../src/domain/session/gameState';
import { checkPlacements } from '../src/domain/session/setupCheck';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, possibleMoves, stateFromPlacements } from '../src/domain/shunting/state';
import { traitEnvironment } from '../src/domain/traits/traitRules';
import { closeLocations, openLocations, setLocationPurpose } from '../src/domain/track/locations';
import { generateOrders } from '../src/generator/orders';
import { vehicle } from './fixtures/setupLayout';
import { shuntingLayout, system } from './fixtures/shuntingLayout';

const vehicles: SessionVehicle[] = [
  vehicle('L', 'locomotive', 110),
  vehicle('W1', 'wagon', 100),
  vehicle('W2', 'wagon', 100),
];
const placements: Placement[] = [
  { vehicleId: 'L', locationId: 'G1', slotId: '', offsetMm: 0 },
  { vehicleId: 'W1', locationId: 'G1', slotId: '', offsetMm: 110 },
  { vehicleId: 'W2', locationId: 'G1', slotId: '', offsetMm: 220 },
];

describe('Abgewählte Standorte', () => {
  const { content: open } = shuntingLayout();
  const closed = closeLocations(open, ['G2']);

  it('markiert nur den Schnappschuss; die Anlage selbst bleibt unverändert', () => {
    expect(open.locations.some((location) => location.closed)).toBe(false);
    expect(closed.locations.find((location) => location.id === 'G2')?.closed).toBe(true);
    expect(openLocations(closed).map((location) => location.id)).toEqual(['G1']);
    // Erneutes Schließen ersetzt die Auswahl.
    expect(openLocations(closeLocations(closed, ['G1'])).map((location) => location.id)).toEqual([
      'G2',
    ]);
  });

  it('kein Fahrweg führt in den abgewählten Standort, er ist kein Standort des Netzes', () => {
    const before = buildNetwork(open, system);
    const after = buildNetwork(closed, system);
    const g2 = before.locations.get('G2');
    expect(g2).toBeDefined();
    expect(after.locations.has('G2')).toBe(false);
    for (const routes of after.routes.values()) {
      for (const route of routes) {
        expect(route.toSegment).not.toBe(g2!.segmentId);
        expect(route.via).not.toContain(g2!.segmentId);
      }
    }
    expect(after.routes.get(`${g2!.segmentId}:a`)).toEqual([]);
    // Die Lok kann von Gleis 1 nur noch ins Ausziehgleis fahren.
    const model = createModel(after, vehicles);
    const state = stateFromPlacements(model, placements);
    const targets = new Set(
      possibleMoves(model, state, ['L']).map((option) => option.move.toSegment),
    );
    expect(targets.has(g2!.segmentId)).toBe(false);
  });

  it('Aufträge nennen den abgewählten Standort nie und fahren nie hinein', () => {
    const base = {
      system,
      vehicles,
      locomotives: [{ vehicleId: 'L', traitId: '' }],
      placements,
      stateRevision: 1,
      seed: 3,
      count: 6,
      difficulties: [],
      budget: { maxNodes: 20_000, timeMs: 60_000, breadthShare: 1 },
      totalTimeMs: 120_000,
    };
    const withG2 = generateOrders({ ...base, content: open });
    if (withG2.status !== 'ok') throw new Error('Generator');
    expect(withG2.offers.some((offer) => JSON.stringify(offer.goal).includes('"G2"'))).toBe(true);

    const result = generateOrders({ ...base, content: closed });
    if (result.status !== 'ok') throw new Error('Generator');
    const g2Segment = buildNetwork(open, system).locations.get('G2')!.segmentId;
    for (const offer of result.offers) {
      expect(JSON.stringify(offer.goal)).not.toContain('"G2"');
      expect(offer.text).not.toContain('Gleis 2');
      for (const move of offer.solution.moves) {
        expect(move.toSegment).not.toBe(g2Segment);
        expect(move.via).not.toContain(g2Segment);
      }
    }
  });

  it('Fahrzeuge auf abgewählten Standorten werden abgelehnt', () => {
    const onClosed: Placement[] = [
      ...placements.slice(0, 2),
      { vehicleId: 'W2', locationId: 'G2', slotId: '', offsetMm: 0 },
    ];
    expect(checkPlacements(closed, system, vehicles, onClosed, []).join(' ')).toContain(
      '„Gleis 2“ ist für diesen Betriebstag abgewählt',
    );
    const model = createModel(buildNetwork(closed, system), vehicles);
    expect(checkCapturedState(closed, model, onClosed, (id) => id).join(' ')).toContain(
      'abgewählt',
    );
  });

  it('abgewählte Anschlussgleise und Lokschuppen zählen nicht für Lokeigenschaften', () => {
    let content = setLocationPurpose(open, 'G2', 'siding');
    content = setLocationPurpose(content, 'G1', 'engineShed');
    const env = traitEnvironment(buildNetwork(content, system), content.locations);
    expect([...env.sidingIds]).toEqual(['G2']);
    const shut = closeLocations(content, ['G1', 'G2']);
    const none = traitEnvironment(buildNetwork(shut, system), shut.locations);
    expect(none.sidingIds.size).toBe(0);
    expect(none.shedIds).toEqual([]);
  });
});
