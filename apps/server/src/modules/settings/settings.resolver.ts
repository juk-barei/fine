import { Args, Context, Float, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Inject, UnauthorizedException } from '@nestjs/common';
import { UserHasPermission } from '@thallesp/nestjs-better-auth';
import type { FastifyRequest } from 'fastify';
import { ERROR_CODES, type SettingsChange, type UserSettings } from '@repo/contracts';
import { runGraphQL } from '../../common/effect/run.ts';
import { SettingsService } from './settings.service.ts';

type SettingsRequest = FastifyRequest & {
  user?: { id?: string } | null;
};

function requireUserId(req: SettingsRequest): string {
  const userId = req.user?.id;
  if (!userId) {
    throw new UnauthorizedException({
      code: ERROR_CODES.UNAUTHORIZED,
      message: 'Authentication required',
    });
  }
  return userId;
}

@Resolver()
export class SettingsResolver {
  constructor(
    @Inject(SettingsService) private readonly settingsService: SettingsService,
  ) {}

  @UserHasPermission({ permission: { settings: ['read'] } })
  @Query('settings')
  async settings(@Context('req') req: SettingsRequest): Promise<UserSettings> {
    const userId = requireUserId(req);
    return runGraphQL(this.settingsService.get(userId));
  }

  @UserHasPermission({ permission: { settings: ['read'] } })
  @Query('settingsHistory')
  async settingsHistory(
    @Context('req') req: SettingsRequest,
  ): Promise<SettingsChange[]> {
    const userId = requireUserId(req);
    return runGraphQL(this.settingsService.history(userId));
  }

  @UserHasPermission({ permission: { settings: ['update'] } })
  @Mutation('updateSettings')
  async updateSettings(
    @Args('highScoreThreshold', { type: () => Float }) highScoreThreshold: number,
    @Args('moderateScoreThreshold', { type: () => Float })
    moderateScoreThreshold: number,
    @Args('ruleCountThreshold', { type: () => Int }) ruleCountThreshold: number,
    @Args('indirectExposureThreshold', { type: () => Float })
    indirectExposureThreshold: number,
    @Context('req') req: SettingsRequest,
  ): Promise<UserSettings> {
    const userId = requireUserId(req);
    return runGraphQL(
      this.settingsService.update(
        {
          highScoreThreshold,
          moderateScoreThreshold,
          ruleCountThreshold,
          indirectExposureThreshold,
        },
        userId,
        userId,
      ),
    );
  }
}
