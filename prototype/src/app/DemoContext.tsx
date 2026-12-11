// Zustand des Design-Dummys – ausschließlich im Arbeitsspeicher. Nach einem Neuladen beginnt die Demo
// mit denselben Beispieldaten. Keine Datenbank, keine Synchronisierung (Phase 1 bzw. 7).
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';
import { demoLayout } from '../data/repository';
import { demoLocomotives, demoWagons } from '../mocks/fleet';
import { createRandom, generateDemoOffers, generateDemoSetup } from '../mocks/simulation';
import type {
  DemoOrder,
  DemoSession,
  Difficulty,
  HistoryEntry,
  Locomotive,
  SessionSettings,
  Wagon,
} from '../model/types';

export interface AppSettings {
  offerCount: number;
  difficultyFilter: Difficulty | 'Alle';
  revealSolutionByDefault: boolean;
  captureIntermediateStates: boolean;
  confirmBeforeStateChange: boolean;
  dropboxDemoConnected: boolean;
}

export interface ActiveOrder {
  order: DemoOrder;
  locomotiveId: string | null;
  revealedSteps: number;
  phase: 'selected' | 'running';
}

interface DemoState {
  locomotives: Locomotive[];
  wagons: Wagon[];
  settings: AppSettings;
  session: DemoSession | null;
  offers: DemoOrder[];
  activeOrder: ActiveOrder | null;
  nextOrderNumber: number;
}

type Action =
  | { type: 'updateLocomotive'; id: string; patch: Partial<Locomotive> }
  | { type: 'updateWagon'; id: string; patch: Partial<Wagon> }
  | { type: 'updateSettings'; patch: Partial<AppSettings> }
  | { type: 'startSession'; session: DemoSession; offers: DemoOrder[] }
  | { type: 'endSession' }
  | { type: 'setOffers'; offers: DemoOrder[] }
  | { type: 'chooseOrder'; orderId: string }
  | { type: 'setOrderLocomotive'; locomotiveId: string }
  | { type: 'startOrder' }
  | { type: 'revealStep' }
  | { type: 'hideSolution' }
  | { type: 'confirmOrder'; offers: DemoOrder[] }
  | { type: 'abortOrder'; offers: DemoOrder[] }
  | { type: 'addHistory'; entry: HistoryEntry };

function timeLabel(): string {
  return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function historyEntry(text: string, kind: HistoryEntry['kind']): HistoryEntry {
  return {
    id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: timeLabel(),
    text,
    kind,
  };
}

function withHistory(session: DemoSession, entry: HistoryEntry): DemoSession {
  return { ...session, history: [entry, ...session.history] };
}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case 'updateLocomotive':
      return {
        ...state,
        locomotives: state.locomotives.map((l) =>
          l.id === action.id ? { ...l, ...action.patch } : l,
        ),
      };
    case 'updateWagon':
      return {
        ...state,
        wagons: state.wagons.map((w) => (w.id === action.id ? { ...w, ...action.patch } : w)),
      };
    case 'updateSettings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'startSession':
      return {
        ...state,
        session: action.session,
        offers: action.offers,
        activeOrder: null,
        nextOrderNumber: (action.offers.at(-1)?.number ?? state.nextOrderNumber) + 1,
      };
    case 'endSession':
      return { ...state, session: null, offers: [], activeOrder: null };
    case 'setOffers':
      return {
        ...state,
        offers: action.offers,
        nextOrderNumber: (action.offers.at(-1)?.number ?? state.nextOrderNumber - 1) + 1,
      };
    case 'chooseOrder': {
      const order = state.offers.find((offer) => offer.id === action.orderId);
      if (!order) return state;
      // Bei Auswahl werden die übrigen Angebote verworfen (Anforderung A06).
      return {
        ...state,
        offers: [],
        activeOrder: {
          order,
          locomotiveId: order.eligibleLocomotiveIds[0] ?? null,
          revealedSteps: state.settings.revealSolutionByDefault ? order.solutionSteps.length : 0,
          phase: 'selected',
        },
      };
    }
    case 'setOrderLocomotive':
      return state.activeOrder
        ? { ...state, activeOrder: { ...state.activeOrder, locomotiveId: action.locomotiveId } }
        : state;
    case 'startOrder':
      return state.activeOrder
        ? { ...state, activeOrder: { ...state.activeOrder, phase: 'running' } }
        : state;
    case 'revealStep':
      return state.activeOrder
        ? {
            ...state,
            activeOrder: {
              ...state.activeOrder,
              revealedSteps: Math.min(
                state.activeOrder.revealedSteps + 1,
                state.activeOrder.order.solutionSteps.length,
              ),
            },
          }
        : state;
    case 'hideSolution':
      return state.activeOrder
        ? { ...state, activeOrder: { ...state.activeOrder, revealedSteps: 0 } }
        : state;
    case 'confirmOrder': {
      if (!state.session || !state.activeOrder) return state;
      const { order, locomotiveId } = state.activeOrder;
      const session = withHistory(
        {
          ...state.session,
          occupancy: order.after,
          completedOrders: state.session.completedOrders + 1,
          activePlayerIndex:
            state.session.settings.mode === 'alternating'
              ? (state.session.activePlayerIndex + 1) % state.session.settings.players.length
              : state.session.activePlayerIndex,
          locomotives: state.session.locomotives.map((entry) =>
            entry.locomotiveId === locomotiveId
              ? { ...entry, completedOrders: entry.completedOrders + 1 }
              : entry,
          ),
        },
        historyEntry(`Auftrag ${order.number} bestätigt: ${order.text}`, 'order'),
      );
      return {
        ...state,
        session,
        activeOrder: null,
        offers: action.offers,
        nextOrderNumber: (action.offers.at(-1)?.number ?? state.nextOrderNumber - 1) + 1,
      };
    }
    case 'abortOrder': {
      if (!state.session || !state.activeOrder) return state;
      const session = withHistory(
        state.session,
        historyEntry(
          `Auftrag ${state.activeOrder.order.number} abgebrochen – Istzustand erfasst (Demo).`,
          'correction',
        ),
      );
      return { ...state, session, activeOrder: null, offers: action.offers };
    }
    case 'addHistory':
      return state.session
        ? { ...state, session: withHistory(state.session, action.entry) }
        : state;
  }
}

