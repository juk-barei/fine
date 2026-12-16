import { Args, Context, Float, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Inject } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { OptionalAuth, UserHasPermission } from '@thallesp/nestjs-better-auth';
import {
  WALLET_GRAPH_DEFAULT_DEPTH,
  WALLET_GRAPH_DEFAULT_MIN_VALUE_USDT,
  type DecisionStatus,
  type WalletDetail,
  type WalletPage,
  type WalletScreening,
  type WalletTraceGraph,
} from '@repo/contracts';
import { runGraphQL } from '../../common/effect/run.ts';
import { WalletsService } from './wallets.service.ts';

@Resolver()
export class WalletsResolver {
  constructor(
    @Inject(WalletsService) private readonly walletsService: WalletsService,
  ) {}

  @UserHasPermission({ permission: { wallet: ['list'] } })
  @Query('wallets')
  async wallets(
    @Args('limit', { type: () => Int, nullable: true, defaultValue: 20 })
    limit: number,
    @Args('offset', { type: () => Int, nullable: true, defaultValue: 0 })
    offset: number,
    @Args('status', { type: () => String, nullable: true })
    status?: DecisionStatus | null,
    @Context('req')
    req?: FastifyRequest & { user?: { id?: string } | null },
  ): Promise<WalletPage> {
    return runGraphQL(
      this.walletsService.list({ limit, offset, status }, req?.user?.id),
    );
  }

  @UserHasPermission({ permission: { wallet: ['get'] } })
  @Query('wallet')
  async wallet(
    @Args('address', { type: () => String }) address: string,
    @Context('req') req?: FastifyRequest & { user?: { id?: string } | null },
  ): Promise<WalletDetail | null> {
    return runGraphQL(
      this.walletsService.getByAddress({ address }, req?.user?.id),
    );
  }

  @OptionalAuth()
  @Query('previewWallet')
  async previewWallet(
    @Args('address', { type: () => String }) address: string,
  ): Promise<WalletScreening> {
    return runGraphQL(this.walletsService.preview({ address }));
  }

  @UserHasPermission({ permission: { trace: ['read'] } })
  @Query('walletGraph')
  async walletGraph(
    @Args('address', { type: () => String }) address: string,
    @Args('depth', {
      type: () => Int,
      nullable: true,
      defaultValue: WALLET_GRAPH_DEFAULT_DEPTH,
    })
    depth: number,
    @Args('minValueUsdt', {
      type: () => Float,
      nullable: true,
      defaultValue: WALLET_GRAPH_DEFAULT_MIN_VALUE_USDT,
    })
    minValueUsdt: number,
  ): Promise<WalletTraceGraph> {
    return runGraphQL(
      this.walletsService.graph({ address, depth, minValueUsdt }),
    );
  }

  @UserHasPermission({ permission: { wallet: ['create'] } })
  @Mutation('screenWallet')
  async screenWallet(
    @Args('address', { type: () => String }) address: string,
  ): Promise<WalletScreening> {
    return runGraphQL(this.walletsService.screen({ address }));
  }
}
