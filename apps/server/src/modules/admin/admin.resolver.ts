import { Inject } from '@nestjs/common';
import { Mutation, Query, Resolver } from '@nestjs/graphql';
import { UserHasPermission } from '@thallesp/nestjs-better-auth';
import type { AdminIndexStats, AdminMetrics } from '@repo/contracts';
import { runGraphQL } from '../../common/effect/run.ts';
import { AdminService } from './admin.service.ts';

@Resolver()
export class AdminResolver {
  constructor(
    @Inject(AdminService) private readonly adminService: AdminService,
  ) {}

  @UserHasPermission({ permission: { admin: ['read'] } })
  @Query('adminMetrics')
  adminMetrics(): Promise<AdminMetrics> {
    return runGraphQL(this.adminService.metrics());
  }

  @UserHasPermission({ permission: { admin: ['read'] } })
  @Mutation('refreshIndexStats')
  refreshIndexStats(): Promise<AdminIndexStats> {
    return runGraphQL(this.adminService.refreshIndexStats());
  }
}
