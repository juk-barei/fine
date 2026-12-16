import { Module } from '@nestjs/common';
import { DecisionsResolver } from './decisions.resolver.ts';
import { DecisionsService } from './decisions.service.ts';

@Module({
  providers: [DecisionsService, DecisionsResolver],
  exports: [DecisionsService],
})
export class DecisionsModule {}
