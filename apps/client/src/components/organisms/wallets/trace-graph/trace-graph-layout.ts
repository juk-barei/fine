import type { TraceEdge, TraceNode } from '@repo/contracts';

/** Space reserved around and between node cards. */
const MARGIN = 48;
const CARD_CLEARANCE = 18;
const MIN_FIRST_RING_RADIUS = 235;
const MIN_RING_STEP = 205;

export const NODE_WIDTH = 168;
export const NODE_HEIGHT = 68;

export type TraceNodePosition = {
  address: string;
  hop: number;
  volumeUsdt: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Polar angle in radians around `(centerX, centerY)` for hop >= 1 (0 for subject). */
  angle: number;
  /** Euclidean distance from `(centerX, centerY)` (0 for subject). */
  radius: number;
};

export type TraceRingGuide = {
  hop: number;
  radius: number;
};

export type TraceGraphLayout = {
  nodes: TraceNodePosition[];
  rings: TraceRingGuide[];
  centerX: number;
  centerY: number;
  width: number;
  height: number;
};

function compareNodes(left: TraceNode, right: TraceNode): number {
  return (
    left.hop - right.hop ||
    right.volumeUsdt - left.volumeUsdt ||
    (left.address < right.address ? -1 : left.address > right.address ? 1 : 0)
  );
}

/** True when any two axis-aligned cards placed at `angles` on circle `radius` collide. */
function ringHasCollision(radius: number, angles: readonly number[]): boolean {
  if (angles.length <= 1) return false;
  const minDx = NODE_WIDTH + CARD_CLEARANCE;
  const minDy = NODE_HEIGHT + CARD_CLEARANCE;

  for (let i = 0; i < angles.length; i += 1) {
    const a1 = angles[i];
    const x1 = radius * Math.cos(a1);
    const y1 = radius * Math.sin(a1);
    // Check adjacent neighbours and wrap-around (and 2-away for dense rings).
    const checks = Math.min(angles.length - 1, 3);
    for (let offset = 1; offset <= checks; offset += 1) {
      const a2 = angles[(i + offset) % angles.length];
      const x2 = radius * Math.cos(a2);
      const y2 = radius * Math.sin(a2);
      if (Math.abs(x1 - x2) < minDx && Math.abs(y1 - y2) < minDy) {
        return true;
      }
    }
  }
  return false;
}

/** Smallest radius >= `minRadius` where all `count` cards sit cleanly without overlapping. */
function computeSafeRingRadius(minRadius: number, angles: readonly number[]): number {
  if (angles.length <= 1) return minRadius;
  let radius = minRadius;
  while (ringHasCollision(radius, angles)) {
    radius += 24;
  }
  return radius;
}

/**
 * Circular mean of parent angles so a child in hop `h` radiates outward near
 * the spoke of its parent(s) in hop `h - 1`.
 */
function meanAngle(angles: readonly number[]): number {
  let sumCos = 0;
  let sumSin = 0;
  for (const angle of angles) {
    sumCos += Math.cos(angle);
    sumSin += Math.sin(angle);
  }
  const raw = Math.atan2(sumSin, sumCos);
  // Normalize to [-PI/2, 3*PI/2) so ordering starts clockwise from 12 o'clock.
  return raw < -Math.PI / 2 ? raw + 2 * Math.PI : raw;
}

/**
 * Radial outward-from-center layout:
 * - Hop 0 (the subject wallet) sits at the exact center `(centerX, centerY)`.
 * - Each subsequent hop `h >= 1` forms a concentric ring radiating outward.
 * - When `edges` are supplied, nodes in hop `h >= 2` are ordered by their
 *   parent's angular sector so branches expand outward cleanly instead of
 *   crisscrossing across the center.
 * - Pure & deterministic: the same nodes and edges always produce identical
 *   positions regardless of arrival order, with guaranteed zero card overlap.
 */
