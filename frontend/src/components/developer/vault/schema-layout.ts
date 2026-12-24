import type { DatabaseCatalog, DatabaseTable } from "@/types/developer";

export const NODE_WIDTH = 286;
export const NODE_HEADER = 76;
export const KEY_ROW = 34;
export const NODE_FOOT = 8;

export type Point = { x: number; y: number };
export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
type KeyField = DatabaseCatalog["key_columns"][string][number] & {
  foreign: boolean;
};
type SchemaNode = {
  table: DatabaseTable;
  fields: KeyField[];
  height: number;
  links: number;
};
type SchemaEdge = {
  id: string;
  source: string;
  target: string;
  sourceRow: number;
  targetRow: number;
  lane: number;
};

export function sqliteIdentifier(name: string) {
  return name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

export function buildSchemaGraph(catalog: DatabaseCatalog) {
  const names = new Map(
    catalog.tables.map(({ name }) => [sqliteIdentifier(name), name]),
  );
  const outgoing = new Map<string, Set<string>>();
  const neighbors = new Map<string, Set<string>>();
  const linkCounts = new Map<string, number>();
  for (const key of catalog.foreign_keys) {
    const source = names.get(sqliteIdentifier(key.source_table));
    const target = names.get(sqliteIdentifier(key.target_table));
    if (source) {
      const fields = outgoing.get(source) ?? new Set<string>();
      for (const part of key.columns)
        fields.add(sqliteIdentifier(part.source_column));
      outgoing.set(source, fields);
    }
    for (const name of new Set([source, target])) {
      if (name) linkCounts.set(name, (linkCounts.get(name) ?? 0) + 1);
    }
    if (!source || !target || source === target) continue;
    for (const [name, other] of [
      [source, target],
      [target, source],
    ] as const) {
      const adjacent = neighbors.get(name) ?? new Set<string>();
      adjacent.add(other);
      neighbors.set(name, adjacent);
    }
  }

  const nodes = new Map<string, SchemaNode>(
    catalog.tables.map((table) => {
      const fields = (catalog.key_columns[table.name] ?? [])
        .map((field) => ({
          ...field,
          foreign:
            outgoing.get(table.name)?.has(sqliteIdentifier(field.name)) ??
            false,
        }))
        .sort(
          (a, b) =>
            Number(b.primary_key_position > 0) -
              Number(a.primary_key_position > 0) ||
            a.primary_key_position - b.primary_key_position ||
            Number(b.foreign) - Number(a.foreign),
        );
      return [
        table.name,
        {
          table,
          fields,
          height:
            NODE_HEADER + KEY_ROW * Math.max(1, fields.length) + NODE_FOOT,
          links: linkCounts.get(table.name) ?? 0,
        },
      ];
    }),
  );
  const lanes = new Map<string, number>();
  const directions = new Map<string, Set<string>>();
  const edges = catalog.foreign_keys.flatMap((key) => {
    const source = names.get(sqliteIdentifier(key.source_table));
    const target = names.get(sqliteIdentifier(key.target_table));
    if (!source || !target) return [];
    const targets = directions.get(source) ?? new Set<string>();
    targets.add(target);
    directions.set(source, targets);
    const sourceFields = nodes.get(source)?.fields ?? [];
    const targetFields = nodes.get(target)?.fields ?? [];
    const pair = JSON.stringify([source, target].sort());
    return key.columns.flatMap(({ source_column, target_column }, index) => {
      const sourceRow = sourceFields.findIndex(
        (field) =>
          sqliteIdentifier(field.name) === sqliteIdentifier(source_column),
      );
      const targetRow = targetFields.findIndex((field) =>
        target_column === null
          ? field.primary_key_position === index + 1
          : sqliteIdentifier(field.name) === sqliteIdentifier(target_column),
      );
      if (sourceRow < 0 || targetRow < 0) return [];
      const lane = lanes.get(pair) ?? 0;
      lanes.set(pair, lane + 1);
      return [
        {
          id: JSON.stringify([source, key.id, index]),
          source,
          target,
          sourceRow,
          targetRow,
          lane,
        },
      ];
    });
  });

  const ranked = [...nodes.keys()].sort(
    (a, b) =>
      (neighbors.get(b)?.size ?? 0) - (neighbors.get(a)?.size ?? 0) ||
      (linkCounts.get(b) ?? 0) - (linkCounts.get(a) ?? 0),
  );
  return { nodes, neighbors, directions, edges, home: ranked[0] ?? "" };
}

export type SchemaGraph = ReturnType<typeof buildSchemaGraph>;
export type Positions = ReadonlyMap<string, Point>;

function isClear(
  placed: { point: Point; height: number }[],
  point: Point,
  height: number,
) {
  return placed.every(
    (other) =>
      Math.abs(point.x - other.point.x) >= NODE_WIDTH + 62 ||
      Math.abs(point.y - other.point.y) >= (height + other.height) / 2 + 58,
  );
}

export function schemaBounds(
  graph: SchemaGraph,
  positions: Positions,
  names: Iterable<string> = positions.keys(),
): Bounds {
  const bounds = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };
  for (const name of names) {
    const point = positions.get(name);
    const node = graph.nodes.get(name);
    if (!point || !node) continue;
    bounds.left = Math.min(bounds.left, point.x - NODE_WIDTH / 2);
    bounds.right = Math.max(bounds.right, point.x + NODE_WIDTH / 2);
    bounds.top = Math.min(bounds.top, point.y - node.height / 2);
    bounds.bottom = Math.max(bounds.bottom, point.y + node.height / 2);
  }
  return Number.isFinite(bounds.left)
    ? bounds
    : { left: 0, top: 0, right: 0, bottom: 0 };
}

