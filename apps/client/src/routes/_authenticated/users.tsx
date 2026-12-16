import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  createUserInputSchema,
  updateUserInputSchema,
  type PublicUser,
} from '@repo/contracts'
import {
  Button,
  FilterSelect,
  Input,
  Label,
  StatusBadge,
} from '@/components/atom'
import {
  getTranslation,
  t,
  useLanguage,
  type SupportedLanguage,
  type TranslationSchema,
} from '@/i18n'
import { usePermissions } from '@/lib/permissions'
import {
  ApiRequestError,
  useCreateUser,
  useDeactivateUser,
  useSetUserRole,
  useUpdateUser,
  useUsers,
} from '@/lib/users'

export const Route = createFileRoute('/_authenticated/users')({
  component: UsersPage,
})

const PAGE_SIZE = 20
const headCell = 'px-4 py-2 text-left font-medium'
const bodyCell = 'px-4 py-3 align-middle'

type UsersDictionary = TranslationSchema['users']

function errorText(error: unknown, dict: UsersDictionary): string {
  if (error instanceof ApiRequestError) {
    switch (error.code) {
      case 'EMAIL_TAKEN':
        return dict.emailTaken
      case 'UNKNOWN_ROLE':
        return dict.unknownRole
      case 'VALIDATION_ERROR':
        return dict.validationError
      case 'FORBIDDEN':
        return dict.forbidden
      case 'UNAUTHORIZED':
      case 'SESSION_REVOKED':
        return dict.unauthorized
    }
  }
  return dict.failed
}

function loadErrorText(error: unknown, dict: UsersDictionary): string {
  if (error instanceof ApiRequestError) {
    if (error.code === 'FORBIDDEN') return dict.forbidden
    if (error.code === 'UNAUTHORIZED' || error.code === 'SESSION_REVOKED') {
      return dict.unauthorized
    }
  }
  return dict.loadError
}

function roleLabel(role: string, dict: UsersDictionary): string {
  if (role === 'admin') return dict.admin
  if (role === 'user') return dict.user
  return role
}

function roleOptions(dict: UsersDictionary) {
  return [
    { value: 'user', label: dict.user },
    { value: 'admin', label: dict.admin },
  ]
}

function formatDate(value: string, language: SupportedLanguage): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US')
}

