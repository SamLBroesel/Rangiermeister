import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSemicolonCsv } from '../src/data/csv';
import { parseFirstTable, parseModes, parseTraitDrafts } from '../src/data/markdown';
import { parseHash, hrefFor, routes, type KnownRoute } from '../src/app/router';
import {
  createRandom,
  generateDemoOffers,
  generateDemoSetup,
  rollD10,
} from '../src/mocks/simulation';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('CSV-Parser', () => {
  it('liest BOM, Semikolon und Anführungszeichen', () => {
    const rows = parseSemicolonCsv('\uFEFFA;B\n1;"x; ""y"""\r\n\n2;z\n');
    expect(rows).toEqual([
      { A: '1', B: 'x; "y"' },
      { A: '2', B: 'z' },
    ]);
  });

  it('liest alle Auftragskarten', () => {
    const cards = [
      ...parseSemicolonCsv(read('../../data/Rangiermeister_Auftragskarten.csv')),
      ...parseSemicolonCsv(read('../../data/Rangiermeister_Weitere_Auftragskarten.csv')),
    ];
    expect(cards.length).toBe(114);
    for (const card of cards) expect(['Leicht', 'Mittel', 'Schwer']).toContain(card.Schwierigkeit);
  });
});

describe('Fachdokumente als Quelle', () => {
  it('findet zu allen 18 Lokeigenschaften einen Umsetzungsentwurf', () => {
    const drafts = parseTraitDrafts(read('../../docs/Lokeigenschaften.md'));
    const traits = JSON.parse(read('../../data/traits.json')) as { name: string }[];
    expect(traits).toHaveLength(18);
    for (const trait of traits) expect(drafts.get(trait.name)).toBeTruthy();
  });

  it('liest die acht Ereignisse', () => {
    const rows = parseFirstTable(read('../../docs/Betriebsbedingungen.md'));
    expect(rows.map((row) => row[0])).toEqual([
      'Lokwechsel',
      'Wagenwechsel',
      'Ankunft',
      'Abholung',
      'Nachtschicht',
      'Soundbetrieb',
      'Dampfbetrieb',
      'Vorbildbetrieb',
    ]);
  });

  it('liest die sechs Spielmodi', () => {
    const modes = parseModes(read('../../docs/Spielregeln.md'));
    expect(modes.map((mode) => mode.name)).toEqual([
      'Solo',
      'Abwechselnd',
      'Kooperativ',
      'Frei',
      'Szenario',
      'Kampagne',
    ]);
    expect(modes[1]?.description).toContain('(Entwurf)');
  });
});

describe('Router', () => {
  it('löst jede Route hin und zurück auf', () => {
    for (const name of Object.keys(routes) as KnownRoute[])
      expect(parseHash(hrefFor(name))).toBe(name);
  });

  it('erkennt unbekannte Pfade', () => {
    expect(parseHash('#/gibt-es-nicht')).toBe('notFound');
    expect(parseHash('')).toBe('home');
  });
});

describe('Simulation (nur Demo)', () => {
  it('W10 liefert 1 bis 10', () => {
    const random = createRandom(1);
    const values = new Set(Array.from({ length: 500 }, () => rollD10(random)));
    expect(Math.min(...values)).toBe(1);
    expect(Math.max(...values)).toBe(10);
  });

  it('überbelegt keinen Standort und vergibt Wagen höchstens einmal', () => {
    const locations = [
      { id: 'a', name: 'A', image: '', capacityHint: 3, lengthMm: 0, role: 'siding' as const },
      { id: 'b', name: 'B', image: '', capacityHint: 2, lengthMm: 0, role: 'siding' as const },
    ];
    const wagons = Array.from({ length: 10 }, (_, i) => ({
      id: `w${i}`,
      templateId: '',
      name: '',
      number: '',
      type: '',
      cargo: '',
      axles: 4 as const,
      image: '',
      measuredLengthMm: null,
      available: true,
    }));
    const setup = generateDemoSetup({
      locomotives: [],
      wagons,
      locations,
      locomotiveCount: 3,
      random: createRandom(7),
    });
    expect(setup.occupancy.a?.length ?? 0).toBeLessThanOrEqual(3);
    expect(setup.occupancy.b?.length ?? 0).toBeLessThanOrEqual(2);
    const placed = Object.values(setup.occupancy).flat();
    expect(new Set(placed).size).toBe(placed.length);
    expect(setup.wagonCount).toBe(5);
    expect(setup.notice).toContain('kleinere Anzahl');

    const offers = generateDemoOffers({
      occupancy: setup.occupancy,
      locations,
      locomotives: [{ id: 'l', name: 'Lok' }],
      count: 3,
      difficultyFilter: 'Alle',
      firstNumber: 1,
      random: createRandom(3),
    });
    for (const offer of offers) {
      expect(Object.values(offer.after).flat().sort()).toEqual(placed.slice().sort());
      expect(offer.after.a?.length ?? 0).toBeLessThanOrEqual(3);
      expect(offer.after.b?.length ?? 0).toBeLessThanOrEqual(2);
    }
  });
});

describe('Branding-Anbindung', () => {
  it('verwendet nur vorhandene Funktionsicons', () => {
    const source = read('../src/assets.ts');
    const names = [...source.matchAll(/\| '([a-z]+)'/g)].map((match) => match[1]);
    const files = readdirSync(new URL('../../branding/icons/', import.meta.url));
    for (const name of names) expect(files).toContain(`${name}.svg`);
  });

  it('nutzt keine eigenen Farbwerte außerhalb von branding/colors.css', () => {
    for (const file of ['tokens.css', 'base.css', 'components.css', 'pages.css']) {
      const css = read(`../src/styles/${file}`);
      expect(css, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
