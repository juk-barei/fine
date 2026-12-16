import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import { UserHasPermission } from '@thallesp/nestjs-better-auth';
import type { FastifyReply } from 'fastify';
import { runGraphQL } from '../../common/effect/run.ts';
import { DossiersService } from './dossiers.service.ts';

@Controller('api/dossiers')
export class DossiersController {
  constructor(
    @Inject(DossiersService) private readonly dossiersService: DossiersService,
  ) {}

  @UserHasPermission({ permission: { dossier: ['export'] } })
  @Get('archive')
  async archive(
    @Query('status') status: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const buffer = await runGraphQL(
      this.dossiersService.archive(status ?? null),
    );
    reply
      .header('content-type', 'application/zip')
      .header(
        'content-disposition',
        'attachment; filename="fine-dossiers.zip"',
      )
      .send(buffer);
  }

  @UserHasPermission({ permission: { dossier: ['export'] } })
  @Get(':address/pdf')
  async pdf(
    @Param('address') address: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const buffer = await runGraphQL(this.dossiersService.pdf({ address }));
    reply
      .header('content-type', 'application/pdf')
      .header(
        'content-disposition',
        `attachment; filename="${address}.pdf"`,
      )
      .send(buffer);
  }

  @UserHasPermission({ permission: { dossier: ['export'] } })
  @Get(':address/html')
  async html(
    @Param('address') address: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const html = await runGraphQL(this.dossiersService.html({ address }));
    reply
      .header('content-type', 'text/html; charset=utf-8')
      .send(html);
  }
}
