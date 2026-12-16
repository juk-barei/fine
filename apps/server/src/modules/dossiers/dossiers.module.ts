import { Module } from '@nestjs/common';
import { WalletsModule } from '../wallets/wallets.module.ts';
import { DossiersController } from './dossiers.controller.ts';
import { DossiersResolver } from './dossiers.resolver.ts';
import { DossiersService } from './dossiers.service.ts';
import {
  DOSSIER_PDF_RENDERER,
  renderDossierPdf,
} from './dossier-pdf.ts';

@Module({
  imports: [WalletsModule],
  controllers: [DossiersController],
  providers: [
    { provide: DOSSIER_PDF_RENDERER, useValue: renderDossierPdf },
    DossiersService,
    DossiersResolver,
  ],
  exports: [DossiersService],
})
export class DossiersModule {}
