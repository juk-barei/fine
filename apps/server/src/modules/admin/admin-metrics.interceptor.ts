import { Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { InjectDrizzle } from '@nest-native/drizzle';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { AppDatabase } from '../../database.ts';

type SampledRequest = {
  url?: string;
  statusCode?: number;
  body?: {
    operationName?: string | null;
    query?: string | null;
  } | null;
};

type SampledReply = {
  statusCode?: number;
};

@Injectable()
export class AdminMetricsInterceptor implements NestInterceptor {
  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (process.env.NODE_ENV === 'test') {
      return next.handle();
    }

    const type = context.getType<string>();
    if (type !== 'http' && type !== 'graphql') {
      return next.handle();
    }

    let request: SampledRequest | undefined;
    let reply: SampledReply | undefined;

    if (type === 'http') {
      const http = context.switchToHttp();
      request = http.getRequest<SampledRequest>();
      reply = http.getResponse<SampledReply>();
    } else {
      request = GqlExecutionContext.create(context).getContext<{
        req?: SampledRequest;
      }>().req;
    }

    const route = type === 'http' ? (request?.url ?? '') : 'graphql';
    const operation =
      request?.body?.operationName ??
      (request?.body?.query ? 'graphql' : (request?.url ?? route));
    const started = performance.now();

    return next.handle().pipe(
      tap({
        next: () => {
          this.record(
            route,
            operation,
            Math.max(0, performance.now() - started),
            reply?.statusCode ?? 200,
          );
        },
        error: (error: unknown) => {
          const candidate = error as {
            getStatus?: () => number;
            status?: number;
            statusCode?: number;
          };
          const status =
            typeof candidate?.getStatus === 'function'
              ? candidate.getStatus()
              : (candidate?.status ??
                candidate?.statusCode ??
                500);
          this.record(
            route,
            operation,
            Math.max(0, performance.now() - started),
            status,
          );
        },
      }),
    );
  }

  private record(
    route: string,
    operation: string,
    durationMs: number,
    statusCode: number,
  ): void {
    try {
      void Promise.resolve(
        this.db.execute(sql`
          insert into api_request_samples
            (id, route, operation, duration_ms, status_code)
          values
            (${randomUUID()}, ${route}, ${operation}, ${durationMs}, ${statusCode})
        `),
      ).catch(() => undefined);
    } catch {
      // Metrics collection must never break or block the response.
    }
  }
}