export const defaultSessionSettings: SessionSettings = {
  mode: 'solo',
  players: ['Spieler 1'],
  endCondition: 'free',
  endOrderCount: 10,
  endDurationMinutes: 90,
  eventsEnabled: false,
  enabledEvents: [],
  locomotiveCount: 3,
  axleRatio: 60,
};

const defaultSettings: AppSettings = {
  offerCount: 3,
  difficultyFilter: 'Alle',
  revealSolutionByDefault: false,
  captureIntermediateStates: true,
  confirmBeforeStateChange: true,
  dropboxDemoConnected: false,
};

function locomotiveNames(state: Pick<DemoState, 'locomotives'>, session: DemoSession) {
  return session.locomotives.map((entry) => ({
    id: entry.locomotiveId,
    name: state.locomotives.find((l) => l.id === entry.locomotiveId)?.name ?? 'Lok',
  }));
}

/** Laufender Beispiel-Betriebstag, damit „Fortsetzen“ sofort etwas zeigt (fester Seed). */
function createInitialState(): DemoState {
  const random = createRandom(20261211);
  const setup = generateDemoSetup({
    locomotives: demoLocomotives,
    wagons: demoWagons,
    locations: demoLayout.locations,
    locomotiveCount: 3,
    random,
  });
  const session: DemoSession = {
    id: 'demo-session',
    layoutName: demoLayout.name,
    startedAt: '19:30',
    settings: { ...defaultSessionSettings, players: ['Anna', 'Ben'], mode: 'alternating' },
    locomotives: setup.locomotives.map((entry, index) => ({
      ...entry,
      completedOrders: index === 0 ? 1 : index === 1 ? 1 : 0,
    })),
    occupancy: setup.occupancy,
    locomotivePositions: setup.locomotivePositions,
    dieRoll: setup.dieRoll,
    completedOrders: 2,
    activePlayerIndex: 0,
    history: [
      historyEntry('Auftrag 2 bestätigt (Beispiel).', 'order'),
      historyEntry('Ereignis „Nachtschicht“: Raumlicht reduzieren (Beispiel).', 'event'),
      historyEntry('Auftrag 1 bestätigt (Beispiel).', 'order'),
      historyEntry(`Aufstellung bestätigt: ${setup.wagonCount} Wagen, 3 Loks.`, 'setup'),
    ],
  };
  const base = { locomotives: demoLocomotives };
  const offers = generateDemoOffers({
    occupancy: session.occupancy,
    locations: demoLayout.locations,
    locomotives: locomotiveNames(base, session),
    count: defaultSettings.offerCount,
    difficultyFilter: 'Alle',
    firstNumber: 3,
    random,
  });
  return {
    locomotives: demoLocomotives,
    wagons: demoWagons,
    settings: defaultSettings,
    session,
    offers,
    activeOrder: null,
    nextOrderNumber: 3 + offers.length,
  };
}

