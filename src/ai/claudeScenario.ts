// Szenarien mit Claude generieren (docs/Szenarien.md). Claude schreibt Geschichte, Startlage und
// fachliche Ziele; die App prüft die Kette mit dem Solver (compile). Scheitert die Prüfung oder
// weicht die Schwierigkeit deutlich ab, bekommt Claude die Befunde zurück und korrigiert (höchstens
// maxAttempts Anfragen). Gespeichert wird nur ein geprüftes Szenario.
//
// Zugang: API-Key aus der Claude Console, nur auf diesem Gerät (localStorage, siehe claudeKey.ts).
// Der Aufruf geht direkt vom Browser an api.anthropic.com.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import {
  durationChoices,
  scenarioDefinitionSchema,
  type DurationChoice,
  type ScenarioDefinition,
} from '../domain/session/scenarioDefinition';
import type { SessionVehicle } from '../domain/session/session';
import { difficultyLabels, type Difficulty } from '../domain/shunting/order';
import type { LayoutContent } from '../domain/track/layout';
import type { CompileResult, TravelMatrix } from '../generator/scenarioCompile';

export const claudeModel = 'claude-opus-5-5';
const maxAttempts = 3;

// Antwortschema für Claude ohne Längengrenzen (strukturierte Ausgabe kennt sie nicht); die
// eigentliche Prüfung macht scenarioDefinitionSchema danach.
const side = z.enum(['front', 'back']);
const answerSchema = z.object({
  title: z.string(),
  intro: z.string(),
  outro: z.string(),
  locomotives: z.array(z.string()),
  start: z.array(z.object({ locationId: z.string(), vehicleIds: z.array(z.string()) })),
  steps: z.array(
    z.object({
      story: z.string(),
      goal: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('single'), wagon: z.string(), target: z.string(), side }),
        z.object({
          kind: z.literal('group'),
          wagons: z.array(z.string()),
          target: z.string(),
          targetSide: side,
        }),
        z.object({
          kind: z.literal('swap'),
          firstWagon: z.string(),
          secondWagon: z.string(),
          side,
        }),
        z.object({ kind: z.literal('reverse'), location: z.string() }),
        z.object({ kind: z.literal('clear'), location: z.string() }),
        z.object({ kind: z.literal('collect'), wagons: z.array(z.string()), target: z.string() }),
        z.object({
          kind: z.literal('train'),
          wagons: z.array(z.string()),
          target: z.string(),
          anyOrder: z.boolean(),
        }),
        z.object({ kind: z.literal('type'), vehicleType: z.string(), target: z.string() }),
      ]),
    }),
  ),
});

export interface GenerateRequest {
  apiKey: string;
  content: LayoutContent;
  layoutName: string;
  fleet: readonly SessionVehicle[];
  difficulty: Difficulty;
  duration: DurationChoice;
  locomotiveCount: number;
  /** Optional: Lok (Fahrzeug-ID), die im Szenario mitfahren muss. */
  requiredLocomotiveId?: string;
  /** Optionaler Wunsch, z. B. „Kohle für den Winter“. */
  theme: string;
  /** Fahrten für einen einzelnen Wagen zwischen zwei Standorten (Hinweis für Claude). */
  travel: TravelMatrix | null;
  compile: (definition: ScenarioDefinition) => Promise<CompileResult>;
  onStatus: (text: string) => void;
  signal: AbortSignal;
}

export type GenerateResult =
  | {
      ok: true;
      definition: ScenarioDefinition;
      compiled: Extract<CompileResult, { ok: true }>['scenario'];
      attempts: number;
      usage: { inputTokens: number; outputTokens: number };
    }
  | { ok: false; message: string; attempts: number };

const targetMoves: Record<Difficulty, string> = {
  easy: 'höchstens 4 Fahrten je Auftrag (im Mittel)',
  medium: '5 bis 10 Fahrten je Auftrag (im Mittel)',
  hard: 'mehr als 10 Fahrten je Auftrag (im Mittel)',
};

