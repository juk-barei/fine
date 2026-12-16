import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { AdminMetrics } from '@repo/contracts'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: { component: unknown }) => options,
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/permissions', () => ({
  usePermissions: vi.fn(),
}))

vi.mock('@/lib/admin', () => ({
  useAdminMetrics: vi.fn(),
  useRefreshIndexStats: vi.fn(),
}))

import { usePermissions } from '@/lib/permissions'
import { useAdminMetrics, useRefreshIndexStats } from '@/lib/admin'
import { Route } from '@/routes/_authenticated/admin'

const route = Route as unknown as { component: ComponentType }
const AdminPage = route.component

const mockedPermissions = vi.mocked(usePermissions)
const mockedMetrics = vi.mocked(useAdminMetrics)
const mockedRefresh = vi.mocked(useRefreshIndexStats)

const sample: AdminMetrics = {
  ingestionRuns: [
    {
      id: 'run-1',
      source: 'chainalysis',
      status: 'completed',
      rows: 1250,
      durationMs: 3200.5,
      startedAt: '2026-12-16T08:00:00.000Z',
      finishedAt: '2026-12-16T08:00:03.000Z',
    },
  ],
  latency: { p50Ms: 42.5, p95Ms: 180.25, sampleCount: 1200 },
  dbQueryStats: [
    {
      label: 'wallets.list',
      queryCount: 500,
      maxDurationMs: 95.5,
      avgDurationMs: 12.25,
    },
  ],
  modelRuns: [
    {
      id: 'model-1',
      modelVersion: 'v3.2.1',
      walletCount: 5000,
      durationMs: 1500.5,
      startedAt: '2026-12-16T08:05:00.000Z',
    },
  ],
  sourceRotations: [
    {
      id: 'rotation-1',
      fromSource: 'tronscan',
      toSource: 'chainalysis',
      reason: 'rate limit',
      occurredAt: '2026-12-16T08:10:00.000Z',
    },
  ],
  index: {
    walletCount: 250000,
    hopCount: 4,
    snapshotId: 'snap-2026-12-16',
    updatedAt: '2026-12-16T08:15:00.000Z',
  },
}

function grantAdmin() {
  mockedPermissions.mockReturnValue({
    user: null,
    permissions: ['admin:read'],
    isLoading: false,
    has: (permission: string) => permission === 'admin:read',
  })
}

beforeEach(() => {
  mockedPermissions.mockReset()
  mockedMetrics.mockReset()
  mockedRefresh.mockReset()
  mockedRefresh.mockReturnValue({
    mutateAsync: vi.fn(),
    isPending: false,
  } as never)
})

describe('admin metrics page', () => {
  it('renders all six metric panels with sample data', () => {
    grantAdmin()
    mockedMetrics.mockReturnValue({
      data: sample,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    } as never)

    render(<AdminPage />)

    const headings = [
      'API latency',
      'Index size & coverage',
      'Ingestion runs',
      'DB query stats',
      'Model scoring runs',
      'Source rotation log',
    ]
    for (const heading of headings) {
      expect(
        screen.getByRole('heading', { name: heading }),
      ).toBeTruthy()
    }
    expect(screen.getByText('42.5 ms')).toBeTruthy()
    expect(screen.getByText('250,000')).toBeTruthy()
    expect(screen.getByText('v3.2.1')).toBeTruthy()
    expect(screen.getByText('tronscan')).toBeTruthy()
    expect(screen.queryByText('No records yet.')).toBeNull()
  })

  it('renders the forbidden state without requesting metrics when admin:read is missing', () => {
    mockedPermissions.mockReturnValue({
      user: null,
      permissions: [],
      isLoading: false,
      has: () => false,
    })

    render(<AdminPage />)

    expect(screen.getByRole('alert').textContent).toContain(
      'You do not have permission to view admin metrics.',
    )
    expect(mockedMetrics).not.toHaveBeenCalled()
    expect(mockedRefresh).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('heading', { name: 'API latency' }),
    ).toBeNull()
  })
})
