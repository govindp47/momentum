import {
  Crosshair,
  Database,
  KeyRound,
  Link2,
  Maximize,
  Minus,
  Plus,
  Table2,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  buildSchemaLayout,
  KEY_ROW,
  NODE_HEADER,
  NODE_WIDTH,
  routeSchemaEdges,
  schemaBounds,
  schemaWire,
  type Point,
  type Positions,
  type SchemaGraph,
} from "./schema-layout";
import "./schema-map.css";

type Camera = Point & { zoom: number };
type Size = { width: number; height: number };

const INITIAL_CAMERA = { x: 0, y: 0, zoom: 1 };
const ZOOM_MAX = 2.1;

function centerCamera(
  point: Point,
  zoom: number,
  { width, height }: Size,
): Camera {
  return {
    x: width / 2 - point.x * zoom,
    y: height / 2 - point.y * zoom,
    zoom,
  };
}

function interpolate(start: Point, end: Point, progress: number): Point {
  return {
    x: start.x + (end.x - start.x) * progress,
    y: start.y + (end.y - start.y) * progress,
  };
}

function animate(
  frame: React.RefObject<number>,
  update: (progress: number) => void,
  duration: number,
) {
  cancelAnimationFrame(frame.current);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update(1);
    return;
  }
  const start = performance.now();
  function tick(now: number) {
    const progress = Math.min(1, (now - start) / duration);
    update(1 - (1 - progress) ** 3);
    if (progress < 1) frame.current = requestAnimationFrame(tick);
  }
  frame.current = requestAnimationFrame(tick);
}

