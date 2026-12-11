/** Zahl mit passender Einzahl/Mehrzahl, z. B. plural(1, 'Lok', 'Loks') → „1 Lok“. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
