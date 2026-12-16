import { Module } from '@nestjs/common';
import {
  TRACE_SOURCE,
  WALLET_SCORER,
  WALLET_SERVING_ENRICHER,
} from './scoring.ts';
import { ServingWalletScorer } from './serving-scorer.adapter.ts';
import { ServingTraceSource } from './serving-trace.adapter.ts';
import { WalletsResolver } from './wallets.resolver.ts';
import { WalletsService } from './wallets.service.ts';

@Module({
  providers: [
    ServingWalletScorer,
    ServingTraceSource,
    { provide: WALLET_SCORER, useExisting: ServingWalletScorer },
    { provide: WALLET_SERVING_ENRICHER, useExisting: ServingWalletScorer },
    { provide: TRACE_SOURCE, useExisting: ServingTraceSource },
    WalletsService,
    WalletsResolver,
  ],
  exports: [WalletsService],
})
export class WalletsModule {}
