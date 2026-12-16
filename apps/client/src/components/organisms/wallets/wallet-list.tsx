import type { WalletListItem } from '@repo/contracts'
import { t, useLanguage } from '@/i18n'
import {
  bandLabel,
  confidenceLabel,
  decisionLabel,
  formatScore,
  notAvailableLabel,
  tierLabel,
} from './vocabulary'

interface WalletListProps {
  nodes: WalletListItem[]
  isLoading?: boolean
  error?: string | null
  /** When set, a row navigates on click and accepts Enter or Space. */
  onSelect?: (address: string) => void
}

const headCell = 'px-4 py-2 text-left font-medium'
const bodyCell = 'px-4 py-3 align-middle'

/**
 * The wallet read model as a table. Every field except the address can be
 * absent: an unscored wallet renders as "not scored", never as a zero, and
 * every enum word comes from the wallet vocabulary, with its
 * missing-value marker when the field is unknown.
 */
export function WalletList({
  nodes,
  isLoading = false,
  error = null,
  onSelect,
}: WalletListProps) {
  const { language } = useLanguage()

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>
  }

  if (isLoading && nodes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t(language, (dictionary) => dictionary.wallets.list.loading)}
      </p>
    )
  }

  if (nodes.length === 0) {
    return (
      <div className="rounded-xl border border-dashed px-6 py-14 text-center">
        <p className="text-sm font-medium">
          {t(language, (dictionary) => dictionary.wallets.list.emptyTitle)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(language, (dictionary) => dictionary.wallets.list.emptyBody)}
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.address)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.score)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.band)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.confidence)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.tier)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.decision)}
            </th>
            <th className={headCell}>
              {t(language, (dictionary) => dictionary.wallets.list.lastAnalysed)}
            </th>
          </tr>
        </thead>
        <tbody>
          {nodes.map((wallet) => (
            <tr
              key={wallet.address}
              className={
                onSelect
                  ? 'group cursor-pointer border-b transition-colors last:border-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none'
                  : 'border-b last:border-0'
              }
              onClick={onSelect ? () => onSelect(wallet.address) : undefined}
              onKeyDown={
                onSelect
                  ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onSelect(wallet.address)
                      }
                    }
                  : undefined
              }
              tabIndex={onSelect ? 0 : undefined}
            >
              <td
                className={`${bodyCell} font-mono text-xs ${
                  onSelect ? 'underline-offset-4 group-hover:underline' : ''
                }`}
              >
                {wallet.address}
              </td>
              <td className={bodyCell}>
                {wallet.score === null ? (
                  <span className="text-muted-foreground">
                    {t(language, (dictionary) => dictionary.wallets.list.notScored)}
                  </span>
                ) : (
                  formatScore(wallet.score)
                )}
              </td>
              <td className={bodyCell}>
                {wallet.band
                  ? bandLabel(wallet.band, language)
                  : notAvailableLabel(language)}
              </td>
              <td className={bodyCell}>
                {wallet.confidence
                  ? confidenceLabel(wallet.confidence, language)
                  : notAvailableLabel(language)}
              </td>
              <td className={bodyCell}>
                {wallet.labelTier
                  ? tierLabel(wallet.labelTier, language)
                  : notAvailableLabel(language)}
              </td>
              <td className={bodyCell}>
                {wallet.decisionStatus
                  ? decisionLabel(wallet.decisionStatus, language)
                  : notAvailableLabel(language)}
              </td>
              <td className={`${bodyCell} text-muted-foreground`}>
                {wallet.lastAnalysed
                  ? new Date(wallet.lastAnalysed).toLocaleDateString()
                  : notAvailableLabel(language)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
