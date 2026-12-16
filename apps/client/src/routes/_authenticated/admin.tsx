import { createFileRoute } from '@tanstack/react-router'
import type { AdminMetrics } from '@repo/contracts'
import { Loader2, RefreshCw, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/atom'
import { GraphQLRequestError } from '@/lib/graphql'
import { usePermissions } from '@/lib/permissions'
import { useAdminMetrics, useRefreshIndexStats } from '@/lib/admin'
import { t, useLanguage, type SupportedLanguage } from '@/i18n'

export const Route = createFileRoute('/_authenticated/admin')({
  component: AdminPage,
})

const panelClass = 'rounded-2xl border border-border/70 bg-card/40 p-5'
const headingClass = 'text-sm font-semibold tracking-tight'
const labelClass = 'text-xs text-muted-foreground'
const headCell = 'px-3 py-2 text-left font-medium'
const bodyCell = 'px-3 py-2.5 align-top'

function isForbidden(error: unknown): boolean {
  return (
    error instanceof GraphQLRequestError &&
    (error.code === 'FORBIDDEN' ||
      error.code === 'UNAUTHORIZED' ||
      error.code === 'SESSION_REVOKED')
  )
}

function loadErrorText(error: unknown, language: SupportedLanguage): string {
  if (isForbidden(error)) {
    return t(language, (dictionary) => dictionary.admin.forbidden)
  }
  return t(language, (dictionary) => dictionary.admin.loadError)
}

function formatNumber(value: number): string {
  return value.toLocaleString()
}

function formatMs(value: number | null, none: string): string {
  return value === null ? none : `${value.toFixed(1)} ms`
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString()
}

function AdminPage() {
  const { language } = useLanguage()
  const { has, isLoading } = usePermissions()

  if (isLoading) return null

  if (!has('admin:read')) {
    return (
      <div
        role="alert"
        className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center"
      >
        <ShieldAlert className="h-10 w-10 text-muted-foreground" />
        <h2 className="text-lg font-semibold text-foreground">
          {t(language, (dictionary) => dictionary.admin.forbidden)}
        </h2>
      </div>
    )
  }

  return <AdminMetricsContent />
}

function AdminMetricsContent() {
  const { language } = useLanguage()
  const metrics = useAdminMetrics()

  const title = t(language, (dictionary) => dictionary.admin.title)
  const subtitle = t(language, (dictionary) => dictionary.admin.subtitle)

  return (
    <div>
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      {metrics.isLoading ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.admin.loading)}
        </p>
      ) : metrics.error ? (
        <div className="mt-6 rounded-xl border border-destructive/40 bg-card/40 px-5 py-4">
          <div role="alert" className="text-sm text-destructive">
            {loadErrorText(metrics.error, language)}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void metrics.refetch()}
          >
            {t(language, (dictionary) => dictionary.admin.retry)}
          </Button>
        </div>
      ) : metrics.data ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <LatencyPanel metrics={metrics.data} />
          <IndexPanel metrics={metrics.data} />
          <IngestionRunsPanel metrics={metrics.data} />
          <DbQueryStatsPanel metrics={metrics.data} />
          <ModelRunsPanel metrics={metrics.data} />
          <SourceRotationsPanel metrics={metrics.data} />
        </div>
      ) : null}
    </div>
  )
}

function LatencyPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  const none = t(language, (dictionary) => dictionary.admin.none)
  return (
    <section className={panelClass}>
      <h2 className={headingClass}>
        {t(language, (dictionary) => dictionary.admin.latency)}
      </h2>
      <dl className="mt-4 grid grid-cols-3 gap-4">
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.p50)}
          </dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatMs(metrics.latency.p50Ms, none)}
          </dd>
        </div>
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.p95)}
          </dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatMs(metrics.latency.p95Ms, none)}
          </dd>
        </div>
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.samples)}
          </dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(metrics.latency.sampleCount)}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function IndexPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  const refresh = useRefreshIndexStats()

  const handleRefresh = async () => {
    try {
      await refresh.mutateAsync()
      toast.success(
        t(language, (dictionary) => dictionary.admin.refreshSuccess),
      )
    } catch (failure) {
      toast.error(
        isForbidden(failure)
          ? t(language, (dictionary) => dictionary.admin.forbidden)
          : t(language, (dictionary) => dictionary.admin.refreshFailed),
      )
    }
  }

  const none = t(language, (dictionary) => dictionary.admin.none)
  const index = metrics.index

  return (
    <section className={panelClass}>
      <div className="flex items-start justify-between gap-3">
        <h2 className={headingClass}>
          {t(language, (dictionary) => dictionary.admin.index)}
        </h2>
        <Button
          variant="outline"
          size="sm"
          disabled={refresh.isPending}
          onClick={() => void handleRefresh()}
        >
          {refresh.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {t(language, (dictionary) =>
            refresh.isPending
              ? dictionary.admin.refreshing
              : dictionary.admin.refreshIndex,
          )}
        </Button>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.walletCount)}
          </dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(index.walletCount)}
          </dd>
        </div>
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.hopCount)}
          </dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(index.hopCount)}
          </dd>
        </div>
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.snapshot)}
          </dt>
          <dd className="mt-1 font-mono text-xs">
            {index.snapshotId ?? none}
          </dd>
        </div>
        <div>
          <dt className={labelClass}>
            {t(language, (dictionary) => dictionary.admin.updated)}
          </dt>
          <dd className="mt-1 text-xs">
            {index.updatedAt
              ? formatDate(index.updatedAt)
              : t(language, (dictionary) => dictionary.admin.notRecorded)}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  const { language } = useLanguage()
  return (
    <tr>
      <td
        colSpan={colSpan}
        className="px-3 py-8 text-center text-sm text-muted-foreground"
      >
        {t(language, (dictionary) => dictionary.admin.empty)}
      </td>
    </tr>
  )
}

function IngestionRunsPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  const none = t(language, (dictionary) => dictionary.admin.none)
  return (
    <section className={`${panelClass} lg:col-span-2`}>
      <h2 className={headingClass}>
        {t(language, (dictionary) => dictionary.admin.ingestionRuns)}
      </h2>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.source)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.status)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.rows)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.duration)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.started)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.finished)}
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.ingestionRuns.length === 0 ? (
              <EmptyRow colSpan={6} />
            ) : (
              metrics.ingestionRuns.map((run) => (
                <tr key={run.id} className="border-b last:border-0">
                  <td className={bodyCell}>{run.source}</td>
                  <td className={bodyCell}>{run.status}</td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatNumber(run.rows)}
                  </td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatMs(run.durationMs, none)}
                  </td>
                  <td className={`${bodyCell} text-xs`}>
                    {formatDate(run.startedAt)}
                  </td>
                  <td className={`${bodyCell} text-xs`}>
                    {run.finishedAt ? formatDate(run.finishedAt) : none}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function DbQueryStatsPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  const none = t(language, (dictionary) => dictionary.admin.none)
  return (
    <section className={panelClass}>
      <h2 className={headingClass}>
        {t(language, (dictionary) => dictionary.admin.dbQueryStats)}
      </h2>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.query)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.count)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.avgMs)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.maxMs)}
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.dbQueryStats.length === 0 ? (
              <EmptyRow colSpan={4} />
            ) : (
              metrics.dbQueryStats.map((stat) => (
                <tr key={stat.label} className="border-b last:border-0">
                  <td className={bodyCell}>{stat.label}</td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatNumber(stat.queryCount)}
                  </td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatMs(stat.avgDurationMs, none)}
                  </td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatMs(stat.maxDurationMs, none)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function ModelRunsPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  const none = t(language, (dictionary) => dictionary.admin.none)
  return (
    <section className={`${panelClass} lg:col-span-2`}>
      <h2 className={headingClass}>
        {t(language, (dictionary) => dictionary.admin.modelRuns)}
      </h2>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.modelVersion)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.wallets)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.duration)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.started)}
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.modelRuns.length === 0 ? (
              <EmptyRow colSpan={4} />
            ) : (
              metrics.modelRuns.map((run) => (
                <tr key={run.id} className="border-b last:border-0">
                  <td className={bodyCell}>{run.modelVersion}</td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatNumber(run.walletCount)}
                  </td>
                  <td className={`${bodyCell} tabular-nums`}>
                    {formatMs(run.durationMs, none)}
                  </td>
                  <td className={`${bodyCell} text-xs`}>
                    {formatDate(run.startedAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function SourceRotationsPanel({
  metrics,
}: {
  metrics: AdminMetrics
}) {
  const { language } = useLanguage()
  return (
    <section className={`${panelClass} lg:col-span-2`}>
      <h2 className={headingClass}>
        {t(language, (dictionary) => dictionary.admin.sourceRotations)}
      </h2>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.from)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.to)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.reason)}
              </th>
              <th className={headCell}>
                {t(language, (dictionary) => dictionary.admin.occurred)}
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.sourceRotations.length === 0 ? (
              <EmptyRow colSpan={4} />
            ) : (
              metrics.sourceRotations.map((rotation) => (
                <tr key={rotation.id} className="border-b last:border-0">
                  <td className={bodyCell}>{rotation.fromSource}</td>
                  <td className={bodyCell}>{rotation.toSource}</td>
                  <td className={bodyCell}>{rotation.reason}</td>
                  <td className={`${bodyCell} text-xs`}>
                    {formatDate(rotation.occurredAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
