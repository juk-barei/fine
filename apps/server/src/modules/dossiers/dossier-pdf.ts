import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export class DossierPdfUnavailableError extends Error {
  constructor(message = 'PDF renderer is not available') {
    super(message);
    this.name = 'DossierPdfUnavailableError';
  }
}

export type PdfRenderer = (html: string) => Promise<Buffer>;
export const DOSSIER_PDF_RENDERER = Symbol('DOSSIER_PDF_RENDERER');

const BROWSER_CANDIDATES = [
  'chromium',
  'chromium-browser',
  'google-chrome',
  'google-chrome-stable',
] as const;
const RENDER_TIMEOUT_MS = 30_000;

function browserCandidates(): string[] {
  const configured = process.env.CHROMIUM_PATH?.trim();
  return configured
    ? [configured, ...BROWSER_CANDIDATES]
    : [...BROWSER_CANDIDATES];
}

/**
 * Render a self-contained HTML dossier to PDF through headless Chromium.
 * Every failure (no browser, timeout, non-zero exit, empty output) surfaces
 * as DossierPdfUnavailableError so the service can map it to 503.
 */
export async function renderDossierPdf(html: string): Promise<Buffer> {
  let tempDirectory: string | undefined;
  try {
    tempDirectory = mkdtempSync(join(tmpdir(), 'fine-dossier-'));
    const htmlPath = join(tempDirectory, 'dossier.html');
    const pdfPath = join(tempDirectory, 'dossier.pdf');
    writeFileSync(htmlPath, html, 'utf8');

    for (const command of browserCandidates()) {
      const result = spawnSync(
        command,
        [
          '--headless=new',
          '--no-sandbox',
          '--disable-gpu',
          '--disable-dev-shm-usage',
          `--print-to-pdf=${pdfPath}`,
          '--no-pdf-header-footer',
          `file://${htmlPath}`,
        ],
        {
          timeout: RENDER_TIMEOUT_MS,
          encoding: 'utf8',
          stdio: 'ignore',
        },
      );
      const spawnError = result.error as NodeJS.ErrnoException | undefined;

      if (spawnError?.code === 'ENOENT') continue;

      if (spawnError) {
        throw new DossierPdfUnavailableError(
          `PDF renderer ${command} failed: ${spawnError.message}`,
        );
      }
      if (result.status !== 0) {
        throw new DossierPdfUnavailableError(
          `PDF renderer ${command} exited with status ${String(result.status)}`,
        );
      }
      if (!existsSync(pdfPath) || statSync(pdfPath).size === 0) {
        throw new DossierPdfUnavailableError(
          `PDF renderer ${command} produced no PDF output`,
        );
      }
      return readFileSync(pdfPath);
    }

    throw new DossierPdfUnavailableError('PDF renderer is not available');
  } catch (error) {
    if (error instanceof DossierPdfUnavailableError) throw error;
    throw new DossierPdfUnavailableError(
      error instanceof Error
        ? `PDF renderer failed: ${error.message}`
        : 'PDF renderer is not available',
    );
  } finally {
    if (tempDirectory !== undefined) {
      rmSync(tempDirectory, { recursive: true, force: true });
    }
  }
}
