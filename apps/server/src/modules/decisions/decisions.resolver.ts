import { Inject, UnauthorizedException } from '@nestjs/common';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UserHasPermission } from '@thallesp/nestjs-better-auth';
import type { FastifyRequest } from 'fastify';
import type { DecisionRecord } from '@repo/contracts';
import { ERROR_CODES } from '../../common/errors/codes.ts';
import { runGraphQL } from '../../common/effect/run.ts';
import { DecisionsService } from './decisions.service.ts';

type AuthenticatedRequest = FastifyRequest & {
  user?: {
    id?: string;
    name?: string | null;
    email?: string | null;
  } | null;
};

@Resolver()
export class DecisionsResolver {
  constructor(
    @Inject(DecisionsService) private readonly decisionsService: DecisionsService,
  ) {}

  @UserHasPermission({ permission: { decision: ['create'] } })
  @Mutation('recordDecision')
  async recordDecision(
    @Args('address', { type: () => String }) address: string,
    @Args('decision', { type: () => String }) decision: string,
    @Args('rationale', {
      type: () => String,
      nullable: true,
      defaultValue: '',
    })
    rationale: string,
    @Context('req') req: AuthenticatedRequest,
  ): Promise<DecisionRecord> {
    if (!req.user?.id) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    return runGraphQL(
      this.decisionsService.record(
        { address, decision, rationale },
        {
          id: req.user.id,
          name: req.user.name ?? null,
          email: req.user.email ?? null,
        },
      ),
    );
  }

  @UserHasPermission({ permission: { decision: ['read'] } })
  @Query('walletDecisions')
  async walletDecisions(
    @Args('address', { type: () => String }) address: string,
  ): Promise<DecisionRecord[]> {
    return runGraphQL(this.decisionsService.list({ address }));
  }
}
