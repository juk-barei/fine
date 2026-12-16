import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  MIN_CLEAR_RATIONALE,
  type DecisionOutcome,
  type DecisionRecord,
} from '@repo/contracts'
import { Button, Label, Textarea } from '@/components/atom'
import { GraphQLRequestError } from '@/lib/graphql'
import { usePermissions } from '@/lib/permissions'
import { useRecordDecision, useWalletDecisions } from '@/lib/decisions'
import { t, useLanguage, type SupportedLanguage } from '@/i18n'
import { decisionLabel } from './vocabulary'

const MAX_RATIONALE_LENGTH = 2000

export interface DecisionPanelProps {
  address: string
}

function actorText(record: DecisionRecord): string {
  const name = record.actorName?.trim()
  const email = record.actorEmail?.trim()
  if (name && email) return `${name} (${email})`
  return name || email || record.actorId
}

function formatDecisionTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
}

function rationaleText(
  record: DecisionRecord,
  language: SupportedLanguage,
): string {
  const rationale = record.rationale.trim()
  return rationale
    ? record.rationale
    : t(language, (dictionary) => dictionary.decisions.emptyRationale)
}

function decisionErrorMessage(
  error: unknown,
  language: SupportedLanguage,
): string {
  if (error instanceof GraphQLRequestError) {
    if (error.code === 'VALIDATION_ERROR') {
      const serverMessage = error.message.trim()
      return (
        serverMessage ||
        t(language, (dictionary) => dictionary.decisions.validationError)
      )
    }
    if (error.code === 'FORBIDDEN') {
      return t(language, (dictionary) => dictionary.decisions.forbidden)
    }
    if (error.code === 'NOT_FOUND') {
      return t(language, (dictionary) => dictionary.decisions.notFound)
    }
  }
  return t(language, (dictionary) => dictionary.decisions.saveFailed)
}

export function DecisionPanel({ address }: DecisionPanelProps) {
  const { language } = useLanguage()
  const { has } = usePermissions()
  const canDecide = has('decision:create')

  const decisions = useWalletDecisions(address)
  const recordDecision = useRecordDecision(address)

  const [rationale, setRationale] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pendingDecision, setPendingDecision] =
    useState<DecisionOutcome | null>(null)

  const records = decisions.data ?? []
  const latest = records[0] ?? null
  const isPending = pendingDecision !== null || recordDecision.isPending === true

  async function submit(decision: DecisionOutcome) {
    if (!canDecide || isPending) return

    const trimmed = rationale.trim()
    setError(null)

    if (decision === 'cleared' && trimmed.length < MIN_CLEAR_RATIONALE) {
      setError(
        t(language, (dictionary) => dictionary.decisions.clearTooShort, {
          min: MIN_CLEAR_RATIONALE,
        }),
      )
      return
    }

    setPendingDecision(decision)
    try {
      await recordDecision.mutateAsync({ decision, rationale: trimmed })
      toast.success(
        decision === 'cleared'
          ? t(language, (dictionary) => dictionary.decisions.successCleared)
          : t(language, (dictionary) => dictionary.decisions.successFlagged),
      )
      setRationale('')
    } catch (failure) {
      const message = decisionErrorMessage(failure, language)
      setError(message)
      toast.error(message)
    } finally {
      setPendingDecision(null)
    }
  }

  return (
    <section>
      <h2 className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {t(language, (dictionary) => dictionary.decisions.heading)}
      </h2>

      {decisions.isLoading ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.decisions.loading)}
        </p>
      ) : decisions.error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {t(language, (dictionary) => dictionary.decisions.loadFailed)}
        </p>
      ) : latest ? (
        <div className="mt-3 rounded-xl border bg-muted/15 p-4">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {t(language, (dictionary) => dictionary.decisions.latest)}
          </p>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
            <p className="text-sm font-semibold capitalize">
              {decisionLabel(latest.decision, language)}
            </p>
            <div className="space-y-0.5 text-right text-xs text-muted-foreground">
              <p>
                {t(language, (dictionary) => dictionary.decisions.actor)}:{' '}
                {actorText(latest)}
              </p>
              <p>
                {t(language, (dictionary) => dictionary.decisions.decidedAt)}:{' '}
                {formatDecisionTime(latest.createdAt)}
              </p>
            </div>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm">
            {rationaleText(latest, language)}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.decisions.noDecisions)}
        </p>
      )}

      {records.length > 1 ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">
            {t(language, (dictionary) => dictionary.decisions.history)}
          </p>
          <ul className="mt-2 space-y-2">
            {records.slice(1).map((record) => (
              <li
                key={record.id}
                className="rounded-xl border px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold capitalize">
                    {decisionLabel(record.decision, language)}
                  </span>
                  <span className="text-muted-foreground">
                    {actorText(record)} · {formatDecisionTime(record.createdAt)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                  {rationaleText(record, language)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-5 rounded-xl border p-4">
        <Label htmlFor="decision-rationale">
          {t(language, (dictionary) => dictionary.decisions.rationaleLabel)}
        </Label>
        <Textarea
          id="decision-rationale"
          className="mt-2"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          placeholder={t(
            language,
            (dictionary) => dictionary.decisions.rationalePlaceholder,
          )}
          maxLength={MAX_RATIONALE_LENGTH}
          disabled={!canDecide || isPending}
          aria-invalid={error !== null}
          aria-describedby="decision-rationale-hint"
        />
        <p
          id="decision-rationale-hint"
          className="mt-1.5 text-xs text-muted-foreground"
        >
          {t(language, (dictionary) => dictionary.decisions.rationaleHint, {
            min: MIN_CLEAR_RATIONALE,
          })}
        </p>

        {!canDecide ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t(
              language,
              (dictionary) => dictionary.decisions.permissionDenied,
            )}
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="destructive"
            onClick={() => void submit('flagged')}
            disabled={!canDecide || isPending}
          >
            {pendingDecision === 'flagged' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : null}
            {pendingDecision === 'flagged'
              ? t(language, (dictionary) => dictionary.decisions.flagging)
              : t(language, (dictionary) => dictionary.decisions.flag)}
          </Button>
          <Button
            variant="outline"
            onClick={() => void submit('cleared')}
            disabled={!canDecide || isPending}
          >
            {pendingDecision === 'cleared' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : null}
            {pendingDecision === 'cleared'
              ? t(language, (dictionary) => dictionary.decisions.clearing)
              : t(language, (dictionary) => dictionary.decisions.clear)}
          </Button>
        </div>
      </div>
    </section>
  )
}
