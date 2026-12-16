import { describe, expect, it } from 'vitest';
import type {
  DecisionRecord,
  WalletDetail,
  WalletTraceGraph,
} from '@repo/contracts';
import {
  buildDossierModel,
  renderDossierHtml,
  renderGraphSvg,
} from '../../../../src/domain/dossiers/dossier-content.ts';
import { buildZip } from '../../../../src/domain/dossiers/zip.ts';

const SUBJECT = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const INTERMEDIARY = 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8';
const TIER1 = 'TVj7RNVHy6thbM7BWdSe9G6gXwKhjhdNZS';
const TIER2 = 'TN3W4H6rK2ce4vX9YnFQHwKENnHjoxb3m9';

const TX_A = 'a'.repeat(64);
const TX_B = 'b'.repeat(64);
const TX_C = 'c'.repeat(64);

const KHMER_NAME = 'សុខា';
const KHMER_RATIONALE =
  'គណនីអនុសាសន៍ <script>alert("x") & \'q\'</script>';

const detail: WalletDetail = {
  wallet: {
    address: SUBJECT,
    score: 0.8213,
    band: 'high',
    confidence: 'medium',
    labelTier: 'tier_2',
    decisionStatus: 'flagged',
    walletClass: 'illicit',
    lastAnalysed: '2026-11-12T04:00:00.000Z',
  },
  flags: ['R1 triggered', '<img src=x onerror=alert(1)>'],
  simulated: false,
  rules: [
    {
      code: 'S1',
      triggered: true,
      summary: 'Direct sanctioned exposure',
      metric: '1 hop',
    },
    {
      code: 'S2',
      triggered: false,
      summary: 'Pass-through behaviour',
      metric: '2.5%',
    },
    {
      code: 'S3',
      triggered: null,
      summary: 'Fan-out behaviour',
      metric: null,
    },
  ],
  servingSummary: {
    walletClass: 'illicit',
    totalTxCount: 42,
    usdtTxCount: 30,
    trxTxCountExcl4444: 12,
    usdtVolume: 125000.5,
    txLifetimeDays: 180.5,
    minHopLevel: 1,
    primarySeedAddress: TIER1,
    seedCount: 3,
    s5Score: 0.9,
    blacklistedUtc: '2025-01-01T00:00:00.000Z',
    snapshotId: 'snap-2026-11',
  },
};

const graph: WalletTraceGraph = {
  simulated: false,
  nodes: [
    {
      address: SUBJECT,
      hop: 0,
      kind: 'subject',
      title: null,
      badge: null,
      band: 'high',
      pLaundering: null,
      confidence: 'medium',
      volumeUsdt: 0,
      intermediary: null,
      walletClass: 'illicit',
      labels: [],
      rules: [],
      subject: true,
    },
    {
      address: INTERMEDIARY,
      hop: 1,
      kind: 'counterparty',
      title: 'Relay',
      badge: 'pass_through',
      band: 'moderate',
      pLaundering: 0.4,
      confidence: 'medium',
      volumeUsdt: 1000,
      intermediary: 'pass_through',
      walletClass: 'suspicious',
      labels: [],
      rules: [],
      subject: false,
    },
    {
      address: TIER1,
      hop: 2,
      kind: 'mixer',
      title: 'Mixer',
      badge: 'tier_1',
      band: 'high',
      pLaundering: 0.8,
      confidence: 'high',
      volumeUsdt: 800,
      intermediary: null,
      walletClass: 'illicit',
      labels: [
        {
          tier: 'tier_2',
          source: 'OFAC list',
          listedAt: '2025-03-01T00:00:00.000Z',
        },
        {
          tier: 'tier_1',
          source: 'Chainalysis',
          listedAt: '2025-02-01T00:00:00.000Z',
        },
        {
          tier: 'tier_3',
          source: 'Community',
          listedAt: null,
        },
      ],
      rules: [],
      subject: false,
    },
    {
      address: TIER2,
      hop: 1,
      kind: 'exchange',
      title: 'Exchange <img src=x>',
      badge: null,
      band: 'low',
      pLaundering: 0.1,
      confidence: 'low',
      volumeUsdt: 100,
      intermediary: null,
      walletClass: 'licit',
      labels: [
        {
          tier: 'tier_2',
          source: 'OFAC SDN',
          listedAt: null,
        },
      ],
      rules: [],
      subject: false,
    },
  ],
  edges: [
    {
      id: TX_A,
      from: SUBJECT,
      to: INTERMEDIARY,
      amountUsdt: 500,
      txHash: TX_A,
      timestamp: null,
      hop: 1,
      direction: 'outbound',
    },
    {
      id: TX_B,
      from: INTERMEDIARY,
      to: TIER1,
      amountUsdt: 200,
      txHash: TX_B,
      timestamp: null,
      hop: 2,
      direction: 'outbound',
    },
    {
      id: TX_C,
      from: SUBJECT,
      to: TIER2,
      amountUsdt: 100,
      txHash: TX_C,
      timestamp: '2025-05-01T00:00:00.000Z',
      hop: 1,
      direction: 'outbound',
    },
  ],
  disclosure: {
    depthRequested: 5,
    depthReached: 2,
    minValueUsdt: 0,
    nodesReturned: 4,
    nodeCap: 500,
    truncated: false,
    coverage: 'complete',
    loadedTransfers: 3,
    reportedTransfers: 3,
    reason: null,
  },
};

