import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  WALLET_GRAPH_DEFAULT_DEPTH,
  WALLET_GRAPH_DEFAULT_MIN_VALUE_USDT,
  walletDetailSchema,
  walletPageSchema,
  walletScreeningSchema,
  walletTraceGraphSchema,
  type DecisionStatus,
  type WalletDetail,
  type WalletPage,
  type WalletScreening,
  type WalletTraceGraph,
} from '@repo/contracts'
import { graphqlRequest } from './graphql'

const WALLETS_QUERY = `
  query Wallets($limit: Int, $offset: Int, $status: DecisionStatus) {
    wallets(limit: $limit, offset: $offset, status: $status) {
      total
      nodes {
        address
        score
        band
        confidence
        labelTier
        decisionStatus
        walletClass
        triggeredRuleCount
        lastAnalysed
      }
    }
  }
`

/** The wallet read model, validated against the shared contract on arrival. */
export function useWallets(
  limit = 50,
  offset = 0,
  status: DecisionStatus | null = null,
) {
  return useQuery({
    queryKey: ['wallets', limit, offset, status],
    queryFn: async (): Promise<WalletPage> => {
      const data = await graphqlRequest<{ wallets: unknown }>(WALLETS_QUERY, {
        limit,
        offset,
        status,
      })
      return walletPageSchema.parse(data.wallets)
    },
    placeholderData: (previous) => previous,
  })
}

const WALLET_DETAIL_FIELDS = `
  simulated
  inSnapshot
  flags
  rules {
    code
    triggered
    summary
    metric
  }
  servingSummary {
    walletClass
    totalTxCount
    usdtTxCount
    trxTxCountExcl4444
    usdtVolume
    txLifetimeDays
    minHopLevel
    primarySeedAddress
    seedCount
    s5Score
    blacklistedUtc
    snapshotId
  }
  wallet {
    address
    score
    band
    confidence
    labelTier
    decisionStatus
    walletClass
    lastAnalysed
  }
`

const SCREEN_WALLET_MUTATION = `
  mutation ScreenWallet($address: String!) {
    screenWallet(address: $address) {
      ${WALLET_DETAIL_FIELDS}
    }
  }
`

/**
 * Runs one screening and refreshes the list, so a screened wallet shows up on
 * the dashboard without a manual reload.
 */
export function useScreenWallet() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (address: string): Promise<WalletScreening> => {
      const data = await graphqlRequest<{ screenWallet: unknown }>(
        SCREEN_WALLET_MUTATION,
        { address },
      )
      return walletScreeningSchema.parse(data.screenWallet)
    },
    onSuccess: (screening) => {
      void queryClient.invalidateQueries({ queryKey: ['wallets'] })
      void queryClient.invalidateQueries({
        queryKey: ['wallet', screening.wallet.address],
      })
    },
  })
}

const WALLET_QUERY = `
  query Wallet($address: String!) {
    wallet(address: $address) {
      ${WALLET_DETAIL_FIELDS}
    }
  }
`

const WALLET_GRAPH_QUERY = `
  query WalletGraph($address: String!, $depth: Int, $minValueUsdt: Float) {
    walletGraph(address: $address, depth: $depth, minValueUsdt: $minValueUsdt) {
      simulated
      nodes {
        address
        hop
        kind
        title
        badge
        band
        pLaundering
        confidence
        volumeUsdt
        intermediary
        walletClass
        totalTxCount
        usdtTxCount
        trxTxCountExcl4444
        txLifetimeDays
        s5Score
        inSnapshot
        labels {
          tier
          source
          listedAt
        }
        rules {
          code
          triggered
          summary
          metric
        }
        subject
      }
      edges {
        id
        from
        to
        amountUsdt
        txHash
        timestamp
        hop
        direction
        txStatus
      }
      disclosure {
        depthRequested
        depthReached
        minValueUsdt
        nodesReturned
        nodeCap
        truncated
        coverage
        loadedTransfers
        reportedTransfers
        reason {
          code
          params {
            nodeCap
            nodesKept
            nodesScoped
          }
        }
      }
    }
  }
`

/**
 * The wallet's trace graph. Depth and the minimum transfer value are server
 * inputs: changing either refetches the graph instead of filtering client-side.
 */
export function useWalletGraph(
  address: string | null,
  depth = WALLET_GRAPH_DEFAULT_DEPTH,
  minValueUsdt = WALLET_GRAPH_DEFAULT_MIN_VALUE_USDT,
) {
  return useQuery({
    queryKey: ['wallet-graph', address, depth, minValueUsdt],
    enabled: address !== null,
    queryFn: async (): Promise<WalletTraceGraph> => {
      const data = await graphqlRequest<{ walletGraph: unknown }>(
        WALLET_GRAPH_QUERY,
        { address, depth, minValueUsdt },
      )
      return walletTraceGraphSchema.parse(data.walletGraph)
    },
  })
}

/** One wallet's page data; `null` means nobody has screened the address. */
export function useWalletDetail(address: string | null) {
  return useQuery({
    queryKey: ['wallet', address],
    enabled: address !== null,
    queryFn: async (): Promise<WalletDetail | null> => {
      const data = await graphqlRequest<{ wallet: unknown }>(WALLET_QUERY, {
        address,
      })
      return data.wallet === null ? null : walletDetailSchema.parse(data.wallet)
    },
  })
}

const PREVIEW_WALLET_QUERY = `
  query PreviewWallet($address: String!) {
    previewWallet(address: $address) {
      ${WALLET_DETAIL_FIELDS}
    }
  }
`

/**
 * The landing page's anonymous screening. Nothing is written: saving the run
 * is the signed-in flow's job.
 */
export function usePreviewWallet() {
  return useMutation({
    mutationFn: async (address: string): Promise<WalletScreening> => {
      const data = await graphqlRequest<{ previewWallet: unknown }>(
        PREVIEW_WALLET_QUERY,
        { address },
      )
      return walletScreeningSchema.parse(data.previewWallet)
    },
  })
}
