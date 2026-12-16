import { Module } from '@nestjs/common';
import { SettingsResolver } from './settings.resolver.ts';
import { SettingsService } from './settings.service.ts';

@Module({
  providers: [SettingsService, SettingsResolver],
  exports: [SettingsService],
})
export class SettingsModule {}
