import { Inject } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { UserHasPermission } from '@thallesp/nestjs-better-auth';
import type { WalletDossier } from '@repo/contracts';
import { runGraphQL } from '../../common/effect/run.ts';
import { DossiersService } from './dossiers.service.ts';

@Resolver()
export class DossiersResolver {
  constructor(
    @Inject(DossiersService) private readonly dossiersService: DossiersService,
  ) {}

  @UserHasPermission({ permission: { dossier: ['read'] } })
  @Query('walletDossier')
  async walletDossier(
    @Args('address', { type: () => String }) address: string,
  ): Promise<WalletDossier> {
    return runGraphQL(this.dossiersService.dossier({ address }));
  }
}
