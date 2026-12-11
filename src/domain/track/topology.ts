// Ableitung des Gleisgraphen aus Geometrie und Verbindungen (docs/Machbarkeitspruefung.md):
// Knoten an Anschlüssen (verbundene Anschlüsse teilen sich einen Knoten), Kanten je Fahrweg eines
// Gleisstücks mit Länge und erforderlicher Weichenstellung. Rein und deterministisch; der spätere
// Solver arbeitet nur auf diesem Graphen und nur nach Freigabe der Anlage.
import { portKey, type LayoutContent, type PortRef } from './layout';
import { catalogItemOf, piecePorts } from './placement';
import { isSwitchType, type TrackSystem } from './catalog';

export type NodeKind = 'junction' | 'open' | 'bufferEnd';

export interface GraphNode {
  id: string;
  kind: NodeKind;
  ports: PortRef[];
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  pieceId: string;
  fromNode: string;
  toNode: string;
  fromPort: string;
  toPort: string;
  lengthMm: number;
  clearanceMm: number;
  /** Erforderliche Weichenstellung, null bei Gleisen ohne Stellung. */
  requiredState: string | null;
  bidirectional: boolean;
}

export interface SwitchInfo {
  pieceId: string;
  articleNumber: string;
  states: string[];
}

export interface Topology {
  nodes: GraphNode[];
  edges: GraphEdge[];
  switches: SwitchInfo[];
  /** Zusammenhängende Teilgraphen als Listen von Stück-IDs. */
  components: string[][];
}

export function buildTopology(content: LayoutContent, system: TrackSystem): Topology {
  const nodeOfPort = new Map<string, GraphNode>();
  const nodes: GraphNode[] = [];
  const worldPorts = new Map(
    content.pieces
      .flatMap((piece) => piecePorts(piece, system))
      .map((port) => [portKey(port.ref), port]),
  );

  for (const { a, b } of content.connections) {
    const portA = worldPorts.get(portKey(a));
    const portB = worldPorts.get(portKey(b));
    if (!portA || !portB || nodeOfPort.has(portKey(a)) || nodeOfPort.has(portKey(b))) continue;
    const node: GraphNode = {
      id: `N${nodes.length + 1}`,
      kind: 'junction',
      ports: [a, b],
      x: (portA.x + portB.x) / 2,
      y: (portA.y + portB.y) / 2,
    };
    nodes.push(node);
    nodeOfPort.set(portKey(a), node);
    nodeOfPort.set(portKey(b), node);
  }
  for (const port of worldPorts.values()) {
    if (nodeOfPort.has(portKey(port.ref))) continue;
    const node: GraphNode = {
      id: `N${nodes.length + 1}`,
      kind: port.connectable ? 'open' : 'bufferEnd',
      ports: [port.ref],
      x: port.x,
      y: port.y,
    };
    nodes.push(node);
    nodeOfPort.set(portKey(port.ref), node);
  }

  const edges: GraphEdge[] = [];
  const switches: SwitchInfo[] = [];
  for (const piece of content.pieces) {
    const item = catalogItemOf(piece, system);
    if (!item || piece.derivedPorts) continue;
    for (const route of item.routes) {
      const from = nodeOfPort.get(portKey({ pieceId: piece.id, portId: route.fromPort }));
      const to = nodeOfPort.get(portKey({ pieceId: piece.id, portId: route.toPort }));
      if (!from || !to) continue;
      edges.push({
        id: `${piece.id}:${route.fromPort}-${route.toPort}`,
        pieceId: piece.id,
        fromNode: from.id,
        toNode: to.id,
        fromPort: route.fromPort,
        toPort: route.toPort,
        lengthMm: route.lengthMm,
        clearanceMm: piece.clearanceMm,
        requiredState: route.requiredState,
        bidirectional: route.bidirectional !== false,
      });
    }
    if (isSwitchType(item.type)) {
      const states = [
        ...new Set(
          item.routes
            .map((route) => route.requiredState)
            .filter((state): state is string => state !== null),
        ),
      ];
      switches.push({ pieceId: piece.id, articleNumber: item.articleNumber, states });
    }
  }

  return { nodes, edges, switches, components: connectedComponents(content) };
}

export function connectedComponents(content: LayoutContent): string[][] {
  const parent = new Map(content.pieces.map((piece) => [piece.id, piece.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) ?? root;
    parent.set(id, root);
    return root;
  };
  for (const { a, b } of content.connections) {
    if (!parent.has(a.pieceId) || !parent.has(b.pieceId)) continue;
    parent.set(find(a.pieceId), find(b.pieceId));
  }
  const groups = new Map<string, string[]>();
  for (const piece of content.pieces) {
    const root = find(piece.id);
    groups.set(root, [...(groups.get(root) ?? []), piece.id]);
  }
  return [...groups.values()];
}
