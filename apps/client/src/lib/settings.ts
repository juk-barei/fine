import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  settingsChangeSchema,
  updateSettingsInputSchema,
  userSettingsSchema,
  type SettingsChange,
  type UpdateSettingsInput,
  type UserSettings,
} from '@repo/contracts';
import { graphqlRequest } from './graphql';

const USER_SETTINGS_FIELDS = `
  highScoreThreshold
  moderateScoreThreshold
  ruleCountThreshold
  indirectExposureThreshold
  updatedAt
`;

const SETTINGS_CHANGE_FIELDS = `
  id
  actorId
  actorName
  field
  oldValue
  newValue
  changedAt
`;

const SETTINGS_QUERY = `
  query Settings {
    settings {
      ${USER_SETTINGS_FIELDS}
    }
    settingsHistory {
      ${SETTINGS_CHANGE_FIELDS}
    }
  }
`;

const UPDATE_SETTINGS_MUTATION = `
  mutation UpdateSettings(
    $highScoreThreshold: Float!
    $moderateScoreThreshold: Float!
    $ruleCountThreshold: Int!
    $indirectExposureThreshold: Float!
  ) {
    updateSettings(
      highScoreThreshold: $highScoreThreshold
      moderateScoreThreshold: $moderateScoreThreshold
      ruleCountThreshold: $ruleCountThreshold
      indirectExposureThreshold: $indirectExposureThreshold
    ) {
      ${USER_SETTINGS_FIELDS}
    }
  }
`;

export interface SettingsData {
  settings: UserSettings;
  history: SettingsChange[];
}

/** The signed-in user's thresholds and recent change history. */
export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async (): Promise<SettingsData> => {
      const data = await graphqlRequest<{
        settings: unknown;
        settingsHistory: unknown;
      }>(SETTINGS_QUERY);
      return {
        settings: userSettingsSchema.parse(data.settings),
        history: settingsChangeSchema.array().parse(data.settingsHistory),
      };
    },
  });
}

/**
 * Saves the four thresholds. Wallet bands derive from settings, so every
 * settings and wallet query is refetched after a successful save.
 */
export function useUpdateSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateSettingsInput): Promise<UserSettings> => {
      const parsed = updateSettingsInputSchema.parse(input);
      const data = await graphqlRequest<{ updateSettings: unknown }>(
        UPDATE_SETTINGS_MUTATION,
        { ...parsed },
      );
      return userSettingsSchema.parse(data.updateSettings);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
      void queryClient.invalidateQueries({ queryKey: ['wallets'] });
      void queryClient.invalidateQueries({ queryKey: ['wallet'] });
    },
  });
}
