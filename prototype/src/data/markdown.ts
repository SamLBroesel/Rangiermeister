/**
 * Liest aus docs/Lokeigenschaften.md je Überschrift „## Name (Typ)“ den Absatz
 * „**Digitale Umsetzung (Entwurf):** …“. So bleibt das Fachdokument die einzige Quelle.
 */
export function parseTraitDrafts(markdown: string): Map<string, string> {
  const drafts = new Map<string, string>();
  const sections = markdown.split(/^## /m).slice(1);
  for (const section of sections) {
    const [headingLine = '', ...rest] = section.split('\n');
    const name = headingLine.replace(/\s*\((Positiv|Negativ)\)\s*$/, '').trim();
    const draft = rest
      .join('\n')
      .match(/\*\*Digitale Umsetzung \(Entwurf\):\*\*\s*(.+)/)?.[1]
      ?.trim();
    if (name && draft) drafts.set(name, draft);
  }
  return drafts;
}

/** Liest die erste Markdown-Tabelle als Zeilen (ohne Kopf- und Trennzeile). */
export function parseFirstTable(markdown: string): string[][] {
  const lines = markdown.split('\n').filter((line) => line.trim().startsWith('|'));
  return lines.slice(2).map((line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim()),
  );
}

/** Liest aus docs/Spielregeln.md im Abschnitt „## Modi“ die Einträge „Name: Beschreibung.“ */
export function parseModes(markdown: string): { name: string; description: string }[] {
  const section = markdown.split(/^## Modi\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const result: { name: string; description: string }[] = [];
  const pattern =
    /(Solo|Abwechselnd|Kooperativ|Frei|Szenario|Kampagne): (.+?)\.(?=\s+[A-ZÄÖÜ]|\s*$)/gs;
  for (const match of section.matchAll(pattern)) {
    result.push({ name: match[1] ?? '', description: (match[2] ?? '').trim() });
  }
  return result;
}