const decisions: DecisionRecord[] = [
  {
    id: 'd2',
    walletAddress: SUBJECT,
    decision: 'flagged',
    rationale: KHMER_RATIONALE,
    actorId: 'u2',
    actorName: KHMER_NAME,
    actorEmail: 'sokha@example.test',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'd1',
    walletAddress: SUBJECT,
    decision: 'cleared',
    rationale: 'Cleared after review',
    actorId: 'u1',
    actorName: null,
    actorEmail: null,
    createdAt: '2026-11-20T09:00:00.000Z',
  },
];

describe('buildDossierModel', () => {
  it('derives intermediaries, labelled nodes, exposure paths and hashes', () => {
    const model = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail,
      graph,
      decisions,
    });

    expect(model.address).toBe(SUBJECT);
    expect(model.snapshotId).toBe('snap-2026-11');
    expect(model.modelVersion).toBe('phase-1:snap-2026-11');
    expect(model.intermediaries).toEqual([
      {
        address: INTERMEDIARY,
        hop: 1,
        intermediary: 'pass_through',
        volumeUsdt: 1000,
        pLaundering: 0.4,
      },
    ]);
    expect(model.labelledNodes).toEqual([
      {
        address: TIER1,
        hop: 2,
        tier: 'tier_2',
        source: 'OFAC list',
        listedAt: '2025-03-01T00:00:00.000Z',
      },
      {
        address: TIER1,
        hop: 2,
        tier: 'tier_1',
        source: 'Chainalysis',
        listedAt: '2025-02-01T00:00:00.000Z',
      },
      {
        address: TIER1,
        hop: 2,
        tier: 'tier_3',
        source: 'Community',
        listedAt: null,
      },
      {
        address: TIER2,
        hop: 1,
        tier: 'tier_2',
        source: 'OFAC SDN',
        listedAt: null,
      },
    ]);

    expect(model.exposurePaths).toHaveLength(2);
    expect(model.exposurePaths).toContainEqual({
      labelledAddress: TIER1,
      tier: 'tier_1',
      source: 'Chainalysis',
      hop: 2,
      path: [SUBJECT, INTERMEDIARY, TIER1],
      txHashes: [TX_A, TX_B],
    });
    expect(model.exposurePaths).toContainEqual({
      labelledAddress: TIER2,
      tier: 'tier_2',
      source: 'OFAC SDN',
      hop: 1,
      path: [SUBJECT, TIER2],
      txHashes: [TX_C],
    });
    expect(model.transactionHashes).toEqual([TX_A, TX_B, TX_C]);
    expect(model.latestDecision).toEqual(decisions[0]);
    expect(model.decisions).toEqual(decisions);
    expect(model.flags).toEqual(detail.flags);

    expect(model.summary).toContain(SUBJECT);
    expect(model.summary).toContain('illicit');
    expect(model.summary).toContain('0.82');
    expect(model.summary).toContain('high');
    expect(model.summary).toContain('medium');
    expect(model.summary).toContain('1 of 3 baseline rules');
    expect(model.summary).toContain('Phase-1 serving snapshot');
    expect(model.summary).toContain('complete');
    expect(model.summary).toContain('depth 2 of 5');

    expect(model.knownLimitations).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Labels lack external citation URLs'),
        expect.stringContaining('Designation-date exposure split'),
        expect.stringContaining('Exposure paths are derived'),
        expect.stringContaining('local investigator records'),
      ]),
    );
    expect(model.knownLimitations.join(' ')).not.toContain('simulated mock');
    expect(model.knownLimitations.join(' ')).not.toContain('snapshot metadata is missing');
  });

  it('reports simulated, partial-coverage and missing-summary limitations honestly', () => {
    const partialGraph: WalletTraceGraph = {
      ...graph,
      disclosure: {
        ...graph.disclosure,
        nodeCap: 4,
        truncated: true,
        coverage: 'partial',
        reason: {
          code: 'node_cap_reached',
          params: { nodeCap: 4, nodesKept: 4, nodesScoped: 10 },
        },
      },
    };
    const model = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail: {
        ...detail,
        simulated: true,
        servingSummary: null,
        rules: undefined,
      },
      graph: partialGraph,
      decisions: [],
    });

    expect(model.snapshotId).toBeNull();
    expect(model.modelVersion).toBe('simulated-mock-scorer');
    expect(model.servingSummary).toBeNull();
    expect(model.latestDecision).toBeNull();
    expect(model.summary).toContain('simulated mock-scorer');
    expect(model.summary).toContain('0 of 0 baseline rules');
    expect(model.summary).toContain('partial');
    expect(model.knownLimitations).toEqual(
      expect.arrayContaining([
        expect.stringContaining('simulated mock scorer'),
        expect.stringContaining('snapshot metadata is missing'),
        expect.stringContaining('node_cap_reached'),
        expect.stringContaining('Depth reached 2 of 5'),
        expect.stringContaining('No serving summary'),
      ]),
    );
  });

  it('keeps the summary and structural fields deterministic across generatedAt', () => {
    const first = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail,
      graph,
      decisions,
    });
    const second = buildDossierModel({
      generatedAt: '2026-12-17T12:34:56.000Z',
      detail,
      graph,
      decisions,
    });

    expect(second.summary).toBe(first.summary);
    const { generatedAt: _firstAt, ...firstRest } = first;
    const { generatedAt: _secondAt, ...secondRest } = second;
    expect(secondRest).toEqual(firstRest);
  });
});

