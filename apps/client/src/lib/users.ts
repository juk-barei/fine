import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  publicUserSchema,
  usersPageSchema,
  type CreateUserInput,
  type PublicUser,
  type UpdateUserInput,
  type UsersPage,
} from '@repo/contracts';

/**
 * A failed REST users request. Carries the server error `code` so callers can
 * localize by code instead of rendering `message`.
 */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const USERS_PATH = `${API_BASE}/api/users`;

async function parseFailure(response: Response): Promise<ApiRequestError> {
  let message = `Request failed (${response.status})`;
  let code: string | undefined;

  try {
    const body: unknown = await response.json();
    if (body !== null && typeof body === 'object') {
      if ('code' in body && typeof body.code === 'string') {
        code = body.code;
      }
      if (
        'message' in body &&
        typeof body.message === 'string' &&
        body.message.length > 0
      ) {
        message = body.message;
      }
    }
  } catch {
    // The error body may not be JSON (proxy or gateway failure).
  }

  return new ApiRequestError(message, code, response.status);
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const response = await fetch(`${USERS_PATH}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    throw await parseFailure(response);
  }
  return response;
}

async function parseJson<T>(
  response: Response,
  parse: (body: unknown) => T,
): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiRequestError('Invalid response body', undefined, response.status);
  }
  return parse(body);
}

function parseUserEnvelope(body: unknown): PublicUser {
  const value =
    body !== null && typeof body === 'object' && 'user' in body
      ? body.user
      : body;
  return publicUserSchema.parse(value);
}

export async function listUsers(
  limit = 20,
  offset = 0,
): Promise<UsersPage> {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  const response = await request(`?${query.toString()}`, { method: 'GET' });
  return parseJson(response, (body) => usersPageSchema.parse(body));
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  const response = await request('', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseJson(response, parseUserEnvelope);
}

export async function updateUser(
  id: string,
  input: UpdateUserInput,
): Promise<PublicUser> {
  const response = await request(`/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return parseJson(response, parseUserEnvelope);
}

export async function setUserRole(
  id: string,
  role: string,
): Promise<PublicUser> {
  const response = await request(`/${encodeURIComponent(id)}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
  return parseJson(response, parseUserEnvelope);
}

export async function deactivateUser(id: string): Promise<void> {
  await request(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function useUsers(limit = 20, offset = 0, enabled = true) {
  return useQuery({
    queryKey: ['users', limit, offset],
    enabled,
    queryFn: () => listUsers(limit, offset),
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateUserInput) => createUser(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { id: string; input: UpdateUserInput }) =>
      updateUser(variables.id, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useSetUserRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { id: string; role: string }) =>
      setUserRole(variables.id, variables.role),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useDeactivateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deactivateUser(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}
