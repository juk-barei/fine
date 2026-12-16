import { useState, type FormEvent } from 'react'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { ArrowRight, Loader2 } from 'lucide-react'
import { tronAddressSchema, type WalletScreening } from '@repo/contracts'
import { Button, Input, LanguageToggle } from '@/components/atom'
import {
  bandBadge,
  bandBar,
  cohortBadge,
  cohortLabel,
  decisionLabel,
  formatScore,
} from '@/components/organisms/wallets/vocabulary'
import { GraphQLRequestError } from '@/lib/graphql'
import { getSession } from '@/lib/auth'
import { usePreviewWallet } from '@/lib/wallets'
import { getTranslation, t, useLanguage } from '@/i18n'

export const Route = createFileRoute('/')({
  beforeLoad: async () => {
    const { data } = await getSession()
    if (data) {
      throw redirect({ to: '/wallets' })
    }
  },
  component: Landing,
})

function Landing() {
  const { language } = useLanguage()
  const dict = getTranslation(language)
  const [address, setAddress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const preview = usePreviewWallet()
  const result = preview.data ?? null

  const steps = [
    {
      n: '01',
      title: t(language, (dictionary) => dictionary.landing.steps.screenTitle),
      body: t(language, (dictionary) => dictionary.landing.steps.screenBody),
    },
    {
      n: '02',
      title: t(language, (dictionary) => dictionary.landing.steps.traceTitle),
      body: t(language, (dictionary) => dictionary.landing.steps.traceBody),
    },
    {
      n: '03',
      title: t(language, (dictionary) => dictionary.landing.steps.exportTitle),
      body: t(language, (dictionary) => dictionary.landing.steps.exportBody),
    },
  ]

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = tronAddressSchema.safeParse(address)
    if (!parsed.success) {
      setError(
        t(language, (dictionary) => dictionary.landing.addressInvalid),
      )
      return
    }
    setError(null)
    preview.mutate(parsed.data)
  }

  const previewError =
    preview.error instanceof GraphQLRequestError &&
    preview.error.code === 'VALIDATION_ERROR'
      ? t(language, (dictionary) => dictionary.landing.serverValidationFailed)
      : preview.error
        ? t(language, (dictionary) => dictionary.landing.screeningFailed)
        : null

  return (
    <div className="min-h-screen bg-[radial-gradient(70%_55%_at_50%_0%,rgba(255,255,255,0.07),transparent_100%)]">
      <header className="border-b border-border/70">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <span className="size-2 rounded-full bg-foreground" />
            <span className="text-sm font-medium tracking-tight">
              {dict.brand.productName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Button variant="ghost" size="sm" asChild>
              <Link to="/sign-in" search={{ redirect: '/wallets' }}>
                {t(language, (dictionary) => dictionary.landing.signIn)}
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-16">
        <section className="grid gap-12 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
          <div>
            <span className="inline-flex w-fit items-center rounded-md border border-border/80 px-2 py-0.5 text-xs text-muted-foreground">
              {t(language, (dictionary) => dictionary.landing.badge)}
            </span>
            <h1 className="mt-6 text-5xl font-semibold tracking-tight text-balance sm:text-6xl">
              {t(language, (dictionary) => dictionary.landing.title)}
            </h1>
            <p className="mt-5 max-w-sm text-base text-muted-foreground">
              {t(language, (dictionary) => dictionary.landing.subtitle)}
            </p>

            <form onSubmit={submit} className="mt-9 max-w-md" noValidate>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card/40 p-1.5 pl-4">
                <Input
                  aria-label={t(language, (dictionary) => dictionary.landing.addressLabel)}
                  placeholder={t(
                    language,
                    (dictionary) => dictionary.landing.addressPlaceholder,
                  )}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  autoComplete="off"
                  className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
                />
                <Button
                  type="submit"
                  className="shrink-0"
                  disabled={preview.isPending}
                >
                  {preview.isPending ? (
                    <>
                      <Loader2 className="animate-spin" />
                      {t(language, (dictionary) => dictionary.landing.screening)}
                    </>
                  ) : (
                    <>
                      {t(language, (dictionary) => dictionary.landing.screen)}
                      <ArrowRight />
                    </>
                  )}
                </Button>
              </div>
              {error || previewError ? (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  {error ?? previewError}
                </p>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t(language, (dictionary) => dictionary.landing.noAccountHint)}
                </p>
              )}
            </form>

            <p className="mt-4 text-xs text-muted-foreground">
              {t(language, (dictionary) => dictionary.landing.stats)}
            </p>
          </div>

          {result ? null : (
            <div className="relative hidden lg:block">
              <svg
                viewBox="0 0 420 300"
                className="w-full text-white/25"
                role="img"
                aria-label={t(language, (dictionary) => dictionary.landing.graphLabel)}
              >
                <g stroke="currentColor" strokeWidth="1.25">
                  <line x1="70" y1="210" x2="150" y2="140" />
                  <line x1="150" y1="140" x2="240" y2="190" />
                  <line x1="240" y1="190" x2="330" y2="110" />
                  <line x1="110" y1="80" x2="150" y2="140" />
                  <line x1="240" y1="190" x2="290" y2="245" />
                  <line x1="150" y1="140" x2="330" y2="110" />
                </g>
                <g className="fill-card" stroke="currentColor" strokeWidth="1.25">
                  <circle cx="70" cy="210" r="9" />
                  <circle cx="150" cy="140" r="8" />
                  <circle cx="240" cy="190" r="8" />
                  <circle cx="110" cy="80" r="7" />
                  <circle cx="290" cy="245" r="7" />
                </g>
                <circle cx="330" cy="110" r="20" className="fill-none stroke-white/25" />
                <circle cx="330" cy="110" r="10" className="fill-foreground" />
                <text
                  x="330"
                  y="88"
                  textAnchor="middle"
                  className="fill-muted-foreground text-[10px] tracking-wide"
                >
                  {t(language, (dictionary) => dictionary.landing.graphEndpoint)}
                </text>
              </svg>
            </div>
          )}
        </section>

        {result ? <PreviewResult result={result} /> : null}

        <section className="mt-12 grid gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 sm:grid-cols-3">
          {steps.map((step) => (
            <div key={step.n} className="bg-background p-6">
              <span className="font-mono text-[11px] text-muted-foreground">{step.n}</span>
              <h2 className="mt-3 text-sm font-medium">{step.title}</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">{step.body}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  )
}

const BAND_RISK_KEY = {
  high: 'riskHigh',
  moderate: 'riskModerate',
  low: 'riskLow',
} as const

function PreviewResult({ result }: { result: WalletScreening }) {
  const { language } = useLanguage()
  const { wallet, flags, rules, servingSummary, inSnapshot, simulated } = result
  const band = wallet.band
  const score = wallet.score
  const cohort = servingSummary?.walletClass ?? wallet.walletClass ?? null

  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/40">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 px-6 py-4">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {t(language, (dictionary) => dictionary.landing.preview.heading)}
          </p>
          <p className="mt-1 truncate font-mono text-sm">{wallet.address}</p>
        </div>
        {simulated ? (
          <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">
            {t(language, (dictionary) => dictionary.landing.preview.simulated)}
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {t(language, (dictionary) => dictionary.landing.preview.phase1Snapshot)}
          </span>
        )}
      </header>

      <div className="px-6 py-6">
        {inSnapshot === false ? (
          <p className="text-sm text-muted-foreground">
            {t(language, (dictionary) => dictionary.wallet.unseenInSnapshot)}
          </p>
        ) : band !== null && score !== null ? (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            <div>
              <p className="text-xs text-muted-foreground">
                {t(language, (dictionary) => dictionary.landing.preview.riskScore)}
              </p>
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
                  {t(language, (dictionary) => dictionary.wallet[BAND_RISK_KEY[band]])}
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
                    {decisionLabel(wallet.decisionStatus, language)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {cohort ? (
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${cohortBadge[cohort]}`}
              >
                {cohortLabel(cohort, language)}
              </span>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {servingSummary && servingSummary.totalTxCount <= 1
                ? t(language, (dictionary) => dictionary.wallet.insufficientActivity)
                : t(language, (dictionary) => dictionary.wallet.notScoredYet)}
            </p>
          </div>
        )}

        {rules && rules.length > 0 ? (
          <div className="mt-6 border-t pt-6">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              {t(language, (dictionary) => dictionary.landing.preview.ruleBreakdown)}
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {rules.map((rule) => (
                <li
                  key={rule.code}
                  className="flex items-start justify-between gap-2 rounded-xl border bg-background/60 px-3 py-2 text-xs"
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
          </div>
        ) : null}

        <div className="mt-6 border-t pt-6">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {t(language, (dictionary) => dictionary.landing.preview.fundFlow)}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {t(language, (dictionary) => dictionary.landing.preview.signInToTrace)}
          </p>
        </div>

        <div className="mt-6 border-t pt-6">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {t(language, (dictionary) => dictionary.landing.preview.flags)}
          </p>
          {flags.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {flags.map((flag) => (
                <li key={flag} className="text-sm">
                  {flag}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              {t(language, (dictionary) => dictionary.landing.preview.noAdverseExposure)}
            </p>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-6 py-4">
        <p className="text-xs text-muted-foreground">
          {t(language, (dictionary) => dictionary.landing.preview.previewOnly)}
        </p>
        <Button asChild>
          <Link to="/sign-in" search={{ redirect: '/wallets' }}>
            {t(language, (dictionary) => dictionary.landing.preview.signInToSave)}
            <ArrowRight />
          </Link>
        </Button>
      </footer>
    </section>
  )
}
