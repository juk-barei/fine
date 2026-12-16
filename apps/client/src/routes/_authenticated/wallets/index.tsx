import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Download, ScanSearch } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { DecisionStatus } from '@repo/contracts'
import { Button, FilterPill } from '@/components/atom'
import { WalletList } from '@/components/organisms'
import { downloadDossierArchive } from '@/lib/dossiers'
import { GraphQLRequestError } from '@/lib/graphql'
import { usePermissions } from '@/lib/permissions'
import { useWallets } from '@/lib/wallets'
import {
  t,
  useLanguage,
  type SupportedLanguage,
  type TranslationSchema,
} from '@/i18n'

export const Route = createFileRoute('/_authenticated/wallets/')({
  component: WalletsPage,
})

const PAGE_SIZE = 20

function describeFailure(
  failure: unknown,
  language: SupportedLanguage,
): string | null {
  if (failure === null || failure === undefined) return null
  if (failure instanceof GraphQLRequestError) {
    if (failure.code === 'FORBIDDEN') {
      return t(language, (d) => d.walletsList.forbidden)
    }
    if (failure.code === 'UNAUTHORIZED' || failure.code === 'SESSION_REVOKED') {
      return t(language, (d) => d.walletsList.unauthorized)
    }
  }
  return t(language, (d) => d.walletsList.loadError)
}

function WalletsPage() {
  const { language } = useLanguage()
  const { has } = usePermissions()
  const navigate = useNavigate()
  const [status, setStatus] = useState<DecisionStatus | null>(null)
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const wallets = useWallets(PAGE_SIZE, offset, status)

  const nodes = wallets.data?.nodes ?? []
  const total = wallets.data?.total ?? 0
  const start = total === 0 ? 0 : offset + 1
  const end = Math.min(offset + nodes.length, total)
  const errorText = describeFailure(wallets.error, language)

  const applyStatus = (next: DecisionStatus | null) => {
    setStatus(next)
    setOffset(0)
    setExportError(null)
  }

  const handleExport = async () => {
    if (exporting) return
    setExportError(null)
    if (total === 0) {
      const message = t(language, (d) => d.walletsList.exportEmpty)
      setExportError(message)
      toast.error(message)
      return
    }
    setExporting(true)
    try {
      await downloadDossierArchive(status)
      toast.success(t(language, (d) => d.walletsList.exportSuccess))
    } catch (error) {
      const message =
        (error as { code?: string } | null)?.code === 'NO_DATA'
          ? t(language, (d) => d.walletsList.exportEmpty)
          : t(language, (d) => d.walletsList.exportFailed)
      setExportError(message)
      toast.error(message)
    } finally {
      setExporting(false)
    }
  }

  const filters: Array<{
    value: DecisionStatus | null
    label: (d: TranslationSchema) => string
  }> = [
    { value: null, label: (d) => d.walletsList.filterAll },
    { value: 'open', label: (d) => d.walletsList.filterOpen },
    { value: 'flagged', label: (d) => d.walletsList.filterFlagged },
    { value: 'cleared', label: (d) => d.walletsList.filterCleared },
  ]

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {t(language, (d) => d.walletsList.title)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(language, (d) => d.walletsList.subtitle)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {has('wallet:create') ? (
            <Button onClick={() => navigate({ to: '/screen' })}>
              <ScanSearch className="h-4 w-4" />
              {t(language, (d) => d.walletsList.screenWallet)}
            </Button>
          ) : null}
          {has('dossier:export') ? (
            <Button
              variant="outline"
              onClick={() => void handleExport()}
              disabled={exporting}
            >
              <Download className="h-4 w-4" />
              {exporting
                ? t(language, (d) => d.walletsList.exportingArchive)
                : t(language, (d) => d.walletsList.exportArchive)}
            </Button>
          ) : null}
        </div>
      </div>

      <div
        role="group"
        aria-label={t(language, (d) => d.walletsList.filterLabel)}
        className="mt-6 flex flex-wrap items-center gap-2"
      >
        {filters.map((filter) => (
          <FilterPill
            key={filter.value ?? 'all'}
            label={t(language, filter.label)}
            isActive={status === filter.value}
            onClick={() => applyStatus(filter.value)}
          />
        ))}
      </div>

      {exportError ? (
        <p role="status" className="mt-3 text-sm text-destructive">
          {exportError}
        </p>
      ) : null}

      <div className="mt-4">
        {errorText ? (
          <div className="flex items-center gap-3">
            <p className="text-sm text-destructive">{errorText}</p>
            <Button variant="outline" size="sm" onClick={() => void wallets.refetch()}>
              {t(language, (d) => d.walletsList.retry)}
            </Button>
          </div>
        ) : (
          <WalletList
            nodes={nodes}
            isLoading={wallets.isLoading}
            onSelect={(address) =>
              navigate({ to: '/wallets/$address', params: { address } })
            }
          />
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <p>
          {t(language, (d) => d.walletsList.showingRange, {
            start,
            end,
            total,
          })}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            {t(language, (d) => d.walletsList.previous)}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={end >= total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            {t(language, (d) => d.walletsList.next)}
          </Button>
        </div>
      </div>
    </div>
  )
}
