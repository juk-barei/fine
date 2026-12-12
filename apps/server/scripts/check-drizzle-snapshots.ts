import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const serverRoot = process.cwd();
const repoRoot = resolve(serverRoot, '../..');
const drizzleDir = join(serverRoot, 'drizzle');
const schemaFile = join(serverRoot, 'src/db/schema.ts');
const drizzleKit = join(
  repoRoot,
  'node_modules/.bin',
  process.platform === 'win32' ? 'drizzle-kit.cmd' : 'drizzle-kit',
);

if (!existsSync(drizzleDir) || !existsSync(schemaFile)) {
  console.error(`[db:check] run from apps/server; missing ${drizzleDir} or ${schemaFile}`);
  process.exit(1);
}

const tempRoot = mkdtempSync(join(serverRoot, '.db-check-'));
const tempDrizzle = join(tempRoot, 'drizzle');
const tempSchema = join(tempRoot, 'schema.ts');

let exitCode = 0;
try {
  cpSync(drizzleDir, tempDrizzle, { recursive: true });
  cpSync(schemaFile, tempSchema);

  const before = new Set(
    readdirSync(tempDrizzle).filter((file) => file.endsWith('.sql')),
  );

  try {
    const output = execFileSync(
      drizzleKit,
      [
        'generate',
        '--dialect',
        'postgresql',
        '--schema',
        relative(repoRoot, tempSchema),
        '--out',
        relative(repoRoot, tempDrizzle),
        '--name',
        'check',
      ],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    if (process.env.DEBUG_DB_CHECK) {
      console.log('[db:check] drizzle-kit output:', output);
    }
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    console.error('[db:check] drizzle-kit failed');
    if (failure.stdout) console.error(failure.stdout.trim());
    if (failure.stderr) console.error(failure.stderr.trim());
    exitCode = 1;
  }

  if (exitCode === 0) {
    if (process.env.DEBUG_DB_CHECK) {
      console.log('[db:check] before:', [...before]);
      console.log('[db:check] after:', readdirSync(tempDrizzle));
    }
    const generated = readdirSync(tempDrizzle).filter(
      (file) => file.endsWith('.sql') && !before.has(file),
    );

    if (generated.length > 0) {
      console.error(
        `[db:check] schema drifts from the committed snapshots: ${generated.join(', ')}`,
      );
      console.error('[db:check] run `npm run db:generate` and commit the result');
      exitCode = 1;
    } else {
      console.log('[db:check] ok: no pending drizzle migration');
    }
  }
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

process.exitCode = exitCode;
