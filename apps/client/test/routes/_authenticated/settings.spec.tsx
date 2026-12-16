import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import type {
  SettingsChange,
  UpdateSettingsInput,
  UserSettings,
} from '@repo/contracts'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: { component: unknown }) => options,
}))

vi.mock('@/lib/permissions', () => ({
  usePermissions: vi.fn(),
}))

vi.mock('@/lib/settings', () => ({
  useSettings: vi.fn(),
  useUpdateSettings: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

import { usePermissions } from '@/lib/permissions'
import { useSettings, useUpdateSettings } from '@/lib/settings'
import { Route } from '@/routes/_authenticated/settings'

const routeOptions = Route as unknown as { component: ComponentType }
const SettingsPage = routeOptions.component

const current: UserSettings = {
  highScoreThreshold: 0.7,
  moderateScoreThreshold: 0.4,
  ruleCountThreshold: 4,
  indirectExposureThreshold: 2,
  updatedAt: '2026-12-16T10:00:00.000Z',
}

const history: SettingsChange[] = [
  {
    id: 'change-1',
    actorId: 'user-1',
    actorName: 'Dara Sok',
    field: 'highScoreThreshold',
    oldValue: '0.6',
    newValue: '0.7',
    changedAt: '2026-12-16T10:00:00.000Z',
  },
]

const mockedPermissions = vi.mocked(usePermissions)
const mockedSettings = vi.mocked(useSettings)
const mockedUpdate = vi.mocked(useUpdateSettings)
const refetch = vi.fn()
const mutateAsync = vi.fn<
  (input: UpdateSettingsInput) => Promise<UserSettings>
>()

beforeEach(() => {
  refetch.mockReset()
  mutateAsync.mockReset()
  mockedPermissions.mockReturnValue({
    user: null,
    permissions: ['settings:read', 'settings:update'],
    isLoading: false,
    has: (permission) =>
      permission === 'settings:read' || permission === 'settings:update',
  })
  mockedSettings.mockReturnValue({
    data: { settings: current, history },
    isLoading: false,
    error: null,
    refetch,
  } as never)
  mockedUpdate.mockReturnValue({
    mutateAsync,
    isPending: false,
  } as never)
})

describe('settings page', () => {
  it('renders the current thresholds and the change history', () => {
    render(<SettingsPage />)

    const highInput = screen.getByLabelText(
      'High score threshold',
    ) as HTMLInputElement
    const moderateInput = screen.getByLabelText(
      'Moderate score threshold',
    ) as HTMLInputElement
    const ruleInput = screen.getByLabelText(
      'Rule count threshold',
    ) as HTMLInputElement
    const exposureInput = screen.getByLabelText(
      'Indirect exposure threshold',
    ) as HTMLInputElement

    expect(highInput.value).toBe('0.7')
    expect(moderateInput.value).toBe('0.4')
    expect(ruleInput.value).toBe('4')
    expect(exposureInput.value).toBe('2')

    expect(screen.getByText('Dara Sok')).toBeTruthy()
    expect(screen.getByText('0.6 → 0.7')).toBeTruthy()
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
  })

  it('blocks saving when the moderate threshold exceeds the high threshold', () => {
    render(<SettingsPage />)

    fireEvent.change(screen.getByLabelText('Moderate score threshold'), {
      target: { value: '0.9' },
    })

    expect(
      screen.getByText(
        'Moderate score threshold cannot exceed the high score threshold.',
      ),
    ).toBeTruthy()
    const save = screen.getByRole('button', {
      name: 'Save',
    }) as HTMLButtonElement
    expect(save.disabled).toBe(true)

    fireEvent.click(save)
    expect(mutateAsync).not.toHaveBeenCalled()
  })
})