const system = `Du schreibst Rangierszenarien für „Rangiermeister“, einen Spielbegleiter für eine reale Modellbahn-Rangieranlage. Ein Szenario erzählt eine kleine, stimmige Geschichte aus dem Alltag einer Anschlussbahn (Kunden, Ladung, Uhrzeit, kleine Zwischenfälle). Seine Aufträge bauen aufeinander auf: Was ein Schritt zustellt, bleibt danach stehen (die App erzwingt das), spätere Schritte knüpfen daran an.

Regeln:
- Verwende ausschließlich die Standort- und Fahrzeug-IDs aus der Beschreibung. Erfinde keine Fahrzeuge oder Standorte.
- Die Startlage nennt je Standort die Fahrzeuge ab der Zufahrt (Position 1 = an der Zufahrt). Alle Loks des Szenarios stehen in der Startlage, am besten in einem Standort für Loks. Jedes Fahrzeug höchstens einmal. Die Summe der Längen je Standort darf dessen Nutzlänge nicht überschreiten; lass Platz zum Rangieren (Standorte höchstens zu etwa drei Vierteln füllen, mindestens ein Standort mit Wagenerlaubnis bleibt leer).
- Nimm nur so viele Wagen, wie die Geschichte braucht (meist 4 bis 8).
- Ziele (goal.kind): single (ein Wagen an die vorderste/hinterste Position eines Standorts; front = an der Zufahrt, back = zufahrtfern), group (2–4 Wagen, die zu Schrittbeginn geschlossen in dieser Reihenfolge an einem Ende desselben Standorts stehen, gemeinsam in einen anderen Standort), swap (zwei Wagen, die zu Schrittbeginn beide vorn bzw. beide hinten in verschiedenen Standorten stehen, tauschen die Standorte), reverse (Reihenfolge aller Wagen eines Standorts umkehren, 2–3 Wagen), clear (Standort von Wagen freiräumen), collect (2–4 Wagen aus verschiedenen Standorten in einen Standort, Reihenfolge beliebig), train (Zug in einem Standort ab der Zufahrt genau in dieser Reihenfolge; anyOrder true = Reihenfolge beliebig; 2–4 Wagen), type (alle Wagen einer Bauart in einen Standort).
- Ein Ziel darf zu Schrittbeginn nicht schon erfüllt sein. Ziele für Wagen nur in Standorten, in denen Wagen stehen dürfen.
- Die Zahl der Fahrten bestimmt die Schwierigkeit: bis 4 leicht, 5–10 mittel, mehr schwer. Eine Fahrt ist jede Bewegung der Lok mit oder ohne Wagen bis zum nächsten Halt. Die beigefügte Fahrtentabelle zeigt, was ein einzelner Wagen ohne Hindernisse kostet; Hindernisse, Gruppen und Reihenfolgen kosten mehr.
- Texte auf Deutsch, unpersönlich bzw. in der Rolle der Leute auf der Anlage, ohne „du“. intro: 2–5 Sätze. story je Schritt: 1–3 Sätze, die erklären, warum der Auftrag nötig ist, und die Wagen beim Namen nennen. outro: 1–3 Sätze.`;

function describe(request: GenerateRequest): string {
  const locations = request.content.locations
    .filter((location) => !location.closed && !location.shuntingPosition)
    .map((location) => {
      const capacity = request.travel?.capacityMm[location.id];
      const wagons = request.travel?.wagonLocationIds.includes(location.id) ?? true;
      return `- ${location.id}: „${location.name}“${location.purpose === 'engineShed' ? ' (Lokschuppen)' : ''}${location.transferTrack ? ' (Übergabegleis)' : ''}, Nutzlänge ${capacity ?? '?'} mm, ${wagons ? 'Wagen erlaubt' : 'nur Loks'}`;
    })
    .join('\n');
  const vehicles = request.fleet
    .map(
      (vehicle) =>
        `- ${vehicle.id}: ${vehicle.kind === 'locomotive' ? 'Lok' : 'Wagen'} „${vehicle.name}“, ${vehicle.lengthMm} mm${vehicle.vehicleType ? `, Bauart ${vehicle.vehicleType}` : ''}${vehicle.cargo ? `, Ladung ${vehicle.cargo}` : ''}`,
    )
    .join('\n');
  const locationName = (id: string) =>
    request.content.locations.find((location) => location.id === id)?.name ?? id;
  const travel = request.travel
    ? Object.entries(request.travel.moves)
        .map(([from, row]) =>
          Object.entries(row)
            .map(
              ([to, moves]) =>
                `„${locationName(from)}“ → „${locationName(to)}“: ${moves ?? 'keine geprüfte Lösung'}`,
            )
            .join('\n'),
        )
        .join('\n')
    : 'nicht verfügbar';
  const duration = durationChoices[request.duration];
  return `Anlage „${request.layoutName}“

Standorte:
${locations}

Fahrzeuge (einsatzbereit):
${vehicles}

Fahrten für einen einzelnen Wagen von Standort zu Standort (Lok startet im Lokstandort):
${travel}

Gewünscht:
- Schwierigkeit: ${difficultyLabels[request.difficulty]} (${targetMoves[request.difficulty]})
- Dauer: etwa ${duration.minutes} Minuten (Faustregel: 1 Minute je Fahrt plus 2 Minuten je Auftrag), also ${duration.steps[0]} bis ${duration.steps[1]} Aufträge
- Loks: ${request.locomotiveCount}${requiredLocomotive(request)}
${request.theme.trim() ? `- Thema: ${request.theme.trim()}` : '- Thema: frei'}`;
}

function requiredLocomotive(request: GenerateRequest): string {
  const id = request.requiredLocomotiveId;
  if (!id) return '';
  const name = request.fleet.find((vehicle) => vehicle.id === id)?.name ?? id;
  return `, darunter unbedingt die Lok ${id} („${name}“)`;
}

function missingLocomotive(definition: ScenarioDefinition, request: GenerateRequest): boolean {
  const id = request.requiredLocomotiveId;
  return Boolean(id && !definition.locomotives.includes(id));
}