export interface Toast {
  id: number;
  message: string;
}

interface DemoContextValue extends DemoState {
  toasts: Toast[];
  notify: (message: string) => void;
  updateLocomotive: (id: string, patch: Partial<Locomotive>) => void;
  updateWagon: (id: string, patch: Partial<Wagon>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  startSession: (settings: SessionSettings, setup: ReturnType<typeof generateDemoSetup>) => void;
  endSession: () => void;
  regenerateOffers: () => void;
  chooseOrder: (orderId: string) => void;
  setOrderLocomotive: (locomotiveId: string) => void;
  startOrder: () => void;
  revealStep: () => void;
  hideSolution: () => void;
  confirmOrder: () => void;
  abortOrder: () => void;
  triggerEvent: (text: string) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message }]);
    window.setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 4200);
  }, []);

  const offersFor = useCallback(
    (
      session: DemoSession,
      occupancy = session.occupancy,
      firstNumber = state.nextOrderNumber,
      settings = state.settings,
    ) =>
      generateDemoOffers({
        occupancy,
        locations: demoLayout.locations,
        locomotives: locomotiveNames(state, session),
        count: settings.offerCount,
        difficultyFilter: settings.difficultyFilter,
        firstNumber,
        random: createRandom(Date.now()),
      }),
    [state],
  );

  const value = useMemo<DemoContextValue>(
    () => ({
      ...state,
      toasts,
      notify,
      updateLocomotive: (id, patch) => dispatch({ type: 'updateLocomotive', id, patch }),
      updateWagon: (id, patch) => dispatch({ type: 'updateWagon', id, patch }),
      updateSettings: (patch) => {
        dispatch({ type: 'updateSettings', patch });
        // Filter und Anzahl wirken sofort auf offene Angebote (nicht auf einen gewählten Auftrag).
        const affectsOffers = 'offerCount' in patch || 'difficultyFilter' in patch;
        if (affectsOffers && state.session && !state.activeOrder) {
          const settings = { ...state.settings, ...patch };
          dispatch({
            type: 'setOffers',
            offers: offersFor(
              state.session,
              state.session.occupancy,
              state.nextOrderNumber,
              settings,
            ),
          });
        }
      },
      startSession: (settings, setup) => {
        const session: DemoSession = {
          id: `session-${Date.now()}`,
          layoutName: demoLayout.name,
          startedAt: timeLabel(),
          settings,
          locomotives: setup.locomotives,
          occupancy: setup.occupancy,
          locomotivePositions: setup.locomotivePositions,
          dieRoll: setup.dieRoll,
          completedOrders: 0,
          activePlayerIndex: 0,
          history: [
            historyEntry(
              `Aufstellung bestätigt: ${setup.wagonCount} Wagen, ${setup.locomotives.length} Loks.`,
              'setup',
            ),
          ],
        };
        dispatch({
          type: 'startSession',
          session,
          offers: offersFor(session, session.occupancy, 1),
        });
      },
      endSession: () => dispatch({ type: 'endSession' }),
      regenerateOffers: () => {
        if (state.session) dispatch({ type: 'setOffers', offers: offersFor(state.session) });
      },
      chooseOrder: (orderId) => dispatch({ type: 'chooseOrder', orderId }),
      setOrderLocomotive: (locomotiveId) => dispatch({ type: 'setOrderLocomotive', locomotiveId }),
      startOrder: () => dispatch({ type: 'startOrder' }),
      revealStep: () => dispatch({ type: 'revealStep' }),
      hideSolution: () => dispatch({ type: 'hideSolution' }),
      confirmOrder: () => {
        if (!state.session || !state.activeOrder) return;
        const after = state.activeOrder.order.after;
        dispatch({ type: 'confirmOrder', offers: offersFor(state.session, after) });
      },
      abortOrder: () => {
        if (state.session) dispatch({ type: 'abortOrder', offers: offersFor(state.session) });
      },
      triggerEvent: (text) => dispatch({ type: 'addHistory', entry: historyEntry(text, 'event') }),
    }),
    [state, toasts, notify, offersFor],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const value = useContext(DemoContext);
  if (!value) throw new Error('useDemo außerhalb von DemoProvider');
  return value;
}