describe('renderDossierHtml and renderGraphSvg', () => {
  it('renders a self-contained printable document with every required section', () => {
    const model = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail,
      graph,
      decisions,
    });
    const html = renderDossierHtml(model);

    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('"Hanuman"');
    expect(html).toContain('"Noto Sans Khmer"');
    expect(html).toContain('FINE Wallet Dossier');
    expect(html).toContain(SUBJECT);
    expect(html).toContain(model.summary);

    expect(html).toContain('Risk rules');
    expect(html).toContain('Triggered');
    expect(html).toContain('Not triggered');
    expect(html).toContain('N/A');

    expect(html).toContain('Serving summary');
    expect(html).toContain('USDT volume');
    expect(html).toContain('125000.5');
    expect(html).toContain('TRX transactions (excl 4444)');
    expect(html).toContain('Seed count');
    expect(html).toContain('snap-2026-11');

    expect(html).toContain('<svg');
    expect(html).toContain('viewBox="0 0 900 900"');
    expect(html).toContain(INTERMEDIARY);
    expect(html).toContain('pass_through');
    expect(html).toContain('Chainalysis');
    expect(html).toContain('2025-02-01T00:00:00.000Z');
    expect(html).toContain('OFAC SDN');
    expect(html).toContain(`${SUBJECT} → ${INTERMEDIARY} → ${TIER1}`);
    for (const hash of [TX_A, TX_B, TX_C]) {
      expect(html).toContain(hash);
    }

    expect(html).toContain('Decision history');
    expect(html).toContain('Cleared after review');
    expect(html).toContain(KHMER_NAME);
    expect(html).toContain('sokha@example.test');
    expect(html).toContain('Known limitations');
    expect(html).toContain('phase-1:snap-2026-11');
  });

  it('escapes malicious strings while keeping Khmer text as raw UTF-8', () => {
    const model = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail,
      graph,
      decisions,
    });
    const html = renderDossierHtml(model);

    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;q&#39;&lt;/script&gt;',
    );
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('គណនីអនុសាសន៍');
    expect(html).toContain(KHMER_NAME);
  });

  it('renders the same structure for two exports differing only by generatedAt', () => {
    const first = buildDossierModel({
      generatedAt: '2026-12-16T00:00:00.000Z',
      detail,
      graph,
      decisions,
    });
    const second = buildDossierModel({
      generatedAt: '2026-12-17T12:34:56.000Z',
      detail,
      graph,
      decisions,
    });
    const firstHtml = renderDossierHtml(first);
    const secondHtml = renderDossierHtml(second);

    expect(second.summary).toBe(first.summary);
    expect(firstHtml.replaceAll(first.generatedAt, '<GENERATED>')).toBe(
      secondHtml.replaceAll(second.generatedAt, '<GENERATED>'),
    );
  });

  it('renders an inline SVG with node and label annotations in titles', () => {
    const svg = renderGraphSvg(graph);

    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 900 900"');
    expect(svg).toContain('<circle');
    expect(svg).toContain('<line');
    expect(svg).toContain(`data-address="${SUBJECT}"`);
    expect(svg).toContain('intermediary pass_through');
    expect(svg).toContain('label tier_1 source Chainalysis');
    expect(svg).not.toContain('<img src=x>');
    expect(svg).toContain('Exchange &lt;img src=x&gt;');
  });
});