export function layoutTraceGraph(
  nodes: readonly TraceNode[],
  edges: readonly TraceEdge[] = [],
): TraceGraphLayout {
  const ordered = [...nodes].sort(compareNodes);
  const byHop = new Map<number, TraceNode[]>();

  for (const node of ordered) {
    const group = byHop.get(node.hop);
    if (group) group.push(node);
    else byHop.set(node.hop, [node]);
  }

  const hops = [...byHop.keys()].sort((left, right) => left - right);

  // Build undirected adjacency map for parent-sector angular grouping.
  const neighboursByAddress = new Map<string, Set<string>>();
  for (const edge of edges) {
    let fromSet = neighboursByAddress.get(edge.from);
    if (!fromSet) {
      fromSet = new Set<string>();
      neighboursByAddress.set(edge.from, fromSet);
    }
    fromSet.add(edge.to);

    let toSet = neighboursByAddress.get(edge.to);
    if (!toSet) {
      toSet = new Set<string>();
      neighboursByAddress.set(edge.to, toSet);
    }
    toSet.add(edge.from);
  }

  const placedRelative: Array<{
    node: TraceNode;
    cx: number;
    cy: number;
    angle: number;
    radius: number;
  }> = [];
  const angleByAddress = new Map<string, number>();
  const rings: TraceRingGuide[] = [];

  let prevRadius = 0;

  for (const hop of hops) {
    const ringNodes = [...(byHop.get(hop) ?? [])];
    if (hop === 0) {
      // Subject sits dead center (if multiple hop-0 nodes ever appeared, stack safely).
      ringNodes.forEach((node, index) => {
        const cx = 0;
        const cy = index * (NODE_HEIGHT + CARD_CLEARANCE);
        placedRelative.push({ node, cx, cy, angle: 0, radius: 0 });
        angleByAddress.set(node.address, -Math.PI / 2);
      });
      continue;
    }

    // For hop >= 2 with edges, sort by parent angular sector first so branches stay coherent.
    if (hop >= 2 && edges.length > 0) {
      const parentAngleOf = (address: string): number => {
        const nbrs = neighboursByAddress.get(address);
        if (!nbrs) return Number.POSITIVE_INFINITY;
        const parentAngles: number[] = [];
        for (const nbr of nbrs) {
          const angle = angleByAddress.get(nbr);
          if (angle !== undefined) parentAngles.push(angle);
        }
        return parentAngles.length > 0
          ? meanAngle(parentAngles)
          : Number.POSITIVE_INFINITY;
      };

      ringNodes.sort((left, right) => {
        const paLeft = parentAngleOf(left.address);
        const paRight = parentAngleOf(right.address);
        if (Math.abs(paLeft - paRight) > 1e-6) return paLeft - paRight;
        return (
          right.volumeUsdt - left.volumeUsdt ||
          (left.address < right.address
            ? -1
            : left.address > right.address
              ? 1
              : 0)
        );
      });
    }

    const count = ringNodes.length;
    const baseAngle = -Math.PI / 2 + (hop % 2 === 0 ? Math.PI / Math.max(count, 2) : 0);
    const angles = ringNodes.map(
      (_, index) => baseAngle + (index * 2 * Math.PI) / count,
    );

    const minRadius =
      prevRadius === 0 ? MIN_FIRST_RING_RADIUS : prevRadius + MIN_RING_STEP;
    const radius = computeSafeRingRadius(minRadius, angles);
    prevRadius = radius;
    rings.push({ hop, radius });

    ringNodes.forEach((node, index) => {
      const angle = angles[index];
      const cx = radius * Math.cos(angle);
      const cy = radius * Math.sin(angle);
      placedRelative.push({ node, cx, cy, angle, radius });
      angleByAddress.set(node.address, angle);
    });
  }

  // Compute symmetric canvas centered on `(centerX, centerY)` so hop 0 is truly in the middle.
  let maxExtentX = NODE_WIDTH / 2;
  let maxExtentY = NODE_HEIGHT / 2;
  for (const item of placedRelative) {
    maxExtentX = Math.max(maxExtentX, Math.abs(item.cx) + NODE_WIDTH / 2);
    maxExtentY = Math.max(maxExtentY, Math.abs(item.cy) + NODE_HEIGHT / 2);
  }
  for (const ring of rings) {
    maxExtentX = Math.max(maxExtentX, ring.radius + NODE_WIDTH / 2);
    maxExtentY = Math.max(maxExtentY, ring.radius + NODE_HEIGHT / 2);
  }

  const centerX = Math.ceil(maxExtentX + MARGIN);
  const centerY = Math.ceil(maxExtentY + MARGIN);
  const width = centerX * 2;
  const height = centerY * 2;

  const positions: TraceNodePosition[] = placedRelative.map((item) => ({
    address: item.node.address,
    hop: item.node.hop,
    volumeUsdt: item.node.volumeUsdt,
    x: Math.round(centerX + item.cx - NODE_WIDTH / 2),
    y: Math.round(centerY + item.cy - NODE_HEIGHT / 2),
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    angle: item.angle,
    radius: item.radius,
  }));

  return {
    nodes: positions,
    rings,
    centerX,
    centerY,
    width,
    height,
  };
}

/**
 * Clip a directed line segment from `from`'s center to `to`'s center so it
 * exits cleanly from `from`'s border and terminates `endPad` px before `to`'s
 * border, keeping SVG arrowheads crisp and never buried behind node cards.
 */
export function clipEdgeToCardBorders(
  from: Pick<TraceNodePosition, 'x' | 'y' | 'width' | 'height'>,
  to: Pick<TraceNodePosition, 'x' | 'y' | 'width' | 'height'>,
  startPad = 2,
  endPad = 6,
): { x1: number; y1: number; x2: number; y2: number } {
  const cx1 = from.x + from.width / 2;
  const cy1 = from.y + from.height / 2;
  const cx2 = to.x + to.width / 2;
  const cy2 = to.y + to.height / 2;

  const dx = cx2 - cx1;
  const dy = cy2 - cy1;
  const dist = Math.hypot(dx, dy);

  if (dist < 1) {
    return { x1: cx1, y1: cy1, x2: cx2, y2: cy2 };
  }

  const ux = dx / dist;
  const uy = dy / dist;

  const boxRayDistance = (halfW: number, halfH: number): number => {
    const tx = Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Number.POSITIVE_INFINITY;
    const ty = Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Number.POSITIVE_INFINITY;
    return Math.min(tx, ty);
  };

  const exitDist = boxRayDistance(from.width / 2, from.height / 2) + startPad;
  const enterDist = boxRayDistance(to.width / 2, to.height / 2) + endPad;

  if (exitDist + enterDist >= dist) {
    return { x1: cx1, y1: cy1, x2: cx2, y2: cy2 };
  }

  return {
    x1: cx1 + ux * exitDist,
    y1: cy1 + uy * exitDist,
    x2: cx2 - ux * enterDist,
    y2: cy2 - uy * enterDist,
  };
}
