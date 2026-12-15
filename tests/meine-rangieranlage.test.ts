// Echte Anlage des Anwenders (Kopie des Timesavers mit Standorten): drei Loks hintereinander im
// Lokschuppen. Von Loks zugeparkte Loks gelten als frei (Entscheidung 15.12.2026).
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/meine-rangieranlage.json';
import type { Placement, SessionLocomotive, SessionVehicle } from '../src/domain/session/session';
import { buildNetwork } from '../src/domain/shunting/network';
import { createModel, possibleMoves, stateFromPlacements } from '../src/domain/shunting/state';
import type { LayoutContent } from '../src/domain/track/layout';
import { generateOrders } from '../src/generator/orders';
import { requireTrackSystem } from '../src/library/trackSystems';

const system = requireTrackSystem('maerklin-c');
const layout = fixture.layout as unknown as LayoutContent;
const vehicles = fixture.vehicles as unknown as SessionVehicle[];
const locomotives = fixture.locomotives as SessionLocomotive[];
const placements = fixture.placements as Placement[];

describe('Meine Rangieranlage', () => {
  const network = buildNetwork(layout, system);
  const model = createModel(network, vehicles);
  const state = stateFromPlacements(model, placements);

  it('alle drei Loks im Lokschuppen können ausfahren', () => {
    const shed = layout.locations.find((location) => location.name === 'Lokschuppen')!;
    const inShed = placements.filter((placement) => placement.locationId === shed.id);
    expect(inShed).toHaveLength(3);
    for (const { vehicleId } of locomotives) {
      expect(possibleMoves(model, state, [vehicleId]).length).toBeGreaterThan(0);
    }
  });

  it('Rangierpositionen: die drei langen Gleise ohne Standort', () => {
    const lengths = [...network.shuntingPositions.values()]
      .map((info) => network.segments[network.segmentIndex.get(info.segmentId)!]!.capacityMm)
      .filter((capacity) => capacity >= model.shortestWagonMm)
      .sort((a, b) => a - b);
    expect(lengths).toEqual([391, 421, 438]);
  });

  it('Angebote mit allen drei Loks', () => {
    const result = generateOrders({
      content: layout,
      system,
      vehicles,
      locomotives,
      placements,
      stateRevision: 1,
      seed: 7,
      count: 2,
      difficulties: [],
    });
    if (result.status !== 'ok') throw new Error(result.status);
    expect(result.offers.length).toBe(2);
    const all = locomotives.map((entry) => entry.vehicleId).sort();
    for (const offer of result.offers) expect([...offer.eligibleLocoIds].sort()).toEqual(all);
  }, 120_000);
});
