import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { AlertTriangle, ArrowLeft, ShieldCheck } from 'lucide-react'
import { tronAddressSchema, type WalletDetail } from '@repo/contracts'
import { Button, CopyButton } from '@/components/atom'
import { Sidebar, WalletTraceGraph } from '@/components/organisms'
import {
  bandBadge,
  bandBar,
  cohortBadge,
  cohortLabel,
  formatScore,
  formatUsdt,
  notAvailableLabel,
} from '@/components/organisms/wallets/vocabulary'
import { GraphQLRequestError } from '@/lib/graphql'
import { useWalletDetail } from '@/lib/wallets'
import { t, type SupportedLanguage } from '@/i18n'

export const Route = createFileRoute('/_authenticated/wallets/$address')({
  component: WalletDetailPage,
})

function WalletDetailPage() {
  const { address } = Route.useParams()
  const [language] = useState<SupportedLanguage>('en')
  const [activeNav, setActiveNav] = useState('wallets')
  const [isMobileOpen, setIsMobileOpen] = useState(false)

  const navigate = useNavigate()
  const parsed = tronAddressSchema.safeParse(address)
  const wallet = useWalletDetail(parsed.success ? address : null)
  const failure = wallet.error
  const errorText =
    failure === null || failure === undefined
      ? null
      : failure instanceof GraphQLRequestError && failure.code === 'FORBIDDEN'
        ? 'Your role cannot read this wallet.'
        : failure instanceof GraphQLRequestError &&
            (failure.code === 'UNAUTHORIZED' || failure.code === 'SESSION_REVOKED')
          ? 'Your session expired. Sign in again.'
          : 'Could not load this wallet.'

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        language={language}
        activeNav={activeNav}
        setActiveNav={setActiveNav}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />

      <main className="min-w-0 flex-1 p-6 md:p-8">
        <Link
          to="/wallets"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Wallets
        </Link>

        {!parsed.success ? (
          <div className="mt-6 max-w-2xl">
            <h1 className="font-mono text-base font-semibold tracking-tight">
              {address}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              That is not a TRON address (T…, 34 characters), so there is
              nothing to look up. Check the address and try again.
            </p>
          </div>
        ) : wallet.isLoading ? (
          <p className="mt-6 text-sm text-muted-foreground">Loading wallet…</p>
        ) : errorText ? (
          <p role="alert" className="mt-6 text-sm text-destructive">
            {errorText}
          </p>
        ) : wallet.data === null || wallet.data === undefined ? (
          <div className="mt-6 max-w-2xl rounded-2xl border border-dashed px-6 py-12 text-center">
            <p className="text-sm font-medium">Not screened yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              No screening result is stored for
              <span className="mx-1 font-mono text-xs">{address}</span>.
            </p>
            <Button
              className="mt-4"
              onClick={() => navigate({ to: '/screen', search: { address } })}
            >
              Screen this wallet
            </Button>
          </div>
        ) : (
          <WalletDetailView detail={wallet.data} language={language} />
        )}
      </main>
    </div>
  )
}