export function buildSchemaLayout(graph: SchemaGraph, focus: string) {
  const positions = new Map<string, Point>();
  const center = graph.nodes.get(focus);
  if (!center) return positions;

  const origin = { x: 0, y: 0 };
  const placed = [{ point: origin, height: center.height }];
  positions.set(focus, origin);
  const adjacent = [...(graph.neighbors.get(focus) ?? [])];
  const outgoing = graph.directions.get(focus);
  adjacent.sort(
    (a, b) => Number(!!outgoing?.has(b)) - Number(!!outgoing?.has(a)),
  );

  // Put direct references around the center, with outgoing links biased to the right.
  const angles = adjacent
    .map((_, index) => 0.24 + 2 * Math.PI * (index / adjacent.length))
    .sort((a, b) => Math.cos(b) - Math.cos(a));
  const [onlyNeighbor] = adjacent;
  if (adjacent.length === 1 && onlyNeighbor && !outgoing?.has(onlyNeighbor)) {
    angles[0] = Math.PI + 0.24;
  }
  const spread = Math.max(1, adjacent.length / 6);
  const radiusX = (NODE_WIDTH + 76) * spread;
  const radiusY = Math.max(228, center.height / 2 + 144) * spread;

  adjacent.forEach((name, index) => {
    const height = graph.nodes.get(name)?.height ?? 0;
    const angle = angles[index] ?? 0;
    let radius = 1;
    let point = { x: radiusX * Math.cos(angle), y: radiusY * Math.sin(angle) };
    while (!isClear(placed, point, height)) {
      radius += 0.15;
      point = {
        x: radiusX * radius * Math.cos(angle),
        y: radiusY * radius * Math.sin(angle),
      };
    }
    positions.set(name, point);
    placed.push({ point, height });
  });

  // Place the rest in the same space, preferring open spots near their connections.
  const remaining = [...graph.nodes.keys()].filter(
    (name) => !positions.has(name),
  );
  while (remaining.length) {
    const anchorsFor = (name: string) =>
      [...(graph.neighbors.get(name) ?? [])].flatMap((neighbor) => {
        const point = positions.get(neighbor);
        return point ? [point] : [];
      });
    remaining.sort((a, b) => anchorsFor(b).length - anchorsFor(a).length);
    const name = remaining.shift()!;
    const anchors = anchorsFor(name);
    const height = graph.nodes.get(name)?.height ?? 0;
    let best: Point | undefined;
    let bestScore = Infinity;
    for (let ring = 0; !best; ring++) {
      const radius = 1.42 + ring * 0.45;
      for (let step = 0; step < 24; step++) {
        const angle = (step * Math.PI) / 12 + ring * 0.19 + 0.11;
        const point = {
          x: Math.cos(angle) * radius * (NODE_WIDTH + 52),
          y: Math.sin(angle) * radius * Math.max(218, center.height / 2 + 100),
        };
        if (!isClear(placed, point, height)) continue;
        const distance = Math.hypot(point.x, point.y);
        const score = anchors.length
          ? distance * 0.35 +
            anchors.reduce(
              (sum, anchor) =>
                sum + Math.hypot(point.x - anchor.x, point.y - anchor.y),
              0,
            ) /
              anchors.length
          : distance;
        if (score < bestScore) {
          best = point;
          bestScore = score;
        }
      }
    }
    positions.set(name, best);
    placed.push({ point: best, height });
  }
  return positions;
}

type Side = -1 | 1;
type Route = { edge: SchemaEdge; from: Side; to: Side };

type Cubic = [Point, Point, Point, Point];

