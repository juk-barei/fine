import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  decisionRecordSchema,
  type DecisionOutcome,
  type DecisionRecord,
} from '@repo/contracts'
import { graphqlRequest } from '@/lib/graphql'

const DECISION_FIELDS = `
  id
  walletAddress
  decision
  rationale
  actorId
  actorName
  actorEmail
  createdAt
`

const WALLET_DECISIONS_QUERY = `
  query WalletDecisions($address: String!) {
    walletDecisions(address: $address) {
      ${DECISION_FIELDS}
    }
  }
`

const RECORD_DECISION_MUTATION = `
  mutation RecordDecision(
    $address: String!
    $decision: DecisionOutcome!
    $rationale: String!
  ) {
    recordDecision(
      address: $address
      decision: $decision
      rationale: $rationale
    ) {
      ${DECISION_FIELDS}
    }
  }
`

/** The decision log for one wallet, newest first, validated on arrival. */
export function useWalletDecisions(address: string | null) {
  return useQuery({
    queryKey: ['wallet-decisions', address],
    enabled: address !== null,
    queryFn: async (): Promise<DecisionRecord[]> => {
      const data = await graphqlRequest<{ walletDecisions: unknown }>(
        WALLET_DECISIONS_QUERY,
        { address },
      )
      return decisionRecordSchema.array().parse(data.walletDecisions)
    },
  })
}

export interface RecordDecisionVariables {
  decision: DecisionOutcome
  rationale: string
}

/**
 * Records a flag or clear for the wallet and refreshes the decision log, the
 * wallet detail and the list so the new status shows everywhere.
 */
export function useRecordDecision(address: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      decision,
      rationale,
    }: RecordDecisionVariables): Promise<DecisionRecord> => {
      const data = await graphqlRequest<{ recordDecision: unknown }>(
        RECORD_DECISION_MUTATION,
        { address, decision, rationale },
      )
      return decisionRecordSchema.parse(data.recordDecision)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['wallet-decisions', address],
      })
      void queryClient.invalidateQueries({ queryKey: ['wallet', address] })
      void queryClient.invalidateQueries({ queryKey: ['wallets'] })
    },
  })
}
