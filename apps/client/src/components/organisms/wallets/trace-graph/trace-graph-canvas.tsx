import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { TraceNode, WalletTraceGraph } from '@repo/contracts';
import { t, type SupportedLanguage } from '@/i18n';
import { bandBadge, NEUTRAL_BAND, tierLabel } from '../vocabulary';
import {
  clipEdgeToCardBorders,
  layoutTraceGraph,
} from './trace-graph-layout';
import {
  edgeSentence,
  nodeSentence,
  selectionAnnouncement,
  traceDimming,
  type TraceGraphSelection,
} from './trace-graph-interaction';
import { TraceNodeIcon } from './trace-node-icon';

/** A bounded viewport keeps a depth-five graph from stretching the page. */
const CANVAS_VIEWPORT_HEIGHT = 560;
/** Extra margin around each foreignObject so focus rings and shadows never clip. */
const CARD_RING_BLEED = 8;

/** Enter and Space activate a control, matching native button behaviour. */
function activateOnKey(
  event: KeyboardEvent<HTMLElement | SVGGElement>,
  activate: () => void,
) {
  if (event.key !== 'Enter' && event.key !== ' ') return;

  event.preventDefault();
  activate();
}

function NodeCard({
  node,
  selected,
  dimmed,
  language,
  onSelect,
  onHover,
}: {
  node: TraceNode;
  selected: boolean;
  dimmed: boolean;
  language: SupportedLanguage;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const tier = node.labels[0];

  return (
    <button
      type="button"
      onClick={onSelect}
      onKeyDown={(event) => activateOnKey(event, onSelect)}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      aria-label={nodeSentence(node, language)}
      aria-pressed={selected}
      data-dimmed={dimmed ? 'true' : undefined}
      className={`flex h-full w-full flex-col items-start justify-center gap-0.5 rounded-xl border bg-background px-3 py-1.5 text-left outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-opacity ${node.band ? bandBadge[node.band] : NEUTRAL_BAND} ${
        node.subject
          ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background'
          : ''
      } ${selected ? 'shadow-md' : ''} ${dimmed ? 'opacity-30' : ''}`}
    >
      <span className="flex w-full items-center gap-1.5 text-[11px] font-semibold">
        <TraceNodeIcon kind={node.kind} className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{node.title ?? node.address}</span>
      </span>
      <span className="flex w-full items-center justify-between gap-1 text-[9px] uppercase tracking-wider opacity-70">
        <span className="truncate">{node.kind.replace('_', ' ')}</span>
        {node.badge ? (
          <span className="shrink-0 rounded-sm bg-foreground/10 px-1 font-semibold">
            {node.badge}
          </span>
        ) : null}
        {tier ? (
          <span className="shrink-0 font-semibold">
            {tierLabel(tier.tier, language)}
          </span>
        ) : null}
      </span>
      <span className="text-[9px] font-semibold uppercase tracking-wider">
        {node.subject
          ? t(language, (dictionary) => dictionary.traceGraph.subject)
          : `${t(language, (dictionary) => dictionary.traceGraph.hop)} ${node.hop}`}
      </span>
    </button>
  );
}

/**
 * The radial multi-hop canvas: the subject wallet sits in the middle and each
 * hop expands outward on concentric rings. Edges clip cleanly to card borders
 * so arrowheads stay visible, foreignObjects pad ring bleed so focus/subject
 * rings never clip, and the viewport auto-centers on the subject with pan/zoom.
 */
export function TraceGraphCanvas({
  graph,
  selected,
  onSelect,
  language,
}: {
  graph: WalletTraceGraph;
  selected: TraceGraphSelection | null;
  onSelect: (selection: TraceGraphSelection) => void;
  language: SupportedLanguage;
}) {
  const [zoom, setZoom] = useState(1);
  const [focusedEdgeId, setFocusedEdgeId] = useState<string | null>(null);
  const [hoveredAddress, setHoveredAddress] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const generatedId = useId().replace(/:/g, '');
  const markerId = `trace-arrow-${generatedId}`;
  const selectedMarkerId = `trace-arrow-selected-${generatedId}`;
  const instructionsId = `trace-instructions-${generatedId}`;

  const layout = useMemo(
    () => layoutTraceGraph(graph.nodes, graph.edges),
    [graph.nodes, graph.edges],
  );
  const positionByAddress = useMemo(
    () => new Map(layout.nodes.map((position) => [position.address, position])),
    [layout.nodes],
  );
  const nodeByAddress = useMemo(
    () => new Map(graph.nodes.map((node) => [node.address, node])),
    [graph.nodes],
  );

  const subjectAddress = graph.nodes.find((node) => node.subject)?.address ?? '';

  const centerViewportOnSubject = useCallback(
    (targetZoom: number) => {
      const container = viewportRef.current;
      if (!container) return;
      const targetLeft = layout.centerX * targetZoom - container.clientWidth / 2;
      const targetTop = layout.centerY * targetZoom - container.clientHeight / 2;
      container.scrollLeft = Math.max(0, targetLeft);
      container.scrollTop = Math.max(0, targetTop);
    },
    [layout.centerX, layout.centerY],
  );

  // Center the scrollable viewport on the main wallet whenever the traced graph changes.
  useEffect(() => {
    centerViewportOnSubject(zoom);
  }, [subjectAddress, layout.width, layout.height, centerViewportOnSubject]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hovering a node keeps the node and its immediate neighbours bright and
  // dims the rest, so one thread can be followed through a dense graph. The
  // rule itself lives in the interaction module; the canvas only renders it.
  const dimming = useMemo(
    () => traceDimming(graph, hoveredAddress),
    [graph, hoveredAddress],
  );

  const zoomBy = (step: number) => {
    setZoom((current) => {
      const next = Math.min(2, Math.max(0.3, Math.round((current + step) * 10) / 10));
      requestAnimationFrame(() => centerViewportOnSubject(next));
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    requestAnimationFrame(() => centerViewportOnSubject(1));
  };

  const handleViewportPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | SVGElement | null;
    if (target?.closest('button, [role="button"]')) return;
    const container = viewportRef.current;
    if (!container) return;

    panStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
    };
    setPanning(true);
    container.setPointerCapture?.(event.pointerId);
  };

  const handleViewportPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    const container = viewportRef.current;
    if (!pan || !container) return;
    container.scrollLeft = pan.scrollLeft - (event.clientX - pan.startX);
    container.scrollTop = pan.scrollTop - (event.clientY - pan.startY);
  };

  const handleViewportPointerUp = () => {
    panStateRef.current = null;
    setPanning(false);
  };

  return (
    <div className="mt-4">
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          aria-label={t(language, (dictionary) => dictionary.traceGraph.zoomOut)}
          onClick={() => zoomBy(-0.2)}
          className="rounded-md border p-1 text-muted-foreground hover:text-foreground"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="w-9 text-center text-[10px] tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label={t(language, (dictionary) => dictionary.traceGraph.zoomIn)}
          onClick={() => zoomBy(0.2)}
          className="rounded-md border p-1 text-muted-foreground hover:text-foreground"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label={t(
            language,
            (dictionary) => dictionary.traceGraph.resetZoom,
          )}
          onClick={resetView}
          className="rounded-md border p-1 text-muted-foreground hover:text-foreground"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <p id={instructionsId} className="sr-only">
        {t(language, (dictionary) => dictionary.traceGraph.a11y.instructions)}
      </p>

      <div
        ref={viewportRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        className={`mt-2 overflow-auto rounded-xl border bg-muted/10 ${
          panning ? 'cursor-grabbing select-none' : 'cursor-grab'
        }`}
        style={{ maxHeight: CANVAS_VIEWPORT_HEIGHT }}
      >
        <svg
          role="group"
          aria-label={t(
            language,
            (dictionary) => dictionary.traceGraph.graphLabel,
          )}
          aria-describedby={instructionsId}
          width={layout.width * zoom}
          height={layout.height * zoom}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="mx-auto block max-w-none"
        >
          <defs>
            <marker
              id={markerId}
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L0,8 L8,4 z" className="fill-muted-foreground/70" />
            </marker>
            <marker
              id={selectedMarkerId}
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L0,8 L8,4 z" className="fill-foreground" />
            </marker>
          </defs>

          {/* Concentric hop guide rings radiating outward from the center subject */}
          <g aria-hidden="true">
            {layout.rings.map((ring) => (
              <g key={ring.hop}>
                <circle
                  cx={layout.centerX}
                  cy={layout.centerY}
                  r={ring.radius}
                  className="fill-none stroke-border/60"
                  strokeWidth={1}
                  strokeDasharray="4 6"
                />
                <text
                  x={layout.centerX}
                  y={layout.centerY - ring.radius - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground/70 text-[10px] font-medium uppercase tracking-wider"
                >
                  {`${t(language, (dictionary) => dictionary.traceGraph.hop)} ${ring.hop}`}
                </text>
              </g>
            ))}
          </g>

          {graph.edges.map((edge) => {
            const from = positionByAddress.get(edge.from);
            const to = positionByAddress.get(edge.to);
            if (!from || !to) return null;

            const isSelected =
              selected?.kind === 'edge' && selected.id === edge.id;
            const isFocused = focusedEdgeId === edge.id;
            const dimmed = dimming.isEdgeDimmed(edge);
            const label = edgeSentence(edge, language);
            const { x1, y1, x2, y2 } = clipEdgeToCardBorders(from, to);

            return (
              <g
                key={edge.id}
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={isSelected}
                data-focused={isFocused ? 'true' : undefined}
                onClick={() => onSelect({ kind: 'edge', id: edge.id })}
                onKeyDown={(event) =>
                  activateOnKey(event, () =>
                    onSelect({ kind: 'edge', id: edge.id }),
                  )
                }
                onFocus={() => setFocusedEdgeId(edge.id)}
                onBlur={() => setFocusedEdgeId(null)}
                data-dimmed={dimmed ? 'true' : undefined}
                className={`cursor-pointer outline-none transition-opacity ${dimmed ? 'opacity-20' : ''}`}
              >
                <title>{label}</title>
                {/* Focus is drawn as a halo, since SVG groups have no outline. */}
                {isFocused ? (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    strokeWidth={isSelected ? 10 : 8}
                    strokeLinecap="round"
                    className="stroke-foreground/40"
                  />
                ) : null}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  strokeWidth={isSelected ? 3 : 1.75}
                  strokeDasharray={edge.direction === 'inbound' ? '6 4' : undefined}
                  markerEnd={`url(#${isSelected ? selectedMarkerId : markerId})`}
                  strokeLinecap="round"
                  className={
                    isSelected
                      ? 'stroke-foreground'
                      : 'stroke-muted-foreground/55'
                  }
                />
                {/* The visible line is too thin to click comfortably. */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  strokeWidth={14}
                  className="stroke-transparent"
                />
              </g>
            );
          })}

          {layout.nodes.map((position) => {
            const node = nodeByAddress.get(position.address);
            if (!node) return null;

            return (
              <foreignObject
                key={node.address}
                x={position.x - CARD_RING_BLEED}
                y={position.y - CARD_RING_BLEED}
                width={position.width + CARD_RING_BLEED * 2}
                height={position.height + CARD_RING_BLEED * 2}
                overflow="visible"
              >
                <div
                  className="h-full w-full"
                  style={{ padding: CARD_RING_BLEED }}
                >
                  <NodeCard
                    node={node}
                    selected={
                      selected?.kind === 'node' &&
                      selected.address === node.address
                    }
                    dimmed={dimming.isNodeDimmed(node.address)}
                    language={language}
                    onSelect={() =>
                      onSelect({ kind: 'node', address: node.address })
                    }
                    onHover={(hovered) =>
                      setHoveredAddress(hovered ? node.address : null)
                    }
                  />
                </div>
              </foreignObject>
            );
          })}
        </svg>
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[10px] text-muted-foreground">
        <span>
          {t(language, (dictionary) => dictionary.traceGraph.outbound)} ·{' '}
          {t(language, (dictionary) => dictionary.traceGraph.legendSolid)}
        </span>
        <span>
          {t(language, (dictionary) => dictionary.traceGraph.inbound)} ·{' '}
          {t(language, (dictionary) => dictionary.traceGraph.legendDashed)}
        </span>
      </p>

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {selectionAnnouncement(graph, selected, language)}
      </p>
    </div>
  );
}
