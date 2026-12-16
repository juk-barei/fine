import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectDrizzle } from '@nest-native/drizzle';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  decisionRecordSchema,
  decisionStatusSchema,
  walletAddressInputSchema,
  walletDossierSchema,
  type DecisionRecord,
  type WalletDossier,
  type WalletTraceGraph,
} from '@repo/contracts';
import { extractRows } from '../../common/db.ts';
import { ERROR_CODES } from '../../common/errors/codes.ts';
import {
  parse,
  tryDb,
  type DbFailure,
  type ServiceFailure,
  type ValidationFailure,
} from '../../common/effect/index.ts';
import type { AppDatabase } from '../../database.ts';
import {
  buildDossierModel,
  renderDossierHtml,
} from '../../domain/dossiers/dossier-content.ts';
import { buildZip, type ZipEntry } from '../../domain/dossiers/zip.ts';
import { domainError } from '../../domain/shared/errors.ts';
import { WalletsService } from '../wallets/wallets.service.ts';
import {
  DOSSIER_PDF_RENDERER,
  DossierPdfUnavailableError,
  renderDossierPdf,
  type PdfRenderer,
} from './dossier-pdf.ts';

type DossierError = ServiceFailure;

type DecisionRow = {
  id: string;
  wallet_address: string;
  decision: string;
  rationale: string;
  actor_id: string;
  actor_name: string | null;
  actor_email: string | null;
  created_at: Date | string;
};

@Injectable()
export class DossiersService {
  constructor(
    @InjectDrizzle() private readonly db: AppDatabase,
    @Inject(WalletsService) private readonly walletsService: WalletsService,
    @Optional()
    @Inject(DOSSIER_PDF_RENDERER)
    private readonly pdfRenderer?: PdfRenderer,
  ) {}

  dossier(input: unknown): Effect.Effect<WalletDossier, DossierError> {
    const self = this;
    return Effect.gen(function* () {
      const { address } = yield* parse(walletAddressInputSchema, input);
      const detail = yield* self.walletsService.getByAddress({ address });
      if (!detail) {
        return yield* Effect.fail(
          domainError(
            ERROR_CODES.NOT_FOUND,
            'Wallet has not been screened',
            404,
          ),
        );
      }
      const graph: WalletTraceGraph = yield* self.walletsService.graph({
        address,
      });
      const decisions = yield* self.loadDecisions(address);
      const dossier = buildDossierModel({
        generatedAt: new Date().toISOString(),
        detail,
        graph,
        decisions,
      });
      return yield* parse(walletDossierSchema, dossier);
    });
  }

  html(input: unknown): Effect.Effect<string, DossierError> {
    const self = this;
    return Effect.gen(function* () {
      const dossier = yield* self.dossier(input);
      return renderDossierHtml(dossier);
    });
  }

  pdf(input: unknown): Effect.Effect<Buffer, DossierError> {
    const self = this;
    return Effect.gen(function* () {
      const dossier = yield* self.dossier(input);
      const html = renderDossierHtml(dossier);
      return yield* self.renderPdf(html);
    });
  }

  archive(status?: string | null): Effect.Effect<Buffer, DossierError> {
    const self = this;
    return Effect.gen(function* () {
      const parsedStatus =
        status === null || status === undefined
          ? null
          : yield* parse(decisionStatusSchema, status);

      const filter = parsedStatus
        ? sql`where decision_status = ${parsedStatus}`
        : sql``;
      const rows = extractRows<{ address: string }>(
        yield* tryDb(() =>
          self.db.execute(sql`
            select address
            from wallets
            ${filter}
            order by score desc nulls last, address asc
          `),
        ),
      );

      if (rows.length === 0) {
        return yield* Effect.fail(
          domainError(
            ERROR_CODES.NO_DATA,
            'No wallets match this filter',
            404,
          ),
        );
      }

      const entries: ZipEntry[] = [];
      for (const row of rows) {
        const dossier = yield* self.dossier({ address: row.address });
        const html = renderDossierHtml(dossier);
        const data = yield* self.renderPdf(html);
        entries.push({ name: `${row.address}.pdf`, data });
      }
      return buildZip(entries);
    });
  }

  private loadDecisions(
    address: string,
  ): Effect.Effect<DecisionRecord[], ValidationFailure | DbFailure> {
    const self = this;
    return Effect.gen(function* () {
      const rows = extractRows<DecisionRow>(
        yield* tryDb(() =>
          self.db.execute(sql`
            select d.id, d.wallet_address, d.decision, d.rationale,
                   d.actor_id, u.name as actor_name, u.email as actor_email,
                   d.created_at
            from wallet_decisions d
            left join "user" u on u.id = d.actor_id
            where d.wallet_address = ${address}
            order by d.created_at desc, d.id desc
          `),
        ),
      );
      const records = rows.map((row) => ({
        id: row.id,
        walletAddress: row.wallet_address,
        decision: row.decision,
        rationale: row.rationale,
        actorId: row.actor_id,
        actorName: row.actor_name ?? null,
        actorEmail: row.actor_email ?? null,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      }));
      return yield* parse(z.array(decisionRecordSchema), records);
    });
  }

  private renderPdf(html: string): Effect.Effect<Buffer, DossierError> {
    const renderer = this.pdfRenderer ?? renderDossierPdf;
    return Effect.tryPromise({
      try: () => renderer(html),
      catch: (error): DossierError =>
        error instanceof DossierPdfUnavailableError
          ? domainError(
              ERROR_CODES.UPSTREAM_UNAVAILABLE,
              'PDF renderer is not available',
              503,
            )
          : domainError(
              ERROR_CODES.INTERNAL_SERVER_ERROR,
              'Failed to render PDF',
              500,
            ),
    });
  }
}
