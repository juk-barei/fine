import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { WalletListItem } from '@repo/contracts'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: { component: unknown }) => ({
    ...options,
  }),
  useNavigate: () => mocks.navigate,
  Link: 'a',
}))

vi.mock('@/lib/wallets', () => ({
  useWallets: vi.fn(),
}))

vi.mock('@/lib/dossiers', () => ({
  downloadDossierArchive: vi.fn(),
}))

vi.mock('@/lib/permissions', () => ({
  usePermissions: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

import { useWallets } from '@/lib/wallets'
import { downloadDossierArchive } from '@/lib/dossiers'
import { usePermissions } from '@/lib/permissions'
import { Route } from '@/routes/_authenticated/wallets/index'

const WalletsPage = (Route as unknown as { component: ComponentType }).component
const mockedWallets = vi.mocked(useWallets)
const mockedExport = vi.mocked(downloadDossierArchive)
const mockedPermissions = vi.mocked(usePermissions)

function makeNodes(count: number): WalletListItem[] {
  return Array.from({ length: count }, (_, index) => ({
    address: `41${String(index).padStart(38, '0')}`,
    score: null,
    band: null,
    confidence: null,
    labelTier: null,
    decisionStatus: null,
    lastAnalysed: null,
  }))
}

function stubWallets(total: number) {
  mockedWallets.mockImplementation((_limit, offset = 0) => {
    const nodes = makeNodes(Math.min(20, Math.max(0, total - offset)))
    return {
      data: { nodes, total },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    } as never
  })
}

function stubPermissions(permissions: string[]) {
  mockedPermissions.mockReturnValue({
    user: null,
    permissions,
    isLoading: false,
    has: (permission: string) => permissions.includes(permission),
  })
}

beforeEach(() => {
  mockedWallets.mockReset()
  mockedExport.mockReset()
  mockedPermissions.mockReset()
  mocks.navigate.mockReset()
  stubPermissions(['wallet:create', 'dossier:export'])
})

describe('wallets index page', () => {
  it('renders the decision filters and refetches from offset 0 with the chosen status', () => {
    stubWallets(50)

    render(<WalletsPage />)

    expect(
      screen.getByRole('group', { name: 'Decision' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'All' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Flagged' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cleared' })).toBeTruthy()
    expect(mockedWallets).toHaveBeenLastCalledWith(20, 0, null)

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(mockedWallets).toHaveBeenLastCalledWith(20, 20, null)

    fireEvent.click(screen.getByRole('button', { name: 'Flagged' }))
    expect(mockedWallets).toHaveBeenLastCalledWith(20, 0, 'flagged')
    expect(
      screen.getByRole('button', { name: 'Flagged' }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('shows the empty-export message instead of downloading when there are no wallets', async () => {
    stubWallets(0)

    render(<WalletsPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Export archive' }))

    expect(
      await screen.findByText('There is nothing to export yet.'),
    ).toBeTruthy()
    expect(mockedExport).not.toHaveBeenCalled()
  })

  it('exports the archive with the active decision filter', async () => {
    stubWallets(50)
    mockedExport.mockResolvedValue(undefined)

    render(<WalletsPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Cleared' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export archive' }))

    await vi.waitFor(() => {
      expect(mockedExport).toHaveBeenCalledWith('cleared')
    })
  })
})
