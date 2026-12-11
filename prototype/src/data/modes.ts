import type { IconName } from '../assets';
import type { GameMode } from '../model/types';
import { modeDescriptions } from './repository';

export interface ModeInfo {
  id: GameMode;
  name: string;
  description: string;
  icon: IconName;
  /** Entwicklungsphase laut docs/Entwicklungsphasen.md. */
  phase: number;
  multiPlayer: boolean;
}

const modeMeta: {
  id: GameMode;
  name: string;
  icon: IconName;
  phase: number;
  multiPlayer: boolean;
}[] = [
  { id: 'solo', name: 'Solo', icon: 'train', phase: 5, multiPlayer: false },
  { id: 'alternating', name: 'Abwechselnd', icon: 'users', phase: 6, multiPlayer: true },
  { id: 'cooperative', name: 'Kooperativ', icon: 'users', phase: 6, multiPlayer: true },
  { id: 'free', name: 'Frei', icon: 'switch', phase: 5, multiPlayer: false },
  { id: 'scenario', name: 'Szenario', icon: 'order', phase: 6, multiPlayer: false },
  { id: 'campaign', name: 'Kampagne', icon: 'history', phase: 6, multiPlayer: false },
];

export const modes: ModeInfo[] = modeMeta.map((meta) => ({
  ...meta,
  description: modeDescriptions.find((mode) => mode.name === meta.name)?.description ?? '',
}));

export function modeName(id: GameMode): string {
  return modes.find((mode) => mode.id === id)?.name ?? id;
}