function UsersPage() {
  const { language } = useLanguage()
  const {
    has,
    isLoading: permissionsLoading,
    user: currentUser,
  } = usePermissions()
  const dict = getTranslation(language).users
  const [offset, setOffset] = useState(0)
  const [showCreate, setShowCreate] = useState(false)

  const canList = has('user:list')
  const canCreate = has('user:create')
  const usersQuery = useUsers(PAGE_SIZE, offset, canList)

  const data = usersQuery.data
  const users = data?.users ?? []
  const total = data?.total ?? 0
  const start = total === 0 ? 0 : offset + 1
  const end = Math.min(offset + PAGE_SIZE, total)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">{dict.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{dict.subtitle}</p>
        </div>
        {!permissionsLoading && canList && canCreate ? (
          <Button
            type="button"
            onClick={() => setShowCreate((open) => !open)}
            aria-expanded={showCreate}
            aria-controls="create-user-panel"
          >
            {dict.createUser}
          </Button>
        ) : null}
      </div>

      {permissionsLoading ? (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {dict.loading}
        </p>
      ) : !canList ? (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-6 text-sm font-medium text-destructive"
        >
          {dict.forbidden}
        </div>
      ) : (
        <>
          {showCreate && canCreate ? (
            <CreateUserForm dict={dict} onClose={() => setShowCreate(false)} />
          ) : null}

          <div className="mt-6">
            {usersQuery.isLoading ? (
              <p className="text-sm text-muted-foreground" role="status">
                {dict.loading}
              </p>
            ) : usersQuery.error ? (
              <p className="text-sm text-destructive" role="alert">
                {loadErrorText(usersQuery.error, dict)}
              </p>
            ) : users.length === 0 ? (
              <div className="rounded-xl border border-dashed px-6 py-14 text-center">
                <p className="text-sm text-muted-foreground">{dict.noUsers}</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className={headCell}>{dict.name}</th>
                        <th className={headCell}>{dict.email}</th>
                        <th className={headCell}>{dict.role}</th>
                        <th className={headCell}>{dict.status}</th>
                        <th className={headCell}>{dict.created}</th>
                        <th className={headCell}>{dict.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((user) => (
                        <UserRow
                          key={user.id}
                          user={user}
                          dict={dict}
                          language={language}
                          currentUserId={currentUser?.id ?? null}
                          canEdit={has('user:update')}
                          canSetRole={has('user:set-role')}
                          canDelete={has('user:delete')}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    {t(
                      language,
                      (dictionary) => dictionary.users.showingRange,
                      { start, end, total },
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setOffset((current) => Math.max(0, current - PAGE_SIZE))
                      }
                      disabled={offset === 0}
                    >
                      {dict.previous}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setOffset((current) => current + PAGE_SIZE)}
                      disabled={offset + PAGE_SIZE >= total}
                    >
                      {dict.next}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function CreateUserForm({
  dict,
  onClose,
}: {
  dict: UsersDictionary
  onClose: () => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [role, setRole] = useState('user')
  const [error, setError] = useState<string | null>(null)
  const createUser = useCreateUser()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const candidate: Record<string, string> = {
      email: email.trim(),
      password,
      name: name.trim(),
      role,
    }
    if (firstName.trim()) candidate.firstName = firstName.trim()
    if (lastName.trim()) candidate.lastName = lastName.trim()

    const parsed = createUserInputSchema.safeParse(candidate)
    if (!parsed.success) {
      setError(dict.validationError)
      return
    }

    try {
      await createUser.mutateAsync(parsed.data)
      toast.success(dict.createSuccess)
      onClose()
    } catch (err) {
      setError(errorText(err, dict))
    }
  }

  return (
    <form
      id="create-user-panel"
      onSubmit={handleSubmit}
      noValidate
      className="mt-6 rounded-xl border bg-card p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="create-email">{dict.email}</Label>
          <Input
            id="create-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-describedby="create-email-hint"
            required
          />
          <p
            id="create-email-hint"
            className="text-xs text-muted-foreground"
          >
            {dict.uniqueEmail}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="create-password">{dict.password}</Label>
          <Input
            id="create-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="create-name">{dict.name}</Label>
          <Input
            id="create-name"
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="create-role">{dict.role}</Label>
          <FilterSelect
            id="create-role"
            value={role}
            onChange={setRole}
            options={roleOptions(dict)}
            wrapperClassName="w-full"
            className="w-full py-2 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="create-first-name">
            {dict.firstName}{' '}
            <span className="font-normal text-muted-foreground">
              ({dict.optional})
            </span>
          </Label>
          <Input
            id="create-first-name"
            autoComplete="off"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="create-last-name">
            {dict.lastName}{' '}
            <span className="font-normal text-muted-foreground">
              ({dict.optional})
            </span>
          </Label>
          <Input
            id="create-last-name"
            autoComplete="off"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {dict.cancel}
        </Button>
        <Button type="submit" disabled={createUser.isPending}>
          {dict.createUser}
        </Button>
      </div>
    </form>
  )
}

function UserRow({
  user,
  dict,
  language,
  currentUserId,
  canEdit,
  canSetRole,
  canDelete,
}: {
  user: PublicUser
  dict: UsersDictionary
  language: SupportedLanguage
  currentUserId: string | null
  canEdit: boolean
  canSetRole: boolean
  canDelete: boolean
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(user.name)
  const [editFirstName, setEditFirstName] = useState(user.firstName ?? '')
  const [editLastName, setEditLastName] = useState(user.lastName ?? '')
  const [editError, setEditError] = useState<string | null>(null)
  const [roleDraft, setRoleDraft] = useState(user.role)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [deactivateError, setDeactivateError] = useState<string | null>(null)

  const updateUser = useUpdateUser()
  const setUserRole = useSetUserRole()
  const deactivateUser = useDeactivateUser()
  const isSelf = currentUserId !== null && currentUserId === user.id

  useEffect(() => {
    setRoleDraft(user.role)
  }, [user.role])

  function startEditing() {
    setEditName(user.name)
    setEditFirstName(user.firstName ?? '')
    setEditLastName(user.lastName ?? '')
    setEditError(null)
    setIsEditing(true)
  }

  function cancelEditing() {
    setIsEditing(false)
    setEditError(null)
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEditError(null)

    const candidate: {
      name: string
      firstName?: string
      lastName?: string
    } = { name: editName.trim() }
    if (editFirstName.trim()) candidate.firstName = editFirstName.trim()
    if (editLastName.trim()) candidate.lastName = editLastName.trim()

    const parsed = updateUserInputSchema.safeParse(candidate)
    if (!parsed.success) {
      setEditError(dict.validationError)
      return
    }

    try {
      await updateUser.mutateAsync({ id: user.id, input: parsed.data })
      toast.success(dict.updateSuccess)
      setIsEditing(false)
    } catch (err) {
      setEditError(errorText(err, dict))
    }
  }

  async function handleSetRole() {
    setRoleError(null)
    try {
      await setUserRole.mutateAsync({ id: user.id, role: roleDraft })
      toast.success(dict.roleSuccess)
    } catch (err) {
      setRoleError(errorText(err, dict))
    }
  }

  async function handleDeactivate() {
    if (isSelf) return
    if (!window.confirm(dict.confirmDeactivate)) return
    setDeactivateError(null)
    try {
      await deactivateUser.mutateAsync(user.id)
      toast.success(dict.deactivateSuccess)
    } catch (err) {
      setDeactivateError(errorText(err, dict))
    }
  }

  return (
    <Fragment>
      <tr className="border-b last:border-0">
        <td className={bodyCell}>{user.name}</td>
        <td className={bodyCell}>{user.email}</td>
        <td className={bodyCell}>{roleLabel(user.role, dict)}</td>
        <td className={bodyCell}>
          <StatusBadge
            status={user.banned ? 'inactive' : 'active'}
            label={user.banned ? dict.banned : dict.active}
            language={language}
          />
        </td>
        <td className={`${bodyCell} text-muted-foreground`}>
          {formatDate(user.createdAt, language)}
        </td>
        <td className={bodyCell}>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && !isEditing ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={startEditing}
                aria-label={`${dict.edit} ${user.email}`}
              >
                {dict.edit}
              </Button>
            ) : null}

            {canSetRole ? (
              <div className="flex items-center gap-1.5">
                <FilterSelect
                  value={roleDraft}
                  onChange={setRoleDraft}
                  options={roleOptions(dict)}
                  aria-label={`${dict.role} ${user.email}`}
                  disabled={setUserRole.isPending}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSetRole}
                  disabled={
                    setUserRole.isPending || roleDraft === user.role
                  }
                  aria-label={`${dict.setRole} ${user.email}`}
                >
                  {dict.setRole}
                </Button>
              </div>
            ) : null}

            {canDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleDeactivate}
                disabled={isSelf || deactivateUser.isPending}
                aria-label={`${dict.deactivate} ${user.email}`}
                title={isSelf ? dict.selfDeactivate : undefined}
              >
                {deactivateUser.isPending
                  ? dict.deactivating
                  : dict.deactivate}
              </Button>
            ) : null}
          </div>

          {roleError ? (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {roleError}
            </p>
          ) : null}
          {deactivateError ? (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {deactivateError}
            </p>
          ) : null}
        </td>
      </tr>

      {isEditing ? (
        <tr className="border-b bg-muted/20 last:border-0">
          <td colSpan={6} className={bodyCell}>
            <form onSubmit={handleSaveEdit} noValidate className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`edit-name-${user.id}`}>{dict.name}</Label>
                  <Input
                    id={`edit-name-${user.id}`}
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`edit-first-name-${user.id}`}>
                    {dict.firstName}
                  </Label>
                  <Input
                    id={`edit-first-name-${user.id}`}
                    value={editFirstName}
                    onChange={(event) => setEditFirstName(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`edit-last-name-${user.id}`}>
                    {dict.lastName}
                  </Label>
                  <Input
                    id={`edit-last-name-${user.id}`}
                    value={editLastName}
                    onChange={(event) => setEditLastName(event.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={updateUser.isPending}
                  >
                    {dict.save}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={cancelEditing}
                  >
                    {dict.cancel}
                  </Button>
                </div>
              </div>
              {editError ? (
                <p role="alert" className="text-sm text-destructive">
                  {editError}
                </p>
              ) : null}
            </form>
          </td>
        </tr>
      ) : null}
    </Fragment>
  )
}
