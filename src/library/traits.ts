// Lokeigenschaften aus data/traits.json (Originaltexte, docs/Lokeigenschaften.md). In Phase 2
// werden sie nur zugelost und angezeigt; als ausführbare Regeln folgen sie in Phase 4.
import { z } from 'zod';
import traitsJson from '../../data/traits.json';
import type { SessionTrait } from '../domain/session/session';

const traitSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  originalText: z.string(),
  implementationStatus: z.string(),
});

export const traitLibrary: readonly (SessionTrait & { implementationStatus: string })[] = z
  .array(traitSchema)
  .parse(traitsJson);

export function sessionTraits(): SessionTrait[] {
  return traitLibrary.map(({ id, name, type, originalText }) => ({ id, name, type, originalText }));
}
