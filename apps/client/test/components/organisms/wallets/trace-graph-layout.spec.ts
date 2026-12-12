import { describe, expect, it } from 'vitest';
import type { TraceEdge, TraceNode } from '@repo/contracts';
import {
  clipEdgeToCardBorders,
  layoutTraceGraph,
} from '@/components/organisms/wallets/trace-graph/trace-graph-layout';

const SUBJECT = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const HIGH_VOLUME = 'TYASr5UV6HEcXatwdFQfmLVUqQQQMUxHLS';
const LOW_VOLUME_A = 'TW5tokvhEfrb77z98Rc8HqbkzQJ6sxYtGX';
const LOW_VOLUME_B = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU8';
const HOP_TWO = 'TZ42sU5kQ2n5rLZ6PhEGkmfLtmHjoi2vpr';

const RULES = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'].map((code) => ({
  code,
  triggered: false,
  summary: `${code} summary`,
}));

function node(
  overrides: Partial<TraceNode> & Pick<TraceNode, 'address' | 'hop' | 'subject'>,
): TraceNode {
  return {
    kind: overrides.subject ? 'subject' : 'counterparty',
    title: overrides.address.slice(0, 6),
    badge: null,
    band: 'low',
    pLaundering: 0.1,
    confidence: 'low',
    volumeUsdt: 0,
    intermediary: null,
    labels: [],
    rules: RULES,
    ...overrides,
  };
}

const nodes = [
  node({ address: SUBJECT, hop: 0, subject: true, volumeUsdt: 10_250 }),
  node({ address: HIGH_VOLUME, hop: 1, subject: false, volumeUsdt: 4_000 }),
  node({ address: LOW_VOLUME_A, hop: 1, subject: false, volumeUsdt: 500 }),
  node({ address: LOW_VOLUME_B, hop: 1, subject: false, volumeUsdt: 500 }),
  node({ address: HOP_TWO, hop: 2, subject: false, volumeUsdt: 9_000 }),
];

function distanceFromCenter(
  pos: { x: number; y: number; width: number; height: number },
  centerX: number,
  centerY: number,
): number {
  const cx = pos.x + pos.width / 2;
  const cy = pos.y + pos.height / 2;
  return Math.hypot(cx - centerX, cy - centerY);
}

describe('layoutTraceGraph (radial outward from center)', () => {
  it('is deterministic and independent of the order nodes arrive in', () => {
    const first = layoutTraceGraph(nodes);

    expect(layoutTraceGraph(nodes)).toEqual(first);
    expect(layoutTraceGraph([...nodes].reverse())).toEqual(first);
  });

  it('places the subject dead center and expands hops on strictly larger concentric rings', () => {
    const layout = layoutTraceGraph(nodes);
    const subjectPos = layout.nodes.find((item) => item.address === SUBJECT)!;

    expect(subjectPos.x + subjectPos.width / 2).toBe(layout.centerX);
    expect(subjectPos.y + subjectPos.height / 2).toBe(layout.centerY);
    expect(subjectPos.radius).toBe(0);

    const hopOneDists = layout.nodes
      .filter((item) => item.hop === 1)
      .map((item) => distanceFromCenter(item, layout.centerX, layout.centerY));
    const hopTwoDists = layout.nodes
      .filter((item) => item.hop === 2)
      .map((item) => distanceFromCenter(item, layout.centerX, layout.centerY));

    // All nodes in the same hop sit on the same concentric radius (within 1px rounding).
    for (const d of hopOneDists) {
      expect(Math.abs(d - hopOneDists[0])).toBeLessThanOrEqual(2);
    }

    expect(hopOneDists[0]).toBeGreaterThan(0);
    expect(hopTwoDists[0]).toBeGreaterThan(hopOneDists[0]);
    expect(layout.rings.map((r) => r.hop)).toEqual([1, 2]);
  });

  it('orders nodes within a ring by volume then address', () => {
    const layout = layoutTraceGraph(nodes);
    const hopOne = layout.nodes.filter((item) => item.hop === 1);

    expect(hopOne.map((item) => item.address)).toEqual([
      HIGH_VOLUME,
      LOW_VOLUME_A < LOW_VOLUME_B ? LOW_VOLUME_A : LOW_VOLUME_B,
      LOW_VOLUME_A < LOW_VOLUME_B ? LOW_VOLUME_B : LOW_VOLUME_A,
    ]);
  });

  it('sizes every position inside the canvas and never overlaps any two cards', () => {
    const dense: TraceNode[] = [
      node({ address: SUBJECT, hop: 0, subject: true, volumeUsdt: 100_000 }),
    ];
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    for (let i = 0; i < 24; i += 1) {
      const addr = `T${alphabet[(i * 7) % alphabet.length]}${'a'.repeat(30)}${String(i + 10)}`;
      dense.push(
        node({
          address: addr,
          hop: i < 8 ? 1 : 2,
          subject: false,
          volumeUsdt: 10_000 - i * 100,
        }),
      );
    }

    const layout = layoutTraceGraph(dense);

    for (const item of layout.nodes) {
      expect(item.width).toBeGreaterThan(0);
      expect(item.height).toBeGreaterThan(0);
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.y).toBeGreaterThanOrEqual(0);
      expect(item.x + item.width).toBeLessThanOrEqual(layout.width);
      expect(item.y + item.height).toBeLessThanOrEqual(layout.height);
    }

    // Pairwise AABB non-overlap check across all 25 cards.
    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        const a = layout.nodes[i];
        const b = layout.nodes[j];
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it('keeps the subject first even when a counterparty carries more volume', () => {
    const layout = layoutTraceGraph(nodes);
    expect(layout.nodes[0]).toMatchObject({ address: SUBJECT, hop: 0 });
  });

  it('clips edge endpoints cleanly to card borders so arrowheads are never buried under cards', () => {
    const edges: TraceEdge[] = [
      {
        id: 'e1',
        from: SUBJECT,
        to: HIGH_VOLUME,
        amountUsdt: 1_000,
        txHash: 'a'.repeat(64),
        timestamp: '2026-11-12T00:00:00.000Z',
        hop: 1,
        direction: 'outbound',
      },
    ];
    const layout = layoutTraceGraph(nodes, edges);
    const from = layout.nodes.find((item) => item.address === SUBJECT)!;
    const to = layout.nodes.find((item) => item.address === HIGH_VOLUME)!;

    const clipped = clipEdgeToCardBorders(from, to);

    // Endpoint must sit outside the target card's interior box so the arrowhead stays visible.
    const insideTarget =
      clipped.x2 > to.x &&
      clipped.x2 < to.x + to.width &&
      clipped.y2 > to.y &&
      clipped.y2 < to.y + to.height;
    expect(insideTarget).toBe(false);
  });
});