function WalletDetailView({
  detail,
  language,
}: {
  detail: WalletDetail
  language: SupportedLanguage
}) {
  const navigate = useNavigate()
  const { wallet, flags, rules, servingSummary, inSnapshot, simulated } = detail
  const score = wallet.score
  const band = wallet.band
  const cohort = servingSummary?.walletClass ?? wallet.walletClass ?? null

  return (
    <>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-mono text-base font-semibold tracking-tight sm:text-lg">
            {wallet.address}
          </h1>
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <span>
              {simulated
                ? t(language, (dictionary) => dictionary.wallet.simulatedSource)
                : t(language, (dictionary) => dictionary.wallet.snapshotSource)}
            </span>
            <CopyButton textToCopy={wallet.address} size="sm" />
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            navigate({ to: '/screen', search: { address: wallet.address } })
          }
        >
          Re-screen
        </Button>
      </div>

      <div className="mt-8 max-w-4xl">
        <section>
          {inSnapshot === false ? (
            <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              {t(language, (dictionary) => dictionary.wallet.unseenInSnapshot)}
            </div>
          ) : score !== null && band !== null ? (
            <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
              <div>
                <p className="text-xs text-muted-foreground">Risk score</p>
                <p className="mt-1 text-5xl font-semibold tabular-nums tracking-tight">
                  {formatScore(score)}
                </p>
              </div>
              <div className="min-w-48 flex-1">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${bandBar[band]}`}
                    style={{
                      width: `${Math.max(score > 0 ? 2 : 0, Math.round(score * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${bandBadge[band]}`}
                  >
                    {band} risk
                  </span>
                  {cohort ? (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${cohortBadge[cohort]}`}
                    >
                      {cohortLabel(cohort, language)}
                    </span>
                  ) : null}
                  {wallet.decisionStatus ? (
                    <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize">
                      {wallet.decisionStatus}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {cohort ? (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${cohortBadge[cohort]}`}
                  >
                    {cohortLabel(cohort, language)}
                  </span>
                ) : null}
                {score !== null ? (
                  <span className="font-mono text-xs text-muted-foreground">
                    p(illicit) = {formatScore(score)}
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {servingSummary && servingSummary.totalTxCount <= 1
                  ? t(
                      language,
                      (dictionary) => dictionary.wallet.insufficientActivity,
                    )
                  : 'Not scored yet — this wallet exists without a screening result.'}
              </p>
            </div>
          )}
        </section>

        <section className="mt-6 border-t pt-6">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Confidence', wallet.confidence ?? notAvailableLabel(language)],
              [
                'Label tier',
                wallet.labelTier?.replace('_', ' ') ?? notAvailableLabel(language),
              ],
              ['Decision', wallet.decisionStatus ?? notAvailableLabel(language)],
              [
                'Analysed',
                wallet.lastAnalysed
                  ? new Date(wallet.lastAnalysed).toLocaleString()
                  : notAvailableLabel(language),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-sm font-medium capitalize">{value}</dd>
              </div>
            ))}
          </dl>

          {servingSummary ? (
            <dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">USDT volume</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {servingSummary.usdtVolume !== null
                    ? formatUsdt(Math.round(servingSummary.usdtVolume))
                    : notAvailableLabel(language)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">USDT txs</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {servingSummary.usdtTxCount.toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  TRX txs (excl. 4444)
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {servingSummary.trxTxCountExcl4444.toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Lifetime</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {servingSummary.txLifetimeDays !== null
                    ? `${servingSummary.txLifetimeDays.toFixed(1)} days`
                    : notAvailableLabel(language)}
                </dd>
              </div>
            </dl>
          ) : null}
        </section>

        {rules && rules.length > 0 ? (
          <section className="mt-6 border-t pt-6">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Rule breakdown (S1–S6)
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {rules.map((rule) => (
                <li
                  key={rule.code}
                  className="flex items-start justify-between gap-2 rounded-xl border bg-muted/15 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold">{rule.code}</span>
                    <p className="mt-0.5 text-muted-foreground">{rule.summary}</p>
                    {rule.metric ? (
                      <p className="mt-0.5 font-mono text-[11px] text-foreground/80">
                        {rule.metric}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 text-right text-[10px] font-semibold uppercase tracking-wider ${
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
        ) : null}

        {score !== null || inSnapshot === true ? (
          <section className="mt-6 border-t pt-6">
            <WalletTraceGraph address={wallet.address} language={language} />
          </section>
        ) : null}

        <section className="mt-6 border-t pt-6">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Flags
          </p>
          {score === null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Not scored yet, so there are no flags.
            </p>
          ) : flags.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {flags.map((flag) => (
                <li key={flag} className="flex items-start gap-2 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              No adverse exposure found.
            </p>
          )}
        </section>

        <div className="mt-6 border-t pt-6">
          <Button onClick={() => navigate({ to: '/wallets' })}>
            Back to wallets
          </Button>
        </div>
      </div>
    </>
  )
}
