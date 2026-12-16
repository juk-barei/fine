import {
  Injectable,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectDrizzle } from '@nest-native/drizzle';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AppDatabase } from '../../database.ts';
import { setDbQueryRecorder } from '../../common/metrics/db-metrics.ts';
import { AdminMetricsInterceptor } from './admin-metrics.interceptor.ts';
import { AdminResolver } from './admin.resolver.ts';
import { AdminService } from './admin.service.ts';

type QuerySample = {
  label: string;
  durationMs: number;
};

@Injectable()
export class DbQueryRecorderService implements OnModuleInit, OnModuleDestroy {
  private readonly batchSize = 10;
  private buffer: QuerySample[] = [];

  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  onModuleInit(): void {
    setDbQueryRecorder((label, durationMs) => {
      this.buffer.push({ label, durationMs });
      if (this.buffer.length >= this.batchSize) {
        void this.flush();
      }
    });
  }

  onModuleDestroy(): Promise<void> {
    setDbQueryRecorder(null);
    return this.flush();
  }

  private async flush(): Promise<void> {
    if (this.buffer.length === 0) return;
    const batch = this.buffer;
    this.buffer = [];
    const rows = batch.map(
      (sample) =>
        sql`(${randomUUID()}, ${sample.label}, ${sample.durationMs})`,
    );
    try {
      await this.db.execute(sql`
        insert into db_query_samples (id, label, duration_ms)
        values ${sql.join(rows, sql`, `)}
      `);
    } catch {
      // Query telemetry is best-effort; drop the batch on failure.
    }
  }
}

@Module({
  providers: [
    AdminService,
    AdminResolver,
    AdminMetricsInterceptor,
    DbQueryRecorderService,
  ],
  exports: [AdminService, AdminMetricsInterceptor],
})
export class AdminModule {}