function feedback(
  result: CompileResult,
  definition: ScenarioDefinition,
  request: GenerateRequest,
): string | null {
  if (!result.ok) {
    const where =
      result.stepIndex === undefined ? 'in der Startlage' : `in Schritt ${result.stepIndex + 1}`;
    return `Die Prüfung mit dem Solver ist ${where} gescheitert: ${result.problems.join(' ')}${
      result.state ? `\n\nZustand vor diesem Schritt (ab der Zufahrt):\n${result.state}` : ''
    }\n\nBitte das ganze Szenario korrigiert noch einmal liefern; die Geschichte darf angepasst werden.`;
  }
  const { movesPerStep, difficulty, durationMin } = result.scenario;
  const order: Difficulty[] = ['easy', 'medium', 'hard'];
  const off = Math.abs(order.indexOf(difficulty) - order.indexOf(request.difficulty));
  const wanted = durationChoices[request.duration].minutes;
  if (off === 0 && durationMin <= wanted * 1.6 && durationMin >= wanted * 0.5) return null;
  return `Das Szenario „${definition.title}“ ist lösbar. Fahrten der Musterlösungen je Schritt: ${movesPerStep.join(', ')}. Das ergibt „${difficultyLabels[difficulty]}“ und etwa ${durationMin} Minuten; gewünscht sind „${difficultyLabels[request.difficulty]}“ und etwa ${wanted} Minuten. Bitte das Szenario entsprechend anpassen (Ziele, Startlage oder Zahl der Aufträge) und vollständig neu liefern.`;
}

export async function generateScenario(request: GenerateRequest): Promise<GenerateResult> {
  const client = new Anthropic({
    apiKey: request.apiKey,
    // Eigener Key auf dem eigenen Gerät; ohne Backend geht der Aufruf direkt vom Browser.
    dangerouslyAllowBrowser: true,
  });
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: describe(request) },
  ];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let best: Extract<GenerateResult, { ok: true }> | null = null;
  let lastProblem = 'Claude hat kein gültiges Szenario geliefert.';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    request.onStatus(
      attempt === 1
        ? 'Claude schreibt das Szenario …'
        : `Claude korrigiert das Szenario (Versuch ${attempt} von ${maxAttempts}) …`,
    );
    const response = await client.beta.messages.parse(
      {
        model: claudeModel,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        output_config: { effort: 'medium', format: betaZodOutputFormat(answerSchema) },
        messages,
      },
      { signal: request.signal },
    );
    usage.inputTokens += response.usage.input_tokens;
    usage.outputTokens += response.usage.output_tokens;
    if (response.stop_reason === 'refusal') {
      return { ok: false, message: 'Claude hat die Anfrage abgelehnt.', attempts: attempt };
    }
    // Antwort unverändert zurückgeben (Denkblöcke eingeschlossen), nur ohne das von parse()
    // ergänzte parsed_output an den Textblöcken.
    messages.push({
      role: 'assistant',
      content: response.content.map((block) =>
        block.type === 'text' ? { type: 'text' as const, text: block.text } : block,
      ),
    });
    const parsed = scenarioDefinitionSchema.safeParse(normalize(response.parsed_output));
    if (!parsed.success) {
      lastProblem = `Die Antwort passt nicht zum Szenarioformat: ${parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`;
      messages.push({
        role: 'user',
        content: `${lastProblem}\n\nBitte vollständig korrigiert liefern.`,
      });
      continue;
    }
    if (missingLocomotive(parsed.data, request)) {
      lastProblem = 'Die gewünschte Lok fährt im Szenario nicht mit.';
      if (attempt < maxAttempts)
        messages.push({
          role: 'user',
          content: `Die Lok ${request.requiredLocomotiveId} muss unter den Loks des Szenarios sein (locomotives und Startlage). Bitte vollständig korrigiert liefern.`,
        });
      continue;
    }
    request.onStatus(`Der Solver prüft das Szenario „${parsed.data.title}“ Schritt für Schritt …`);
    const result = await request.compile(parsed.data);
    if (result.ok) {
      best = {
        ok: true,
        definition: parsed.data,
        compiled: result.scenario,
        attempts: attempt,
        usage,
      };
    } else {
      lastProblem = result.problems.join(' ');
    }
    const note = feedback(result, parsed.data, request);
    if (!note) break;
    if (attempt < maxAttempts) messages.push({ role: 'user', content: note });
  }
  return best ?? { ok: false, message: lastProblem, attempts: maxAttempts };
}

/** anyOrder false weglassen und leere Werte bereinigen, damit die strenge Prüfung greift. */
function normalize(answer: z.infer<typeof answerSchema> | null): unknown {
  if (!answer) return null;
  return {
    ...answer,
    steps: answer.steps.map((step) =>
      step.goal.kind === 'train' && !step.goal.anyOrder
        ? { ...step, goal: { kind: 'train', wagons: step.goal.wagons, target: step.goal.target } }
        : step,
    ),
  };
}
