import { useEffect, useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  updateSettingsInputSchema,
  type SettingsChange,
  type UpdateSettingsInput,
  type UserSettings,
} from '@repo/contracts'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from '@/components/atom'
import { GraphQLRequestError } from '@/lib/graphql'
import { usePermissions } from '@/lib/permissions'
import { useSettings, useUpdateSettings } from '@/lib/settings'
import { t, useLanguage, type SupportedLanguage } from '@/i18n'

export const Route = createFileRoute('/_authenticated/settings')({
  component: SettingsPage,
})

type SettingsField = keyof UpdateSettingsInput
type ThresholdErrorKey = 'invalidNumber' | 'invalidRange' | 'moderateExceedsHigh'
type ThresholdErrors = Partial<Record<SettingsField, ThresholdErrorKey>>
type LabelKey = 'highScore' | 'moderateScore' | 'ruleCount' | 'indirectExposure'

interface ThresholdConfig {
  key: SettingsField
  labelKey: LabelKey
  min: number
  max: number
  step: number
  suffix?: boolean
}

const THRESHOLD_FIELDS: readonly ThresholdConfig[] = [
  {
    key: 'highScoreThreshold',
    labelKey: 'highScore',
    min: 0,
    max: 1,
    step: 0.01,
  },
  {
    key: 'moderateScoreThreshold',
    labelKey: 'moderateScore',
    min: 0,
    max: 1,
    step: 0.01,
  },
  {
    key: 'ruleCountThreshold',
    labelKey: 'ruleCount',
    min: 1,
    max: 6,
    step: 1,
  },
  {
    key: 'indirectExposureThreshold',
    labelKey: 'indirectExposure',
    min: 0,
    max: 100,
    step: 0.1,
    suffix: true,
  },
]

type FormValues = Record<SettingsField, string>

function toFormValues(settings: UserSettings): FormValues {
  return {
    highScoreThreshold: String(settings.highScoreThreshold),
    moderateScoreThreshold: String(settings.moderateScoreThreshold),
    ruleCountThreshold: String(settings.ruleCountThreshold),
    indirectExposureThreshold: String(settings.indirectExposureThreshold),
  }
}

function validateForm(form: FormValues): {
  input: UpdateSettingsInput | null
  errors: ThresholdErrors
} {
  const errors: ThresholdErrors = {}
  const numeric: Partial<Record<SettingsField, number>> = {}

  for (const field of THRESHOLD_FIELDS) {
    const raw = form[field.key].trim()
    const value = raw === '' ? Number.NaN : Number(raw)
    if (!Number.isFinite(value)) {
      errors[field.key] = 'invalidNumber'
    } else {
      numeric[field.key] = value
    }
  }

  if (Object.keys(errors).length > 0) {
    return { input: null, errors }
  }

  const candidate: UpdateSettingsInput = {
    highScoreThreshold: numeric.highScoreThreshold as number,
    moderateScoreThreshold: numeric.moderateScoreThreshold as number,
    ruleCountThreshold: numeric.ruleCountThreshold as number,
    indirectExposureThreshold: numeric.indirectExposureThreshold as number,
  }
  const parsed = updateSettingsInputSchema.safeParse(candidate)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0]
      if (typeof key === 'string' && key in candidate) {
        errors[key as SettingsField] = 'invalidRange'
      }
    }
    return { input: null, errors }
  }

  if (
    parsed.data.moderateScoreThreshold > parsed.data.highScoreThreshold
  ) {
    errors.moderateScoreThreshold = 'moderateExceedsHigh'
  }

  return {
    input: Object.keys(errors).length === 0 ? parsed.data : null,
    errors,
  }
}

function isSameSettings(
  input: UpdateSettingsInput,
  settings: UserSettings,
): boolean {
  return (
    input.highScoreThreshold === settings.highScoreThreshold &&
    input.moderateScoreThreshold === settings.moderateScoreThreshold &&
    input.ruleCountThreshold === settings.ruleCountThreshold &&
    input.indirectExposureThreshold === settings.indirectExposureThreshold
  )
}

