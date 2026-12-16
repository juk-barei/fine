import {
  createUserInputSchema,
  setRoleInputSchema,
  updateUserInputSchema,
  type CreateUserInput,
  type SetRoleInput,
  type UpdateUserInput,
} from '@repo/contracts';

export const CreateUserSchema = createUserInputSchema;
export const UpdateUserSchema = updateUserInputSchema;
export const SetRoleSchema = setRoleInputSchema;

export type { CreateUserInput, UpdateUserInput, SetRoleInput };