describe('buildZip', () => {
  const first = { name: 'dossier-one.pdf', data: Buffer.from('first pdf bytes') };
  const second = {
    name: 'ឯកសារ-two.pdf',
    data: Buffer.from('second pdf bytes'),
  };

  it('writes valid local, central directory and EOCD structures', () => {
    const zip = buildZip([first, second]);

    const entries = [first, second];
    let offset = 0;
    for (const entry of entries) {
      expect(zip.readUInt32LE(offset)).toBe(0x04034b50);
      expect(zip.readUInt16LE(offset + 6) & 0x0800).toBe(0x0800);
      expect(zip.readUInt16LE(offset + 8)).toBe(0);
      const compressedSize = zip.readUInt32LE(offset + 18);
      const uncompressedSize = zip.readUInt32LE(offset + 22);
      const nameLength = zip.readUInt16LE(offset + 26);
      const extraLength = zip.readUInt16LE(offset + 28);
      const name = zip
        .subarray(offset + 30, offset + 30 + nameLength)
        .toString('utf8');
      expect(name).toBe(entry.name);
      expect(compressedSize).toBe(entry.data.length);
      expect(uncompressedSize).toBe(entry.data.length);
      const dataStart = offset + 30 + nameLength + extraLength;
      expect(zip.subarray(dataStart, dataStart + compressedSize)).toEqual(
        entry.data,
      );
      offset = dataStart + compressedSize;
    }

    expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
    const firstCentralNameLength = zip.readUInt16LE(offset + 28);
    const secondCentral = offset + 46 + firstCentralNameLength;
    expect(zip.readUInt32LE(secondCentral)).toBe(0x02014b50);
    expect(zip.readUInt16LE(secondCentral + 8) & 0x0800).toBe(0x0800);

    const eocd = zip.length - 22;
    expect(zip.readUInt32LE(eocd)).toBe(0x06054b50);
    expect(zip.readUInt16LE(eocd + 8)).toBe(2);
    expect(zip.readUInt16LE(eocd + 10)).toBe(2);
    expect(zip.readUInt32LE(eocd + 16)).toBe(offset);
  });

  it('computes the standard CRC32 for stored data', () => {
    const zip = buildZip([{ name: 'hello.txt', data: Buffer.from('hello') }]);

    expect(zip.readUInt32LE(14)).toBe(0x3610a686);
    expect(zip.subarray(30 + 9, 30 + 9 + 5).toString('utf8')).toBe('hello');
  });

  it('is byte-for-byte deterministic', () => {
    expect(buildZip([first, second])).toEqual(buildZip([first, second]));
  });
});