function loadErrorText(error: unknown, language: SupportedLanguage): string {
  if (error instanceof GraphQLRequestError) {
    if (error.code === 'FORBIDDEN') {
      return t(language, (dictionary) => dictionary.settings.forbidden)
    }
    if (
      error.code === 'UNAUTHORIZED' ||
      error.code === 'SESSION_REVOKED'
    ) {
      return t(language, (dictionary) => dictionary.settings.unauthorized)
    }
  }
  return t(language, (dictionary) => dictionary.settings.loadError)
}

function saveErrorText(error: unknown, language: SupportedLanguage): string {
  if (error instanceof GraphQLRequestError) {
    if (error.code === 'VALIDATION_ERROR') {
      return t(language, (dictionary) => dictionary.settings.invalidRange)
    }
    if (error.code === 'FORBIDDEN') {
      return t(language, (dictionary) => dictionary.settings.forbidden)
    }
    if (
      error.code === 'UNAUTHORIZED' ||
      error.code === 'SESSION_REVOKED'
    ) {
      return t(language, (dictionary) => dictionary.settings.unauthorized)
    }
  }
  return t(language, (dictionary) => dictionary.settings.saveFailed)
}

function historyFieldLabel(field: string, language: SupportedLanguage): string {
  switch (field) {
    case 'highScoreThreshold':
      return t(language, (dictionary) => dictionary.settings.highScore)
    case 'moderateScoreThreshold':
      return t(language, (dictionary) => dictionary.settings.moderateScore)
    case 'ruleCountThreshold':
      return t(language, (dictionary) => dictionary.settings.ruleCount)
    case 'indirectExposureThreshold':
      return t(language, (dictionary) => dictionary.settings.indirectExposure)
    default:
      return field
  }
}

function formatTimestamp(value: string, language: SupportedLanguage): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString(language === 'km' ? 'km-KH' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function SettingsHeading({ language }: { language: SupportedLanguage }) {
  return (
    <div>
      <h1 className="text-lg font-semibold tracking-tight">
        {t(language, (dictionary) => dictionary.settings.title)}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(language, (dictionary) => dictionary.settings.subtitle)}
      </p>
    </div>
  )
}