const SchemaScene = memo(function SchemaScene({
  graph,
  positions,
  routes,
  selected,
  adjacent,
  overview,
  onSelect,
  onReveal,
}: {
  graph: SchemaGraph;
  positions: Positions;
  routes: ReturnType<typeof routeSchemaEdges>;
  selected: string;
  adjacent: ReadonlySet<string>;
  overview: boolean;
  onSelect: (name: string) => void;
  onReveal: (element: HTMLButtonElement, point: Point) => void;
}) {
  const marker = useId();
  const wires = routes
    .flatMap((route) => {
      const wire = schemaWire(route, graph, positions);
      if (!wire) return [];
      const { edge } = route;
      const kind = overview
        ? "context"
        : edge.source === selected
          ? "outgoing"
          : edge.target === selected
            ? "incoming"
            : "context";
      return [{ ...wire, id: edge.id, kind }];
    })
    .sort(
      (a, b) => Number(b.kind === "context") - Number(a.kind === "context"),
    );

  return (
    <>
      <svg aria-hidden="true" className="schema-wires">
        <defs>
          {["context", "incoming", "outgoing"].map((kind) => (
            <marker
              key={kind}
              id={`${marker}-${kind}`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="5"
              markerHeight="5"
              orient="auto"
            >
              <path
                d="m 1,1 5,3 -5,3"
                className={`schema-wire schema-wire--${kind}`}
              />
            </marker>
          ))}
        </defs>
        {wires.map(({ id, kind, path }) => (
          <path
            key={id}
            d={path}
            className={`schema-wire schema-wire--${kind}`}
            markerEnd={`url(#${marker}-${kind})`}
          />
        ))}
      </svg>
      {[...graph.nodes].map(([name, node]) => {
        const point = positions.get(name);
        if (!point) return null;
        const active = name === selected;
        return (
          <button
            key={name}
            type="button"
            aria-label={`Inspect ${name}`}
            aria-pressed={active}
            className="schema-node"
            data-related={active || adjacent.has(name) || overview}
            style={{
              width: NODE_WIDTH,
              height: node.height,
              transform: `translate3d(${point.x - NODE_WIDTH / 2}px, ${point.y - node.height / 2}px, 0)`,
            }}
            onFocus={(event) => onReveal(event.currentTarget, point)}
            onClick={() => onSelect(name)}
          >
            <span
              className="schema-node-header"
              style={{ height: NODE_HEADER }}
            >
              <span className="schema-node-icon">
                <Database aria-hidden="true" size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="schema-node-name">{name}</span>
                <span className="schema-node-meta">
                  <span>
                    <Table2 size={11} aria-hidden="true" />{" "}
                    {node.table.column_count} columns
                  </span>
                  <span>
                    <Link2 size={12} aria-hidden="true" /> {node.links}{" "}
                    {node.links === 1 ? "link" : "links"}
                  </span>
                </span>
              </span>
              {active && (
                <Crosshair
                  aria-hidden="true"
                  className="schema-node-focus"
                  size={15}
                />
              )}
            </span>
            {node.fields.length ? (
              node.fields.map((field) => (
                <span
                  key={field.name}
                  className="schema-field"
                  style={{ height: KEY_ROW }}
                >
                  <span className="schema-field-badges">
                    {field.primary_key_position > 0 && (
                      <abbr className="schema-pk" aria-label="Primary key">
                        PK
                      </abbr>
                    )}
                    {field.foreign && (
                      <abbr className="schema-fk" aria-label="Foreign key">
                        FK
                      </abbr>
                    )}
                    {!field.primary_key_position && !field.foreign && (
                      <abbr
                        className="schema-ref"
                        aria-label="Referenced field"
                      >
                        REF
                      </abbr>
                    )}
                  </span>
                  <span className="schema-field-name">{field.name}</span>
                  <span className="schema-field-type">
                    {field.declared_type || "Untyped"}
                  </span>
                </span>
              ))
            ) : (
              <span
                className="schema-field schema-keyless"
                style={{ height: KEY_ROW }}
              >
                No declared keys
              </span>
            )}
          </button>
        );
      })}
      <svg aria-hidden="true" className="schema-wires schema-ports">
        {wires.map(({ id, kind, sx, sy, tx, ty }) => (
          <g key={id} className={`schema-port schema-port--${kind}`}>
            <circle cx={sx} cy={sy} r={3.25} className="schema-port-source" />
            <circle cx={tx} cy={ty} r={3.25} />
          </g>
        ))}
      </svg>
    </>
  );
});

function SchemaOverview({
  graph,
  positions,
  bounds,
  camera,
  size,
  selected,
}: {
  graph: SchemaGraph;
  positions: Positions;
  bounds: ReturnType<typeof schemaBounds>;
  camera: Camera;
  size: Size;
  selected: string;
}) {
  const padding = 65;
  return (
    <div className="schema-overview" aria-hidden="true">
      <span>Overview</span>
      <svg
        viewBox={`${bounds.left - padding} ${bounds.top - padding} ${bounds.right - bounds.left + 2 * padding} ${bounds.bottom - bounds.top + 2 * padding}`}
      >
        {[...positions].map(([name, point]) => {
          const height = graph.nodes.get(name)?.height ?? 0;
          return (
            <rect
              key={name}
              x={point.x - NODE_WIDTH / 2}
              y={point.y - height / 2}
              width={NODE_WIDTH}
              height={height}
              rx={14}
              className={
                name === selected
                  ? "schema-overview-active"
                  : "schema-overview-node"
              }
            />
          );
        })}
        <rect
          x={-camera.x / camera.zoom}
          y={-camera.y / camera.zoom}
          width={size.width / camera.zoom}
          height={size.height / camera.zoom}
          rx={16}
          className="schema-overview-camera"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export function SchemaCanvas({
  graph,
  selected,
  focusRevision,
  onSelect,
}: {
  graph: SchemaGraph;
  selected: string;
  focusRevision: number;
  onSelect: (name: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const layout = useMemo(
    () => buildSchemaLayout(graph, selected),
    [graph, selected],
  );
  const bounds = useMemo(() => schemaBounds(graph, layout), [graph, layout]);
  const routes = useMemo(
    () => routeSchemaEdges(graph, layout),
    [graph, layout],
  );
  const adjacent = useMemo(
    () => graph.neighbors.get(selected) ?? new Set<string>(),
    [graph, selected],
  );
  const focusBounds = useMemo(
    () => schemaBounds(graph, layout, [selected, ...adjacent]),
    [graph, layout, selected, adjacent],
  );

  const cameraRef = useRef(INITIAL_CAMERA);
  const positionsRef = useRef<Positions>(layout);
  const cameraFrame = useRef(0);
  const sizeRef = useRef<Size>({ width: 0, height: 0 });
  const [size, setSize] = useState(sizeRef.current);
  const [camera, setCamera] = useState(cameraRef.current);
  const [positions, setPositions] = useState(positionsRef.current);
  const [overviewRevision, setOverviewRevision] = useState<number | null>(null);
  const overview = overviewRevision === focusRevision;
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const pointerOrigin = useRef<Point | null>(null);
  const moved = useRef(false);

  const placeCamera = useCallback((next: Camera) => {
    cameraRef.current = next;
    setCamera(next);
  }, []);

  const zoomAt = useCallback(
    (ratio: number, anchor: Point) => {
      cancelAnimationFrame(cameraFrame.current);
      const current = cameraRef.current;
      const { width, height } = sizeRef.current;
      const floor = Math.min(
        0.25,
        Math.max(1, width - 64) / Math.max(1, bounds.right - bounds.left),
        Math.max(1, height - 64) / Math.max(1, bounds.bottom - bounds.top),
      );
      const zoom = Math.max(floor, Math.min(ZOOM_MAX, current.zoom * ratio));
      if (zoom === current.zoom) return;
      placeCamera({
        zoom,
        x: anchor.x - ((anchor.x - current.x) * zoom) / current.zoom,
        y: anchor.y - ((anchor.y - current.y) * zoom) / current.zoom,
      });
    },
    [bounds, placeCamera],
  );

  const moveCamera = useCallback(
    (next: Camera) => {
      const start = cameraRef.current;
      animate(
        cameraFrame,
        (progress) =>
          placeCamera({
            ...interpolate(start, next, progress),
            zoom: start.zoom + (next.zoom - start.zoom) * progress,
          }),
        490,
      );
    },
    [placeCamera],
  );

  const focusCamera = useCallback(
    (animateView: boolean) => {
      const { width, height } = sizeRef.current;
      if (!width || !height) return;
      const spanX = 2 * Math.max(-focusBounds.left, focusBounds.right);
      const spanY = 2 * Math.max(-focusBounds.top, focusBounds.bottom);
      const readableZoom = Math.min(1, (width - 26) / NODE_WIDTH);
      const zoom = Math.min(
        readableZoom,
        Math.max(0.84, Math.min((width - 58) / spanX, (height - 74) / spanY)),
      );
      const next = centerCamera({ x: 0, y: 0 }, zoom, sizeRef.current);
      if (animateView) moveCamera(next);
      else placeCamera(next);
    },
    [focusBounds, moveCamera, placeCamera],
  );

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const next = { width: element.clientWidth, height: element.clientHeight };
      if (!next.width || !next.height) return;
      const before = sizeRef.current;
      if (next.width === before.width && next.height === before.height) return;
      sizeRef.current = next;
      setSize(next);
      if (!before.width) {
        focusCamera(false);
      } else {
        cancelAnimationFrame(cameraFrame.current);
        const current = cameraRef.current;
        placeCamera({
          ...current,
          x: current.x + (next.width - before.width) / 2,
          y: current.y + (next.height - before.height) / 2,
        });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [focusCamera, placeCamera]);

  useEffect(() => {
    const start = positionsRef.current;
    if (start === layout) return;
    const frame = { current: 0 };
    animate(
      frame,
      (progress) => {
        const next =
          progress === 1
            ? layout
            : new Map(
                [...layout].map(([name, point]) => [
                  name,
                  interpolate(start.get(name) ?? point, point, progress),
                ]),
              );
        positionsRef.current = next;
        setPositions(next);
      },
      540,
    );
    return () => cancelAnimationFrame(frame.current);
  }, [layout]);

  useEffect(() => {
    if (!focusRevision) return;
    focusCamera(true);
  }, [focusRevision, focusCamera]);

  useEffect(() => () => cancelAnimationFrame(cameraFrame.current), []);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!element || !event.deltaY) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const scale =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const delta = Math.max(-135, Math.min(135, event.deltaY * scale));
      zoomAt(Math.exp(-delta * 0.0025), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  function fitAll() {
    const { width, height } = sizeRef.current;
    if (!width || !height) return;
    const zoom = Math.min(
      1,
      (width - 64) / (bounds.right - bounds.left),
      (height - 64) / (bounds.bottom - bounds.top),
    );
    setOverviewRevision(focusRevision);
    moveCamera(
      centerCamera(
        {
          x: (bounds.right + bounds.left) / 2,
          y: (bounds.bottom + bounds.top) / 2,
        },
        zoom,
        sizeRef.current,
      ),
    );
  }

  function zoomBy(ratio: number) {
    const { width, height } = sizeRef.current;
    zoomAt(ratio, { x: width / 2, y: height / 2 });
  }

  function pan(x: number, y: number) {
    cancelAnimationFrame(cameraFrame.current);
    const current = cameraRef.current;
    placeCamera({ ...current, x: current.x + x, y: current.y + y });
  }

  function startPointer(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.size) moved.current = false;
    if (
      event.button !== 0 ||
      (event.pointerType !== "touch" &&
        event.target instanceof Element &&
        event.target.closest("button"))
    )
      return;
    const point = { x: event.clientX, y: event.clientY };
    if (!pointers.current.size) pointerOrigin.current = point;
    if (pointers.current.size < 2) pointers.current.set(event.pointerId, point);
    if (event.pointerType !== "touch")
      event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePointer(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, next);
    if (pointers.current.size === 2) {
      const other = [...pointers.current].find(
        ([id]) => id !== event.pointerId,
      )?.[1];
      if (!other) return;
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      const rect = event.currentTarget.getBoundingClientRect();
      moved.current = true;
      pan((next.x - previous.x) / 2, (next.y - previous.y) / 2);
      if (before > 0) {
        zoomAt(after / before, {
          x: (next.x + other.x) / 2 - rect.left,
          y: (next.y + other.y) / 2 - rect.top,
        });
      }
      return;
    }
    const origin = pointerOrigin.current ?? previous;
    if (!moved.current && Math.hypot(next.x - origin.x, next.y - origin.y) < 5)
      return;
    if (!moved.current) {
      event.currentTarget.setPointerCapture(event.pointerId);
      moved.current = true;
      setDragging(true);
    }
    pan(next.x - previous.x, next.y - previous.y);
  }

  function endPointer(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (!pointers.current.size) setDragging(false);
  }

  const reveal = useCallback(
    (button: HTMLButtonElement, point: Point) => {
      const element = viewport.current;
      if (!element || !button.matches(":focus-visible")) return;
      const card = button.getBoundingClientRect();
      const view = element.getBoundingClientRect();
      if (
        card.left >= view.left &&
        card.right <= view.right &&
        card.top >= view.top &&
        card.bottom <= view.bottom
      )
        return;
      moveCamera(centerCamera(point, cameraRef.current.zoom, sizeRef.current));
    },
    [moveCamera],
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.target !== event.currentTarget ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    )
      return;
    switch (event.key) {
      case "ArrowLeft":
        pan(72, 0);
        break;
      case "ArrowRight":
        pan(-72, 0);
        break;
      case "ArrowUp":
        pan(0, 72);
        break;
      case "ArrowDown":
        pan(0, -72);
        break;
      case "+":
      case "=":
        zoomBy(1.22);
        break;
      case "-":
        zoomBy(1 / 1.22);
        break;
      case "Home":
        fitAll();
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div className="schema-stage">
      <div
        ref={viewport}
        role="region"
        aria-label="Database relationship map"
        aria-describedby="vault-map-help"
        tabIndex={0}
        className={cn(
          "schema-viewport",
          dragging && "schema-viewport-dragging",
        )}
        onKeyDown={onKeyDown}
        onPointerDown={startPointer}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) endPointer(event);
        }}
        onClickCapture={(event) => {
          if (moved.current && event.detail > 0) event.stopPropagation();
        }}
      >
        <div
          className="schema-grid"
          aria-hidden="true"
          style={{
            backgroundSize: `${26 * camera.zoom}px ${26 * camera.zoom}px`,
            backgroundPosition: `${camera.x}px ${camera.y}px`,
          }}
        />
        <div className="schema-axis" aria-hidden="true" />
        <div
          className="schema-world"
          style={{
            visibility: size.width ? "visible" : "hidden",
            transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          }}
        >
          <SchemaScene
            graph={graph}
            positions={positions}
            routes={routes}
            selected={selected}
            adjacent={adjacent}
            overview={overview}
            onSelect={onSelect}
            onReveal={reveal}
          />
        </div>
      </div>
      <SchemaOverview
        graph={graph}
        positions={positions}
        bounds={bounds}
        camera={camera}
        size={size}
        selected={selected}
      />
      <div aria-label="Map controls" role="group" className="schema-controls">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom out"
          onClick={() => zoomBy(1 / 1.22)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <span className="schema-zoom" aria-label="Zoom level">
          {Math.round(camera.zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom in"
          onClick={() => zoomBy(1.22)}
        >
          <Plus aria-hidden="true" />
        </Button>
        <span aria-hidden="true" className="schema-control-divider" />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Fit all tables"
          onClick={fitAll}
        >
          <Maximize aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Center selected table"
          onClick={() => {
            setOverviewRevision(null);
            focusCamera(true);
          }}
        >
          <Crosshair aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
