import type { WalletTraceGraph } from '@repo/contracts';
import { t, type SupportedLanguage } from '@/i18n';
import {
  bandBadge,
  bandLabel,
  cohortBadge,
  cohortLabel,
  confidenceLabel,
  directionLabel,
  formatListedDate,
  formatScore,
  formatUtcTimestamp,
  formatUsdt,
  intermediaryLabel,
  tierLabel,
} from '../vocabulary';
import type { TraceGraphSelection } from './trace-graph-interaction';

/**
 * Selection details in the product's own vocabulary: cohort, band,
 * p(laundering), confidence, TRX/USDT activity metrics (using
 * `trx_tx_count_excl_4444`), label provenance, intermediary class, and the
 * six rules (`R1`–`R6` / `S1`–`S6`) with `NULL` eligibility rendered as
 * `"N/A (insufficient transactions)"` alongside underlying metrics.
 */
export function TraceGraphInspector({
  graph,
  selection,
  language,
}: {
  graph: WalletTraceGraph;
  selection: TraceGraphSelection | null;
  language: SupportedLanguage;
}) {
  const node =
    selection?.kind === 'node'
      ? graph.nodes.find((candidate) => candidate.address === selection.address)
      : undefined;
  const edge =
    selection?.kind === 'edge'
      ? graph.edges.find((candidate) => candidate.id === selection.id)
      : undefined;

  return (
    <div
      role="region"
      aria-label={t(language, (dictionary) => dictionary.traceGraph.selection)}
      className="mt-3 rounded-xl border bg-muted/20 px-3 py-2.5 text-xs"
    >
      {edge ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.amount)}
            </dt>
            <dd className="mt-0.5 font-medium tabular-nums">
              {edge.amountUsdt !== null
                ? formatUsdt(edge.amountUsdt)
                : t(
                    language,
                    (dictionary) => dictionary.traceGraph.inspector.notInHopSnapshot,
                  )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.direction)}
            </dt>
            <dd className="mt-0.5 font-medium">
              {directionLabel(edge.direction, language)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.hop)}
            </dt>
            <dd className="mt-0.5 font-medium">{edge.hop}</dd>
          </div>
          {edge.txStatus ? (
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.txStatus,
                )}
              </dt>
              <dd className="mt-0.5 font-mono font-medium">{edge.txStatus}</dd>
            </div>
          ) : null}
          <div className="col-span-2 sm:col-span-4">
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.transaction)}
            </dt>
            <dd className="mt-0.5 truncate font-mono" title={edge.txHash}>
              {edge.txHash}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.timestamp)}
            </dt>
            <dd className="mt-0.5 font-medium tabular-nums">
              {edge.timestamp !== null
                ? formatUtcTimestamp(edge.timestamp)
                : t(language, (dictionary) => dictionary.traceGraph.inspector.none)}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.from)}
            </dt>
            <dd className="mt-0.5 truncate font-mono" title={edge.from}>
              {edge.from}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">
              {t(language, (dictionary) => dictionary.traceGraph.to)}
            </dt>
            <dd className="mt-0.5 truncate font-mono" title={edge.to}>
              {edge.to}
            </dd>
          </div>
        </dl>
      ) : node ? (
        <div className="space-y-3">
          {node.inSnapshot === false ? (
            <p className="rounded-lg border border-dashed bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
              {t(language, (dictionary) => dictionary.wallet.unseenInSnapshot)}
            </p>
          ) : null}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-muted-foreground">
                {t(language, (dictionary) => dictionary.traceGraph.address)}
              </dt>
              <dd className="mt-0.5 truncate font-mono" title={node.address}>
                {node.address}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(language, (dictionary) => dictionary.traceGraph.hop)}
              </dt>
              <dd className="mt-0.5 font-medium">
                {node.subject
                  ? t(language, (dictionary) => dictionary.traceGraph.subject)
                  : node.hop}
              </dd>
            </div>
            {node.walletClass ? (
              <div>
                <dt className="text-muted-foreground">
                  {t(
                    language,
                    (dictionary) => dictionary.traceGraph.inspector.cohort,
                  )}
                </dt>
                <dd className="mt-0.5">
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${cohortBadge[node.walletClass]}`}
                  >
                    {cohortLabel(node.walletClass, language)}
                  </span>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.band,
                )}
              </dt>
              <dd className="mt-0.5">
                {node.band ? (
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${bandBadge[node.band]}`}
                  >
                    {bandLabel(node.band, language)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {t(
                      language,
                      (dictionary) => dictionary.traceGraph.unscored,
                    )}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.pLaundering,
                )}
              </dt>
              <dd className="mt-0.5 font-medium tabular-nums">
                {node.pLaundering !== null
                  ? formatScore(node.pLaundering)
                  : t(
                      language,
                      (dictionary) => dictionary.traceGraph.inspector.none,
                    )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.confidence,
                )}
              </dt>
              <dd className="mt-0.5 font-medium">
                {node.confidence
                  ? confidenceLabel(node.confidence, language)
                  : t(
                      language,
                      (dictionary) => dictionary.traceGraph.inspector.none,
                    )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.volume,
                )}
              </dt>
              <dd className="mt-0.5 font-medium tabular-nums">
                {formatUsdt(node.volumeUsdt)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.intermediary,
                )}
              </dt>
              <dd className="mt-0.5 font-medium">
                {node.intermediary
                  ? intermediaryLabel(node.intermediary, language)
                  : t(
                      language,
                      (dictionary) => dictionary.traceGraph.inspector.none,
                    )}
              </dd>
            </div>
            {node.usdtTxCount !== undefined && node.usdtTxCount !== null ? (
              <div>
                <dt className="text-muted-foreground">
                  {t(
                    language,
                    (dictionary) => dictionary.traceGraph.inspector.usdtTxCount,
                  )}
                </dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {node.usdtTxCount.toLocaleString()}
                </dd>
              </div>
            ) : null}
            {node.trxTxCountExcl4444 !== undefined &&
            node.trxTxCountExcl4444 !== null ? (
              <div>
                <dt className="text-muted-foreground">
                  {t(
                    language,
                    (dictionary) =>
                      dictionary.traceGraph.inspector.trxTxExcl4444,
                  )}
                </dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {node.trxTxCountExcl4444.toLocaleString()}
                </dd>
              </div>
            ) : null}
          </dl>

          <section>
            <h3 className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {t(
                language,
                (dictionary) => dictionary.traceGraph.inspector.labels,
              )}
            </h3>
            {node.labels.length === 0 ? (
              <p className="mt-1.5 text-muted-foreground">
                {t(
                  language,
                  (dictionary) => dictionary.traceGraph.inspector.noLabels,
                )}
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {node.labels.map((label, index) => (
                  <li
                    key={`${label.tier}:${label.source}:${index}`}
                    className="rounded-lg border bg-background px-2 py-1.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="font-semibold">
                        {tierLabel(label.tier, language)}
                      </span>
                      <span className="text-muted-foreground">
                        {t(
                          language,
                          (dictionary) =>
                            dictionary.traceGraph.inspector.source,
                        )}
                        {': '}
                        <span className="font-medium text-foreground">
                          {label.source}
                        </span>
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {t(
                        language,
                        (dictionary) =>
                          dictionary.traceGraph.inspector.listedAt,
                      )}
                      {': '}
                      {label.listedAt ? (
                        <span className="font-medium text-foreground">
                          {formatListedDate(label.listedAt)}
                        </span>
                      ) : (
                        t(
                          language,
                          (dictionary) =>
                            dictionary.traceGraph.inspector.listedAtUnknown,
                        )
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {t(
                language,
                (dictionary) => dictionary.traceGraph.inspector.rules,
              )}
            </h3>
            <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
              {node.rules.map((rule) => (
                <li
                  key={rule.code}
                  className="flex items-start justify-between gap-2 rounded-lg border bg-background px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold">{rule.code}</span>
                    <p
                      className="mt-0.5 text-[10px] text-muted-foreground"
                      title={rule.summary}
                    >
                      {rule.summary}
                    </p>
                    {rule.metric ? (
                      <p className="mt-0.5 font-mono text-[10px] text-foreground/80">
                        {rule.metric}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 text-right text-[9px] font-semibold uppercase tracking-wider ${
                      rule.triggered === true
                        ? 'text-destructive'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {rule.triggered === null
                      ? t(
                          language,
                          (dictionary) =>
                            dictionary.traceGraph.inspector.ruleIneligible,
                        )
                      : rule.triggered
                        ? t(
                            language,
                            (dictionary) =>
                              dictionary.traceGraph.inspector.triggered,
                          )
                        : t(
                            language,
                            (dictionary) =>
                              dictionary.traceGraph.inspector.notTriggered,
                          )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <p className="text-muted-foreground">
          {t(language, (dictionary) => dictionary.traceGraph.selectionHint)}
        </p>
      )}
    </div>
  );
}
