import {
  walletDossierSchema,
  type DecisionRecord,
  type DossierExposurePath,
  type DossierIntermediary,
  type DossierLabelledNode,
  type TraceEdge,
  type TraceLabel,
  type TraceNode,
  type TraceRule,
  type WalletDetail,
  type WalletDossier,
  type WalletTraceGraph,
} from '@repo/contracts';

const MAX_EXPOSURE_HOPS = 5;
const MAX_EXPOSURE_PATHS = 50;

export interface DossierModelInput {
  readonly generatedAt: string;
  readonly detail: WalletDetail;
  readonly graph: WalletTraceGraph;
  readonly decisions: readonly DecisionRecord[];
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function formatScore(score: number | null): string {
  return score === null ? 'not scored' : score.toFixed(2);
}

function bestExposureLabel(labels: readonly TraceLabel[]): TraceLabel | null {
  let best: TraceLabel | null = null;
  for (const label of labels) {
    if (label.tier !== 'tier_1' && label.tier !== 'tier_2') continue;
    if (
      best === null ||
      (label.tier === 'tier_1' && best.tier === 'tier_2')
    ) {
      best = label;
    }
  }
  return best;
}

function collectExposurePaths(
  subjectAddress: string,
  graph: WalletTraceGraph,
): DossierExposurePath[] {
  const nodesByAddress = new Map<string, TraceNode>();
  for (const node of graph.nodes) {
    nodesByAddress.set(node.address, node);
  }

  const outgoing = new Map<string, TraceEdge[]>();
  for (const edge of graph.edges) {
    const existing = outgoing.get(edge.from);
    if (existing) existing.push(edge);
    else outgoing.set(edge.from, [edge]);
  }

  type QueueItem = {
    node: string;
    path: string[];
    txHashes: string[];
  };

  const queue: QueueItem[] = [
    { node: subjectAddress, path: [subjectAddress], txHashes: [] },
  ];
  const paths: DossierExposurePath[] = [];

  while (queue.length > 0 && paths.length < MAX_EXPOSURE_PATHS) {
    const current = queue.shift() as QueueItem;
    if (current.txHashes.length >= MAX_EXPOSURE_HOPS) continue;

    for (const edge of outgoing.get(current.node) ?? []) {
      if (paths.length >= MAX_EXPOSURE_PATHS) break;
      if (current.path.includes(edge.to)) continue;

      const nextPath = [...current.path, edge.to];
      const nextHashes = [...current.txHashes, edge.txHash];
      const hop = nextHashes.length;
      const target = nodesByAddress.get(edge.to);
      const label = target ? bestExposureLabel(target.labels) : null;

      if (target && label) {
        paths.push({
          labelledAddress: target.address,
          tier: label.tier,
          source: label.source,
          hop,
          path: nextPath,
          txHashes: nextHashes,
        });
      }

      if (hop < MAX_EXPOSURE_HOPS) {
        queue.push({ node: edge.to, path: nextPath, txHashes: nextHashes });
      }
    }
  }

  return paths;
}

function buildSummary(
  detail: WalletDetail,
  servingSummary: WalletDetail['servingSummary'] | null,
  rules: readonly TraceRule[],
  graph: WalletTraceGraph,
): string {
  const wallet = detail.wallet;
  const cohort = servingSummary?.walletClass ?? wallet.walletClass ?? 'unknown';
  const score = formatScore(wallet.score);
  const band = wallet.band ?? 'unknown';
  const confidence = wallet.confidence ?? 'unknown';
  const triggeredCount = rules.filter((rule) => rule.triggered === true).length;
  const simulatedNote = detail.simulated
    ? 'This is a simulated mock-scorer result, not a production-verified score.'
    : 'Scoring is derived from the Phase-1 serving snapshot.';
  const { disclosure } = graph;

  return (
    `Wallet ${wallet.address} is in the ${cohort} cohort with score ${score}, ` +
    `band ${band}, and confidence ${confidence}. ` +
    `${triggeredCount} of ${rules.length} baseline rules are triggered. ` +
    `${simulatedNote} Trace coverage is ${disclosure.coverage} at depth ` +
    `${disclosure.depthReached} of ${disclosure.depthRequested} requested ` +
    `(${graph.nodes.length} nodes, ${graph.edges.length} edges).`
  );
}

function buildKnownLimitations(
  detail: WalletDetail,
  servingSummary: WalletDetail['servingSummary'] | null,
  snapshotId: string | null,
  labelledNodes: readonly DossierLabelledNode[],
  graph: WalletTraceGraph,
): string[] {
  const limitations: string[] = [];
  const { disclosure } = graph;

  if (detail.simulated) {
    limitations.push(
      'Scoring uses the simulated mock scorer; the score, band, confidence and flags are deterministic synthetic values, not verified production risk assessments.',
    );
  }

  if (snapshotId === null) {
    limitations.push(
      'Serving snapshot metadata is missing (snapshotId is unavailable), so the snapshot cut and model version cannot be confirmed.',
    );
  }

  if (disclosure.coverage === 'partial') {
    let text =
      `Trace coverage is partial: ${disclosure.nodesReturned} of ` +
      `${disclosure.reason?.params.nodesScoped ?? disclosure.nodesReturned} scoped nodes were kept ` +
      `under the node cap of ${disclosure.nodeCap}.`;
    if (disclosure.reason) {
      const { params } = disclosure.reason;
      text +=
        ` Reason ${disclosure.reason.code} (nodeCap=${params.nodeCap}, ` +
        `nodesKept=${params.nodesKept}, nodesScoped=${params.nodesScoped}).`;
    }
    if (disclosure.depthReached < disclosure.depthRequested) {
      text += ` Depth reached ${disclosure.depthReached} of ${disclosure.depthRequested} requested.`;
    }
    limitations.push(text);
  } else if (disclosure.depthReached < disclosure.depthRequested) {
    limitations.push(
      `Trace reached depth ${disclosure.depthReached} of ${disclosure.depthRequested} requested; no transfers beyond that depth were returned.`,
    );
  }

  if (labelledNodes.length > 0) {
    limitations.push(
      'Labels lack external citation URLs in the Phase-1 snapshot; verify every label source independently before relying on it.',
    );
  }

  if (
    !detail.simulated ||
    graph.edges.some((edge) => edge.timestamp === null)
  ) {
    limitations.push(
      'Designation-date exposure split is unavailable because per-transfer block timestamps are absent from the hop lineage.',
    );
  }

  limitations.push(
    `Exposure paths are derived from the returned trace graph only ` +
      `(depth reached ${disclosure.depthReached} of ${disclosure.depthRequested}, ` +
      `node cap ${disclosure.nodeCap}, ${disclosure.nodesReturned} nodes); ` +
      `transfers outside the returned graph are not represented.`,
  );

  if (servingSummary === null) {
    limitations.push(
      'No serving summary is available for this wallet; cohort, snapshot metadata and serving metrics may be incomplete.',
    );
  }

  limitations.push(
    'Decisions listed in this dossier are local investigator records, not on-chain facts or regulatory determinations.',
  );

  return limitations;
}

/**
 * Pure, deterministic dossier projection. `generatedAt` is the only field that
 * may differ between exports of the same wallet; `summary` and every
 * structural field depend only on the supplied detail, graph and decisions.
 */
export function buildDossierModel({
  generatedAt,
  detail,
  graph,
  decisions,
}: DossierModelInput): WalletDossier {
  const rules = [...(detail.rules ?? [])];
  const servingSummary = detail.servingSummary ?? null;
  const snapshotId = servingSummary?.snapshotId ?? null;
  const modelVersion = snapshotId
    ? `phase-1:${snapshotId}`
    : detail.simulated
      ? 'simulated-mock-scorer'
      : 'unknown';

  const intermediaries: DossierIntermediary[] = [];
  const labelledNodes: DossierLabelledNode[] = [];

  for (const node of graph.nodes) {
    const intermediary = node.intermediary;
    if (intermediary !== null) {
      intermediaries.push({
        address: node.address,
        hop: node.hop,
        intermediary,
        volumeUsdt: node.volumeUsdt,
        pLaundering: node.pLaundering,
      });
    }
    for (const label of node.labels) {
      labelledNodes.push({
        address: node.address,
        hop: node.hop,
        tier: label.tier,
        source: label.source,
        listedAt: label.listedAt,
      });
    }
  }

  const subjectAddress =
    graph.nodes.find((node) => node.subject)?.address ?? detail.wallet.address;
  const exposurePaths = collectExposurePaths(subjectAddress, graph);
  const transactionHashes = [
    ...new Set(graph.edges.map((edge) => edge.txHash)),
  ].sort(compareStrings);
  const sortedDecisions = [...decisions].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
  const latestDecision = sortedDecisions[0] ?? null;
  const summary = buildSummary(detail, servingSummary, rules, graph);
  const knownLimitations = buildKnownLimitations(
    detail,
    servingSummary,
    snapshotId,
    labelledNodes,
    graph,
  );

  return walletDossierSchema.parse({
    generatedAt,
    address: detail.wallet.address,
    wallet: detail.wallet,
    flags: [...detail.flags],
    simulated: detail.simulated,
    snapshotId,
    modelVersion,
    rules,
    servingSummary,
    graph,
    intermediaries,
    labelledNodes,
    exposurePaths,
    transactionHashes,
    decisions: sortedDecisions,
    latestDecision,
    summary,
    knownLimitations,
  });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function text(
  value: string | number | null | undefined,
  fallback = 'N/A',
): string {
  return value === null || value === undefined || value === ''
    ? escapeHtml(fallback)
    : escapeHtml(String(value));
}

function nodeFill(node: TraceNode): string {
  switch (node.band) {
    case 'high':
      return '#dc2626';
    case 'moderate':
      return '#d97706';
    case 'low':
      return '#16a34a';
    default:
      break;
  }
  switch (node.walletClass) {
    case 'illicit':
      return '#b91c1c';
    case 'suspicious':
      return '#ea580c';
    case 'licit':
      return '#16a34a';
    case 'unlabeled':
      return '#64748b';
    default:
      return '#94a3b8';
  }
}

/**
 * Pure inline SVG renderer for the dossier graph. No external resources, no
 * randomness and no timestamps: node placement is derived from hop and
 * address order so repeated renders are identical.
 */
export function renderGraphSvg(graph: WalletTraceGraph): string {
  const size = 900;
  const center = size / 2;
  const radiusStep = 78;
  const maxRadius = 410;
  const nodeRadius = 11;
  const maxHop = Math.max(1, ...graph.nodes.map((node) => node.hop));

  const nodesByHop = new Map<number, TraceNode[]>();
  for (const node of graph.nodes) {
    const existing = nodesByHop.get(node.hop);
    if (existing) existing.push(node);
    else nodesByHop.set(node.hop, [node]);
  }
  for (const nodes of nodesByHop.values()) {
    nodes.sort((left, right) => compareStrings(left.address, right.address));
  }

  const positions = new Map<string, { x: number; y: number }>();
  const sortedHops = [...nodesByHop.entries()].sort(
    (left, right) => left[0] - right[0],
  );
  for (const [hop, nodes] of sortedHops) {
    if (hop === 0) {
      for (const node of nodes) {
        positions.set(node.address, { x: center, y: center });
      }
      continue;
    }
    const radius = Math.min(hop * radiusStep, maxRadius);
    const count = Math.max(nodes.length, 1);
    const offset = -Math.PI / 2 + hop * 0.31;
    nodes.forEach((node, index) => {
      const angle = offset + (index / count) * Math.PI * 2;
      positions.set(node.address, {
        x: center + Math.cos(angle) * radius,
        y: center + Math.sin(angle) * radius,
      });
    });
  }

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Wallet trace graph">`,
  );
  parts.push(
    '<defs><marker id="dossier-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" /></marker></defs>',
  );
  parts.push(`<rect x="0" y="0" width="${size}" height="${size}" fill="#f8fafc" />`);

  for (let hop = 1; hop <= maxHop; hop += 1) {
    const radius = Math.min(hop * radiusStep, maxRadius);
    parts.push(
      `<circle class="hop-ring" cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4 4" />`,
    );
    parts.push(
      `<text x="${center + 6}" y="${center - radius + 14}" font-size="11" fill="#64748b">Hop ${hop}</text>`,
    );
  }

  for (const edge of graph.edges) {
    const from = positions.get(edge.from);
    const to = positions.get(edge.to);
    if (!from || !to) continue;
    const title = [
      `tx ${edge.txHash}`,
      `${edge.from} → ${edge.to}`,
      `hop ${edge.hop}`,
      edge.direction,
      edge.amountUsdt === null ? null : `${edge.amountUsdt} USDT`,
      edge.timestamp === null ? null : edge.timestamp,
    ]
      .filter((value): value is string => value !== null)
      .join('; ');
    const stroke = edge.direction === 'outbound' ? '#94a3b8' : '#c4b5fd';
    parts.push(
      `<g class="edge edge-${escapeHtml(edge.direction)}"><title>${escapeHtml(title)}</title>` +
        `<line x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}" stroke="${stroke}" stroke-width="1.2" marker-end="url(#dossier-arrow)" /></g>`,
    );
  }

  const sortedNodes = [...graph.nodes].sort((left, right) =>
    compareStrings(left.address, right.address),
  );
  for (const node of sortedNodes) {
    const position = positions.get(node.address);
    if (!position) continue;
    const titleParts = [
      node.address,
      `hop ${node.hop}`,
      `kind ${node.kind}`,
      node.subject ? 'subject' : null,
      node.title ? `title ${node.title}` : null,
      node.badge ? `badge ${node.badge}` : null,
      node.band ? `band ${node.band}` : null,
      node.walletClass ? `cohort ${node.walletClass}` : null,
      node.intermediary
        ? `intermediary ${node.intermediary}`
        : null,
      node.pLaundering === null
        ? null
        : `pLaundering ${node.pLaundering}`,
      `volume ${node.volumeUsdt} USDT`,
      ...node.labels.map(
        (label) =>
          `label ${label.tier} source ${label.source} listedAt ${label.listedAt ?? 'unknown'}`,
      ),
    ].filter((value): value is string => value !== null);
    const fill = nodeFill(node);
    const bandClass = node.band ? `band-${node.band}` : 'band-none';
    const cohortClass = node.walletClass
      ? `cohort-${node.walletClass}`
      : 'cohort-none';
    const radius = node.subject ? nodeRadius + 3 : nodeRadius;
    const labelX =
      node.hop === 0 ? position.x : position.x + (position.x >= center ? 14 : -14);
    const labelY = node.hop === 0 ? position.y - 18 : position.y + 4;
    const anchor =
      node.hop === 0 ? 'middle' : position.x >= center ? 'start' : 'end';

    parts.push(
      `<g class="node ${bandClass} ${cohortClass}" data-address="${escapeHtml(node.address)}"><title>${escapeHtml(titleParts.join('; '))}</title>` +
        (node.subject
          ? `<circle cx="${position.x.toFixed(1)}" cy="${position.y.toFixed(1)}" r="${radius + 5}" fill="none" stroke="#0f172a" stroke-width="2" />`
          : '') +
        `<circle cx="${position.x.toFixed(1)}" cy="${position.y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="#0f172a" stroke-width="1" />` +
        `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" font-size="10" text-anchor="${anchor}" fill="#334155">${escapeHtml(`${node.address.slice(0, 4)}…${node.address.slice(-4)}`)}</text></g>`,
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

function renderRulesSection(
  rules: WalletDossier['rules'],
): string {
  if (rules.length === 0) {
    return '<p>No risk rules were supplied for this wallet.</p>';
  }
  const rows = rules
    .map((rule) => {
      const status =
        rule.triggered === true
          ? 'Triggered'
          : rule.triggered === false
            ? 'Not triggered'
            : 'N/A';
      return (
        `<tr><td><code>${escapeHtml(rule.code)}</code></td>` +
        `<td>${escapeHtml(rule.summary)}</td>` +
        `<td>${escapeHtml(status)}</td>` +
        `<td>${text(rule.metric)}</td></tr>`
      );
    })
    .join('\n');
  return (
    '<table><thead><tr><th>Code</th><th>Summary</th><th>Status</th><th>Metric</th></tr></thead>' +
    `<tbody>${rows}</tbody></table>`
  );
}

function renderServingSummarySection(
  servingSummary: WalletDossier['servingSummary'],
): string {
  if (servingSummary === null) {
    return '<p>No serving summary is available for this wallet.</p>';
  }
  const rows: ReadonlyArray<readonly [string, string]> = [
    ['Wallet class', text(servingSummary.walletClass)],
    ['USDT volume', text(servingSummary.usdtVolume)],
    ['USDT transactions', text(servingSummary.usdtTxCount)],
    ['TRX transactions (excl 4444)', text(servingSummary.trxTxCountExcl4444)],
    ['Total transactions', text(servingSummary.totalTxCount)],
    ['Transaction lifetime (days)', text(servingSummary.txLifetimeDays)],
    ['Minimum hop level', text(servingSummary.minHopLevel)],
    ['Seed count', text(servingSummary.seedCount)],
    ['Primary seed address', text(servingSummary.primarySeedAddress)],
    ['S5 score', text(servingSummary.s5Score)],
    ['Blacklisted at', text(servingSummary.blacklistedUtc)],
    ['Snapshot ID', text(servingSummary.snapshotId)],
  ];
  return (
    '<table><tbody>' +
    rows
      .map(
        ([label, value]) =>
          `<tr><th>${escapeHtml(label)}</th><td>${value}</td></tr>`,
      )
      .join('\n') +
    '</tbody></table>'
  );
}

function renderIntermediariesSection(
  intermediaries: WalletDossier['intermediaries'],
): string {
  if (intermediaries.length === 0) {
    return '<p>No intermediary-classified nodes in the returned trace graph.</p>';
  }
  const rows = intermediaries
    .map(
      (item) =>
        `<tr><td><code>${escapeHtml(item.address)}</code></td>` +
        `<td>${text(item.hop)}</td>` +
        `<td>${text(item.intermediary)}</td>` +
        `<td>${text(item.volumeUsdt)}</td>` +
        `<td>${text(item.pLaundering)}</td></tr>`,
    )
    .join('\n');
  return (
    '<table><thead><tr><th>Address</th><th>Hop</th><th>Intermediary class</th><th>Volume (USDT)</th><th>pLaundering</th></tr></thead>' +
    `<tbody>${rows}</tbody></table>`
  );
}

function renderLabelledNodesSection(
  labelledNodes: WalletDossier['labelledNodes'],
): string {
  if (labelledNodes.length === 0) {
    return '<p>No labelled nodes in the returned trace graph.</p>';
  }
  const items = labelledNodes
    .map(
      (node) =>
        `<li><code>${escapeHtml(node.address)}</code> — hop ${text(node.hop)} — ` +
        `tier ${text(node.tier)} — source ${text(node.source)} — ` +
        `listing date ${text(node.listedAt, 'unknown')}</li>`,
    )
    .join('\n');
  return `<ul>${items}</ul>`;
}

function renderExposurePathsSection(
  exposurePaths: WalletDossier['exposurePaths'],
): string {
  if (exposurePaths.length === 0) {
    return '<p>No exposure paths to tier_1 or tier_2 labelled nodes were found within 5 hops of the returned trace graph.</p>';
  }
  const items = exposurePaths
    .map(
      (path) =>
        `<li><strong>${escapeHtml(path.labelledAddress)}</strong> — hop ${text(path.hop)} — ` +
        `tier ${text(path.tier)} — source ${text(path.source)} — ` +
        `path: <code>${escapeHtml(path.path.join(' → '))}</code> — ` +
        `tx hashes: <code>${escapeHtml(path.txHashes.join(', '))}</code></li>`,
    )
    .join('\n');
  return `<ol>${items}</ol>`;
}

function renderTransactionHashesSection(
  hashes: WalletDossier['transactionHashes'],
): string {
  if (hashes.length === 0) {
    return '<p>No transactions in the returned trace graph.</p>';
  }
  const items = hashes
    .map((hash) => `<li><code>${escapeHtml(hash)}</code></li>`)
    .join('\n');
  return `<ul class="tx-hashes">${items}</ul>`;
}

function renderLatestDecision(
  latest: WalletDossier['latestDecision'],
): string {
  if (latest === null) {
    return '<p>No decision recorded.</p>';
  }
  const actor = latest.actorName ?? 'Unknown';
  const email = latest.actorEmail ? ` (${latest.actorEmail})` : '';
  return (
    `<p><strong>${escapeHtml(latest.decision)}</strong> by ` +
    `${escapeHtml(`${actor}${email}`)} at ${escapeHtml(latest.createdAt)}: ` +
    `${escapeHtml(latest.rationale)}</p>`
  );
}

function renderDecisionsHistory(
  decisions: WalletDossier['decisions'],
): string {
  if (decisions.length === 0) {
    return '<p>No decisions have been recorded for this wallet.</p>';
  }
  const rows = decisions
    .map((decision) => {
      const actor = decision.actorName ?? 'Unknown';
      const email = decision.actorEmail ? ` (${decision.actorEmail})` : '';
      return (
        `<tr><td>${escapeHtml(decision.decision)}</td>` +
        `<td>${escapeHtml(`${actor}${email}`)}</td>` +
        `<td>${escapeHtml(decision.createdAt)}</td>` +
        `<td>${escapeHtml(decision.rationale)}</td></tr>`
      );
    })
    .join('\n');
  return (
    '<table><thead><tr><th>Decision</th><th>Actor</th><th>Timestamp</th><th>Rationale</th></tr></thead>' +
    `<tbody>${rows}</tbody></table>`
  );
}

/**
 * Self-contained printable HTML dossier. Every dynamic value is escaped; the
 * Khmer text in names and rationales stays raw UTF-8 in the output.
 */
export function renderDossierHtml(dossier: WalletDossier): string {
  const wallet = dossier.wallet;
  const cohort =
    dossier.servingSummary?.walletClass ?? wallet.walletClass ?? 'unknown';
  const generatedAt = escapeHtml(dossier.generatedAt);
  const flags =
    dossier.flags.length > 0
      ? dossier.flags
          .map((flag) => `<li>${escapeHtml(flag)}</li>`)
          .join('')
      : '<li>None</li>';
  const limitations = dossier.knownLimitations
    .map((limitation) => `<li>${escapeHtml(limitation)}</li>`)
    .join('\n');
  const assessmentRows: ReadonlyArray<readonly [string, string]> = [
    ['Score', escapeHtml(formatScore(wallet.score))],
    ['Band', text(wallet.band)],
    ['Confidence', text(wallet.confidence)],
    ['Label tier', text(wallet.labelTier)],
    ['Cohort', text(cohort)],
    ['Decision status', text(wallet.decisionStatus)],
    ['Simulated', dossier.simulated ? 'Yes' : 'No'],
  ];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FINE Wallet Dossier — ${escapeHtml(dossier.address)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0 auto; padding: 32px; max-width: 1000px; font-family: "Hanuman", "Noto Sans Khmer", system-ui, sans-serif; color: #0f172a; line-height: 1.5; }
  h1 { margin: 0 0 8px; font-size: 28px; }
  h2 { margin: 28px 0 10px; padding-bottom: 4px; border-bottom: 1px solid #cbd5e1; font-size: 18px; }
  p { margin: 8px 0; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; word-break: break-all; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  .meta { color: #475569; font-size: 13px; }
  .summary { padding: 12px 14px; background: #f8fafc; border-left: 4px solid #0f172a; }
  .graph svg { max-width: 100%; height: auto; border: 1px solid #cbd5e1; background: #f8fafc; }
  ul, ol { margin: 8px 0; padding-left: 22px; }
  li { margin: 4px 0; }
  footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #cbd5e1; color: #475569; font-size: 12px; }
  @media print {
    body { max-width: none; padding: 0; }
    section { break-inside: avoid; }
    .graph svg { break-inside: avoid; }
  }
</style>
</head>
<body>
<header>
  <h1>FINE Wallet Dossier</h1>
  <p class="meta">Generated: <time datetime="${generatedAt}">${generatedAt}</time></p>
  <p class="meta">Wallet address: <code>${escapeHtml(dossier.address)}</code></p>
</header>

<section>
  <h2>Summary</h2>
  <p class="summary">${escapeHtml(dossier.summary)}</p>
</section>

<section>
  <h2>Assessment</h2>
  <table><tbody>
    ${assessmentRows
      .map(
        ([label, value]) =>
          `<tr><th>${escapeHtml(label)}</th><td>${value}</td></tr>`,
      )
      .join('\n    ')}
  </tbody></table>
  <p><strong>Flags:</strong></p>
  <ul class="flags">${flags}</ul>
</section>

<section>
  <h2>Risk rules</h2>
  ${renderRulesSection(dossier.rules)}
</section>

<section>
  <h2>Serving summary</h2>
  ${renderServingSummarySection(dossier.servingSummary)}
</section>

<section>
  <h2>Trace graph</h2>
  <div class="graph">
${renderGraphSvg(dossier.graph)}
  </div>
</section>

<section>
  <h2>Intermediaries</h2>
  ${renderIntermediariesSection(dossier.intermediaries)}
</section>

<section>
  <h2>Labelled nodes</h2>
  ${renderLabelledNodesSection(dossier.labelledNodes)}
</section>

<section>
  <h2>Exposure paths</h2>
  ${renderExposurePathsSection(dossier.exposurePaths)}
</section>

<section>
  <h2>Transaction hashes</h2>
  ${renderTransactionHashesSection(dossier.transactionHashes)}
</section>

<section>
  <h2>Latest decision</h2>
  ${renderLatestDecision(dossier.latestDecision)}
</section>

<section>
  <h2>Decision history</h2>
  ${renderDecisionsHistory(dossier.decisions)}
</section>

<section>
  <h2>Known limitations</h2>
  <ul class="limitations">${limitations}</ul>
</section>

<footer>
  <p>Snapshot ID: <code>${text(dossier.snapshotId, 'none')}</code> · Model version: <code>${escapeHtml(dossier.modelVersion)}</code> · Generated: <time datetime="${generatedAt}">${generatedAt}</time></p>
</footer>
</body>
</html>`;
}
