// Generieren mit Claude (ohne Netz): Antworten werden nachgebildet; geprüft wird die Schleife aus
// Antwort, Solver-Prüfung und Korrekturanfrage.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompileResult } from '../src/generator/scenarioCompile';

const responses: unknown[] = [];
const requests: { messages: { role: string; content: unknown }[] }[] = [];

vi.mock('@anthropic-ai/sdk', () => {
  class Anthropic {
    beta = {
      messages: {
        parse: (params: { messages: { role: string; content: unknown }[] }) => {
          requests.push({ messages: [...params.messages] });
          const parsed = responses.shift();
          return Promise.resolve({
            stop_reason: 'end_turn',
            usage: { input_tokens: 100, output_tokens: 50 },
            content: [{ type: 'text', text: JSON.stringify(parsed) }],
            parsed_output: parsed,
          });
        },
      },
    };
  }
  return { default: Anthropic };
});

const { generateScenario } = await import('../src/ai/claudeScenario');

const answer = (title: string) => ({
  title,
  intro: 'Ein Morgen an der Anlage.',
  outro: 'Fertig.',
  locomotives: ['L'],
  start: [
    { locationId: 'shed', vehicleIds: ['L'] },
    { locationId: 'a', vehicleIds: ['w1'] },
  ],
  steps: [
    {
      story: 'Der Wagen muss weg.',
      goal: { kind: 'train', wagons: ['w1', 'w2'], target: 'b', anyOrder: false },
    },
  ],
});

const solved = (moves: number[]): CompileResult => ({
  ok: true,
  scenario: {
    vehicles: [],
    locomotives: [],
    start: [],
    steps: [],
    movesPerStep: moves,
    difficulty: moves.reduce((a, b) => a + b, 0) / moves.length <= 4 ? 'easy' : 'medium',
    durationMin: 30,
  },
});

function request(compile: (title: string) => CompileResult) {
  return {
    apiKey: 'sk-ant-test',
    content: {
      name: 'X',
      notes: '',
      boardMm: { width: 1, height: 1 },
      pieces: [],
      connections: [],
      locations: [],
      slots: [],
    },
    layoutName: 'X',
    fleet: [],
    difficulty: 'medium' as const,
    duration: 'medium' as const,
    locomotiveCount: 1,
    theme: '',
    travel: null,
    compile: (definition: { title: string }) => Promise.resolve(compile(definition.title)),
    onStatus: () => undefined,
    signal: new AbortController().signal,
  };
}

describe('Szenario generieren', () => {
  beforeEach(() => {
    responses.length = 0;
    requests.length = 0;
  });

  it('Solver-Befund geht als Korrektur zurück; erst das geprüfte Szenario zählt', async () => {
    responses.push(answer('Erster Entwurf'), answer('Zweiter Entwurf'));
    const result = await generateScenario(
      request((title) =>
        title === 'Erster Entwurf'
          ? {
              ok: false,
              problems: ['Das Ziel ist mit keiner Lok erreichbar.'],
              stepIndex: 0,
              state: 'a: w1',
            }
          : solved([6, 7, 8, 5]),
      ),
    );
    expect(result).toMatchObject({
      ok: true,
      attempts: 2,
      definition: { title: 'Zweiter Entwurf' },
    });
    // anyOrder false wird weggelassen.
    expect(result.ok && result.definition.steps[0]!.goal).toEqual({
      kind: 'train',
      wagons: ['w1', 'w2'],
      target: 'b',
    });
    const correction = requests[1]!.messages.at(-1)!;
    expect(correction.role).toBe('user');
    expect(String(correction.content)).toMatch(/in Schritt 1 gescheitert.*keiner Lok/s);
  });

  it('zu leicht → eine Anpassung; bleibt es lösbar, wird das letzte geprüfte genommen', async () => {
    responses.push(answer('Leicht'), answer('Passend'));
    const result = await generateScenario(
      request((title) => (title === 'Leicht' ? solved([2, 2]) : solved([6, 8, 7, 6]))),
    );
    expect(result).toMatchObject({ ok: true, attempts: 2, definition: { title: 'Passend' } });
    expect(String(requests[1]!.messages.at(-1)!.content)).toMatch(/„Leicht“/);
  });

  it('nach drei gescheiterten Versuchen kein Szenario', async () => {
    responses.push(answer('A'), answer('B'), answer('C'));
    const result = await generateScenario(
      request(() => ({ ok: false, problems: ['Startlage überbelegt.'] })),
    );
    expect(result).toEqual({ ok: false, message: 'Startlage überbelegt.', attempts: 3 });
  });

  it('gewünschte Lok: steht sie im Wunsch und fehlt im Szenario, wird nachgefordert', async () => {
    const withLoco = { ...answer('Mit BR 80'), locomotives: ['L', 'B80'] };
    withLoco.start = [{ locationId: 'shed', vehicleIds: ['L', 'B80'] }, withLoco.start[1]!];
    responses.push(answer('Ohne'), withLoco);
    const compiled: string[] = [];
    const result = await generateScenario({
      ...request((title) => {
        compiled.push(title);
        return solved([6, 7, 8, 5]);
      }),
      fleet: [{ id: 'B80', kind: 'locomotive', name: 'BR 80' }] as never,
      requiredLocomotiveId: 'B80',
    });
    expect(String(requests[0]!.messages[0]!.content)).toMatch(/unbedingt die Lok B80 \(„BR 80“\)/);
    expect(String(requests[1]!.messages.at(-1)!.content)).toMatch(/Lok B80 muss/);
    expect(compiled).toEqual(['Mit BR 80']);
    expect(result).toMatchObject({ ok: true, attempts: 2, definition: { title: 'Mit BR 80' } });
  });
});
