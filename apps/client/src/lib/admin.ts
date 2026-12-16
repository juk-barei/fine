import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminIndexStatsSchema,
  adminMetricsSchema,
  type AdminIndexStats,
  type AdminMetrics,
} from '@repo/contracts'
import { graphqlRequest } from './graphql'

const ADMIN_METRICS_QUERY = `
  query AdminMetrics {
    adminMetrics {
      ingestionRuns {
        id
        source
        status
        rows
        durationMs
        startedAt
        finishedAt
      }
      latency {
        p50Ms
        p95Ms
        sampleCount
      }
      dbQueryStats {
        label
        queryCount
        maxDurationMs
        avgDurationMs
      }
      modelRuns {
        id
        modelVersion
        walletCount
        durationMs
        startedAt
      }
      sourceRotations {
        id
        fromSource
        toSource
        reason
        occurredAt
      }
      index {
        walletCount
        hopCount
        snapshotId
        updatedAt
      }
    }
  }
`

/** The admin metrics read model, validated against the shared contract. */
export function useAdminMetrics() {
  return useQuery({
    queryKey: ['admin-metrics'],
    queryFn: async (): Promise<AdminMetrics> => {
      const data = await graphqlRequest<{ adminMetrics: unknown }>(
        ADMIN_METRICS_QUERY,
      )
      return adminMetricsSchema.parse(data.adminMetrics)
    },
  })
}

const REFRESH_INDEX_STATS_MUTATION = `
  mutation RefreshIndexStats {
    refreshIndexStats {
      walletCount
      hopCount
      snapshotId
      updatedAt
    }
  }
`

/** Rebuilds the index stats snapshot and refreshes the admin metrics. */
export function useRefreshIndexStats() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (): Promise<AdminIndexStats> => {
      const data = await graphqlRequest<{ refreshIndexStats: unknown }>(
        REFRESH_INDEX_STATS_MUTATION,
      )
      return adminIndexStatsSchema.parse(data.refreshIndexStats)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-metrics'] })
    },
  })
}