function SettingsPage() {
  const { language } = useLanguage()
  const { has } = usePermissions()

  if (!has('settings:read')) {
    return (
      <div>
        <SettingsHeading language={language} />
        <Alert variant="destructive" className="mt-6 max-w-2xl">
          <AlertTitle>
            {t(language, (dictionary) => dictionary.settings.forbidden)}
          </AlertTitle>
          <AlertDescription>
            {t(language, (dictionary) => dictionary.settings.forbidden)}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return <SettingsContent />
}

function SettingsContent() {
  const { language } = useLanguage()
  const { has } = usePermissions()
  const query = useSettings()
  const update = useUpdateSettings()
  const settings = query.data?.settings ?? null
  const history = query.data?.history ?? []
  const canUpdate = has('settings:update')

  const [form, setForm] = useState<FormValues | null>(() =>
    settings ? toFormValues(settings) : null,
  )

  useEffect(() => {
    if (settings) {
      setForm((current) => current ?? toFormValues(settings))
    }
  }, [settings])

  if (query.isLoading && !query.data) {
    return (
      <div>
        <SettingsHeading language={language} />
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.settings.loading)}
        </p>
      </div>
    )
  }

  if (query.error) {
    return (
      <div>
        <SettingsHeading language={language} />
        <div className="mt-6 max-w-2xl">
          <p role="alert" className="text-sm text-destructive">
            {loadErrorText(query.error, language)}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            {t(language, (dictionary) => dictionary.settings.retry)}
          </Button>
        </div>
      </div>
    )
  }

  if (!query.data || !settings) {
    return (
      <div>
        <SettingsHeading language={language} />
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.settings.loading)}
        </p>
      </div>
    )
  }

  const validation = form
    ? validateForm(form)
    : { input: null, errors: {} as ThresholdErrors }
  const canSave = Boolean(
    canUpdate &&
      settings &&
      validation.input &&
      !isSameSettings(validation.input, settings) &&
      !update.isPending,
  )

  function updateField(key: SettingsField, value: string) {
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || !validation.input) {
      return
    }
    try {
      const updated = await update.mutateAsync(validation.input)
      setForm(toFormValues(updated))
      toast.success(t(language, (dictionary) => dictionary.settings.saved))
    } catch (error) {
      toast.error(saveErrorText(error, language))
    }
  }

  return (
    <div>
      <SettingsHeading language={language} />

      <section className="mt-8 max-w-3xl">
        <h2 className="text-sm font-semibold tracking-tight">
          {t(language, (dictionary) => dictionary.settings.thresholdsHeading)}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {t(language, (dictionary) => dictionary.settings.defaultsHint)}
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-6">
          <div className="grid gap-5 sm:grid-cols-2">
            {THRESHOLD_FIELDS.map((field) => {
              const errorKey = validation.errors[field.key]
              const id = field.key
              const value = form ? form[field.key] : ''
              return (
                <Field key={field.key} data-invalid={Boolean(errorKey)}>
                  <FieldLabel htmlFor={id}>
                    {t(
                      language,
                      (dictionary) => dictionary.settings[field.labelKey],
                    )}
                  </FieldLabel>
                  <div
                    className={
                      field.suffix ? 'flex items-center gap-2' : undefined
                    }
                  >
                    <Input
                      id={id}
                      name={id}
                      type="number"
                      inputMode={field.step === 1 ? 'numeric' : 'decimal'}
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      disabled={!canUpdate || update.isPending}
                      onChange={(event) =>
                        updateField(field.key, event.target.value)
                      }
                      aria-invalid={Boolean(errorKey)}
                      aria-describedby={errorKey ? `${id}-error` : undefined}
                      className="font-mono"
                    />
                    {field.suffix ? (
                      <span className="text-sm text-muted-foreground">
                        {t(
                          language,
                          (dictionary) => dictionary.settings.percent,
                        )}
                      </span>
                    ) : null}
                  </div>
                  {errorKey ? (
                    <FieldError id={`${id}-error`} role="alert">
                      {t(language, (dictionary) => dictionary.settings[errorKey])}
                    </FieldError>
                  ) : null}
                </Field>
              )
            })}
          </div>

          <p className="text-xs text-muted-foreground">
            {t(language, (dictionary) => dictionary.settings.bandHint)}
          </p>

          <div>
            <Button type="submit" disabled={!canSave}>
              {update.isPending
                ? t(language, (dictionary) => dictionary.settings.saving)
                : t(language, (dictionary) => dictionary.settings.save)}
            </Button>
          </div>
        </form>
      </section>

      <section className="mt-10 max-w-4xl">
        <h2 className="text-sm font-semibold tracking-tight">
          {t(language, (dictionary) => dictionary.settings.historyHeading)}
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t(language, (dictionary) => dictionary.settings.noHistory)}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">
                    {t(language, (dictionary) => dictionary.settings.field)}
                  </th>
                  <th className="px-4 py-2 text-left font-medium">
                    {t(language, (dictionary) => dictionary.settings.change)}
                  </th>
                  <th className="px-4 py-2 text-left font-medium">
                    {t(language, (dictionary) => dictionary.settings.actor)}
                  </th>
                  <th className="px-4 py-2 text-left font-medium">
                    {t(language, (dictionary) => dictionary.settings.when)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((change: SettingsChange) => (
                  <tr key={change.id} className="border-b last:border-0">
                    <td className="px-4 py-3 align-middle">
                      {historyFieldLabel(change.field, language)}
                    </td>
                    <td className="px-4 py-3 align-middle font-mono text-xs">
                      {change.oldValue} → {change.newValue}
                    </td>
                    <td className="px-4 py-3 align-middle">
                      {change.actorName ?? change.actorId}
                    </td>
                    <td className="px-4 py-3 align-middle text-muted-foreground">
                      {formatTimestamp(change.changedAt, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
