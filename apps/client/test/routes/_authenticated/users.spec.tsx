import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ComponentType } from 'react'
import type { PublicUser } from '@repo/contracts'
import { getTranslation } from '@/i18n'

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  currentUser: {
    id: 'admin-1',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    permissions: [] as string[],
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: { component: unknown }) => options,
}))

vi.mock('@/lib/permissions', () => ({
  usePermissions: () => ({
    user: state.currentUser,
    permissions: state.permissions,
    isLoading: false,
    has: (permission: string) => state.permissions.includes(permission),
  }),
}))

vi.mock('@/lib/users', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/users')>()
  return {
    ...actual,
    useUsers: vi.fn(),
    useCreateUser: vi.fn(),
    useUpdateUser: vi.fn(),
    useSetUserRole: vi.fn(),
    useDeactivateUser: vi.fn(),
  }
})

import {
  useCreateUser,
  useDeactivateUser,
  useSetUserRole,
  useUpdateUser,
  useUsers,
} from '@/lib/users'
import { Route } from '@/routes/_authenticated/users'

// TanStack Router exposes the route's component on the file-route result.
const routeOptions = Route as unknown as { component: ComponentType }
const UsersPage = routeOptions.component
const dict = getTranslation('en').users

const sampleUser: PublicUser = {
  id: 'user-1',
  name: 'Alice Example',
  email: 'alice@example.com',
  role: 'admin',
  banned: false,
  firstName: 'Alice',
  lastName: 'Example',
  image: null,
  createdAt: '2026-01-15T10:00:00.000Z',
}

const mockedUseUsers = vi.mocked(useUsers)

function stubMutations() {
  for (const hook of [
    vi.mocked(useCreateUser),
    vi.mocked(useUpdateUser),
    vi.mocked(useSetUserRole),
    vi.mocked(useDeactivateUser),
  ]) {
    hook.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as never)
  }
}

beforeEach(() => {
  state.permissions = []
  mockedUseUsers.mockReset()
  vi.mocked(useCreateUser).mockReset()
  vi.mocked(useUpdateUser).mockReset()
  vi.mocked(useSetUserRole).mockReset()
  vi.mocked(useDeactivateUser).mockReset()
  stubMutations()
})

describe('users admin page', () => {
  it('renders the users table with name, email and role', () => {
    state.permissions = ['user:list']
    mockedUseUsers.mockReturnValue({
      data: { users: [sampleUser], total: 1 },
      isLoading: false,
      error: null,
    } as never)

    render(<UsersPage />)

    const row = screen.getByRole('row', { name: /Alice Example/ })
    expect(within(row).getByText('Alice Example')).toBeTruthy()
    expect(within(row).getByText('alice@example.com')).toBeTruthy()
    expect(within(row).getByText(dict.admin)).toBeTruthy()
  })

  it('shows the access denied state without user:list permission', () => {
    mockedUseUsers.mockReturnValue({
      data: { users: [], total: 0 },
      isLoading: false,
      error: null,
    } as never)

    render(<UsersPage />)

    expect(screen.getByText(dict.forbidden)).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })
})
