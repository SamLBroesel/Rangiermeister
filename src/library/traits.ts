// Lokeigenschaften aus data/traits.json (docs/Lokeigenschaften.md). Neben dem Originaltext steht
// der gültige Regeltext (text); die ausführbaren Regeln liegen in domain/traits/traitRules.ts.
import { z } from 'zod';
import traitsJson from '../../data/traits.json';
import type { SessionTrait } from '../domain/session/session';

const traitSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  originalText: z.string(),
  text: z.string(),
  implementationStatus: z.string(),
});

export const traitLibrary: readonly (SessionTrait & {
  text: string;
  implementationStatus: string;
})[] = z.array(traitSchema).parse(traitsJson);

export function sessionTraits(): SessionTrait[] {
  return traitLibrary.map(({ id, name, type, originalText, text }) => ({
    id,
    name,
    type,
    originalText,
    text,
  }));
}