export function routeSchemaEdges(
  graph: SchemaGraph,
  positions: Positions,
): Route[] {
  const obstacles = [...graph.nodes].flatMap(([name, node]) => {
    const point = positions.get(name);
    return point ? [{ name, point, height: node.height }] : [];
  });

  return graph.edges.flatMap((edge) => {
    const source = positions.get(edge.source);
    const target = positions.get(edge.target);
    if (!source || !target) return [];
    const options: Route[] = [
      { edge, from: 1, to: 1 },
      { edge, from: -1, to: -1 },
    ];
    const dx = target.x - source.x;
    if (Math.abs(dx) > NODE_WIDTH + 32) {
      options.unshift({ edge, from: dx > 0 ? 1 : -1, to: dx > 0 ? -1 : 1 });
    }
    let best = options[0];
    let bestScore = Infinity;
    for (const option of options) {
      const wire = wireGeometry(option, graph, positions);
      if (!wire) continue;
      // Favor a short curve with room between the wire and other cards.
      let score = option.from === option.to ? 48 : 0;
      for (const [a, b, c, d] of wire.curves) {
        let previous = a;
        for (let step = 1; step <= 16; step++) {
          const t = step / 16;
          const u = 1 - t;
          const x =
            u ** 3 * a.x +
            3 * u ** 2 * t * b.x +
            3 * u * t ** 2 * c.x +
            t ** 3 * d.x;
          const y =
            u ** 3 * a.y +
            3 * u ** 2 * t * b.y +
            3 * u * t ** 2 * c.y +
            t ** 3 * d.y;
          const distance = Math.hypot(x - previous.x, y - previous.y);
          const blocked = obstacles.some(
            ({ name, point, height }) =>
              name !== edge.source &&
              name !== edge.target &&
              Math.abs(x - point.x) < NODE_WIDTH / 2 + 10 &&
              Math.abs(y - point.y) < height / 2 + 10,
          );
          score += distance * (blocked ? 9 : 1);
          previous = { x, y };
        }
      }
      if (score < bestScore) {
        best = option;
        bestScore = score;
      }
    }
    return best ? [best] : [];
  });
}

function wireGeometry(
  { edge, from, to }: Route,
  graph: SchemaGraph,
  positions: Positions,
) {
  const source = positions.get(edge.source);
  const target = positions.get(edge.target);
  const sourceNode = graph.nodes.get(edge.source);
  const targetNode = graph.nodes.get(edge.target);
  if (!source || !target || !sourceNode || !targetNode) return;
  const sx = source.x + from * (NODE_WIDTH / 2 - 1);
  const sy =
    source.y -
    sourceNode.height / 2 +
    NODE_HEADER +
    KEY_ROW * (edge.sourceRow + 0.5);
  const tx = target.x + to * (NODE_WIDTH / 2 - 1);
  const ty =
    target.y -
    targetNode.height / 2 +
    NODE_HEADER +
    KEY_ROW * (edge.targetRow + 0.5);
  const start = { x: sx, y: sy };
  const end = { x: tx + to * 5, y: ty };
  let curves: Cubic[];
  if (from === to) {
    const rail =
      (from === 1 ? Math.max(sx, tx) : Math.min(sx, tx)) +
      from * (50 + 13 * edge.lane);
    const middle = { x: rail, y: (sy + ty) / 2 };
    const bend = Math.min(26, Math.abs(ty - sy) / 4);
    const direction = ty >= sy ? 1 : -1;
    curves =
      sx === tx && sy === ty
        ? [[start, { x: rail, y: sy - 42 }, { x: rail, y: ty + 42 }, end]]
        : [
            [
              start,
              { x: rail - from * 20, y: sy },
              { x: rail, y: sy + direction * bend },
              middle,
            ],
            [
              middle,
              { x: rail, y: ty - direction * bend },
              { x: rail - from * 18, y: ty },
              end,
            ],
          ];
  } else {
    const pull = Math.min(124, Math.max(28, Math.abs(sx - tx) * 0.54));
    curves = [
      [
        start,
        { x: sx + from * pull, y: sy },
        { x: end.x + to * pull, y: ty },
        end,
      ],
    ];
  }
  return { curves, sx, sy, tx, ty };
}

export function schemaWire(
  route: Route,
  graph: SchemaGraph,
  positions: Positions,
) {
  const geometry = wireGeometry(route, graph, positions);
  if (!geometry) return;
  const { curves, sx, sy, tx, ty } = geometry;
  const segments = curves.map(
    ([, b, c, d]) => `C ${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`,
  );
  return { path: `M ${sx} ${sy} ${segments.join(" ")}`, sx, sy, tx, ty };
}
