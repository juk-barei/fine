import { describe, expect, it } from 'vitest';

import {
  createUserInputSchema,
  publicUserSchema,
  setRoleInputSchema,
  updateUserInputSchema,
  usersPageSchema,
} from '../src/index.ts';

describe('public user contract', () => {
  const user = {
    id: 'usr_1',
    name: 'Ada',
    email: 'ada@example.com',
    role: 'admin',
    banned: false,
    firstName: null,
    lastName: null,
    image: null,
    createdAt: '2026-11-11T13:27:15.701Z',
  };

  it('parses a public user and a users page', () => {
    expect(publicUserSchema.safeParse(user).success).toBe(true);
    expect(usersPageSchema.safeParse({ users: [user], total: 1 }).success).toBe(true);
  });

  it('rejects an invalid email and a negative total', () => {
    expect(publicUserSchema.safeParse({ ...user, email: 'not-an-email' }).success).toBe(
      false,
    );
    expect(usersPageSchema.safeParse({ users: [], total: -1 }).success).toBe(false);
  });
});

describe('user input contracts', () => {
  it('accepts a valid create input and rejects short passwords', () => {
    expect(
      createUserInputSchema.safeParse({
        email: 'ada@example.com',
        password: 'password1',
        name: 'Ada',
        role: 'admin',
        firstName: 'Ada',
        image: 'https://example.com/ada.png',
      }).success,
    ).toBe(true);
    expect(
      createUserInputSchema.safeParse({
        email: 'ada@example.com',
        password: 'short',
        name: 'Ada',
      }).success,
    ).toBe(false);
  });

  it('requires at least one field to update', () => {
    const empty = updateUserInputSchema.safeParse({});
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe('At least one field must be provided');
    }
    expect(updateUserInputSchema.safeParse({ firstName: 'Ada' }).success).toBe(true);
    expect(updateUserInputSchema.safeParse({ image: 'not-a-url' }).success).toBe(false);
  });

  it('requires a non-empty role', () => {
    expect(setRoleInputSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(setRoleInputSchema.safeParse({ role: '' }).success).toBe(false);
  });
});
