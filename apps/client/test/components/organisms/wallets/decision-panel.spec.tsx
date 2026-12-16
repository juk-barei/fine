import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DecisionOutcome, DecisionRecord } from '@repo/contracts'
import { usePermissions } from '@/lib/permissions'
import { useRecordDecision, useWalletDecisions } from '@/lib/decisions'

vi.mock('@/lib/permissions', () => ({
  usePermissions: vi.fn(),
}))

vi.mock('@/lib/decisions', () => ({
  useWalletDecisions: vi.fn(),
  useRecordDecision: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

import { DecisionPanel } from '@/components/organisms/wallets/decision-panel'

const ADDRESS = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'

const flaggedRecord: DecisionRecord = {
  id: 'd1',
  walletAddress: ADDRESS,
  decision: 'flagged',
  rationale: 'Initial flag',
  actorId: 'u1',
  actorName: 'Alice Analyst',
  actorEmail: 'alice@example.com',
  createdAt: '2026-11-11T13:27:15.701Z',
}

const olderClearedRecord: DecisionRecord = {
  id: 'd0',
  walletAddress: ADDRESS,
  decision: 'cleared',
  rationale: 'Cleared after review of the counterparties',
  actorId: 'u2',
  actorName: 'Bob Reviewer',
  actorEmail: 'bob@example.com',
  createdAt: '2026-10-01T09:00:00.000Z',
}

const mockedUsePermissions = vi.mocked(usePermissions)
const mockedUseWalletDecisions = vi.mocked(useWalletDecisions)
const mockedUseRecordDecision = vi.mocked(useRecordDecision)

type RecordDecisionCall = (variables: {
  decision: DecisionOutcome
  rationale: string
}) => Promise<DecisionRecord>

let mutateAsync: RecordDecisionCall

function mockPermissions(canDecide: boolean) {
  mockedUsePermissions.mockReturnValue({
    user: null,
    permissions: [],
    isLoading: false,
    has: (permission: string) =>
      canDecide && permission === 'decision:create',
  })
}

function stubDecisions(records: DecisionRecord[] = []) {
  mockedUseWalletDecisions.mockReturnValue({
    data: records,
    isLoading: false,
    error: null,
  } as never)
}

beforeEach(() => {
  mockedUsePermissions.mockReset()
  mockedUseWalletDecisions.mockReset()
  mockedUseRecordDecision.mockReset()

  mutateAsync = vi.fn().mockResolvedValue(flaggedRecord)
  mockedUseRecordDecision.mockReturnValue({
    mutateAsync,
    isPending: false,
  } as never)
  mockPermissions(true)
  stubDecisions([])
})

describe('DecisionPanel', () => {
  it('shows an inline error and does not submit a clear with a short rationale', () => {
    render(<DecisionPanel address={ADDRESS} />)

    fireEvent.change(screen.getByLabelText('Rationale'), {
      target: { value: 'too short' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Clear wallet' }))

    expect(screen.getByRole('alert').textContent).toContain('at least 10')
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('clears a wallet with a trimmed rationale of at least 10 characters', async () => {
    render(<DecisionPanel address={ADDRESS} />)

    const textarea = screen.getByLabelText('Rationale') as HTMLTextAreaElement
    fireEvent.change(textarea, {
      target: { value: '  reviewed and safe to clear  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Clear wallet' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        decision: 'cleared',
        rationale: 'reviewed and safe to clear',
      }),
    )
    await waitFor(() => expect(textarea.value).toBe(''))
  })

  it('flags a wallet without requiring a rationale', async () => {
    render(<DecisionPanel address={ADDRESS} />)

    fireEvent.click(screen.getByRole('button', { name: 'Flag wallet' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        decision: 'flagged',
        rationale: '',
      }),
    )
  })

  it('shows the permission note and disables actions without decision:create', () => {
    mockPermissions(false)

    render(<DecisionPanel address={ADDRESS} />)

    expect(
      screen.getByText('Your role cannot record decisions for this wallet.'),
    ).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Flag wallet' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: 'Clear wallet' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })

  it('renders the latest decision and the earlier decision history', () => {
    stubDecisions([flaggedRecord, olderClearedRecord])

    render(<DecisionPanel address={ADDRESS} />)

    expect(screen.getByText('Latest decision')).toBeTruthy()
    expect(screen.getByText('Initial flag')).toBeTruthy()
    expect(screen.getByText(/Alice Analyst \(alice@example\.com\)/)).toBeTruthy()
    expect(screen.getByText('Decision history')).toBeTruthy()
    expect(
      screen.getByText('Cleared after review of the counterparties'),
    ).toBeTruthy()
    expect(screen.getByText(/Bob Reviewer \(bob@example\.com\)/)).toBeTruthy()
  })
})
