import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Transform, Writable } from 'node:stream';
import { Client } from 'pg';
import { from as copyFrom } from 'pg-copy-streams';

interface ManifestFileEntry {
  rows?: number;
  bytes: number;
  sha256: string;
}

interface ServingManifest {
  created_at: string;
  source_snapshot: string;
  rule_config: string;
  format: string;
  files: Record<string, ManifestFileEntry>;
}

const CREATE_WALLET_SERVING_SQL = `
CREATE TABLE IF NOT EXISTS wallet_serving (
    address                        VARCHAR(40)      NOT NULL,
    wallet_class                   VARCHAR(16)      NOT NULL,
    min_hop_level                  SMALLINT,
    primary_seed_address           VARCHAR(40),
    seed_count                     INTEGER          NOT NULL,
    blacklisted_utc                TIMESTAMPTZ,
    total_tx_count                 BIGINT           NOT NULL,
    usdt_tx_count                  BIGINT           NOT NULL,
    trx_tx_count_excl_4444         BIGINT           NOT NULL,
    usdt_volume                    DOUBLE PRECISION,
    tx_lifetime_days               DOUBLE PRECISION,
    min_passthrough_sec_usdt       DOUBLE PRECISION,
    in_out_vol_ratio_usdt          DOUBLE PRECISION,
    burst_ratio_usdt               DOUBLE PRECISION,
    burst_ratio_usdt_any           DOUBLE PRECISION,
    in_degree_usdt                 BIGINT,
    out_degree_usdt                BIGINT,
    fan_out_in_ratio_usdt          DOUBLE PRECISION,
    amount_cv_usdt                 DOUBLE PRECISION,
    jaccard_index                  DOUBLE PRECISION,
    cv_delta_t_all                 DOUBLE PRECISION,
    log1p_total_tx_count           DOUBLE PRECISION,
    log1p_usdt_volume              DOUBLE PRECISION,
    log1p_tx_lifetime_days         DOUBLE PRECISION,
    log1p_cv_delta_t_all           DOUBLE PRECISION,
    log1p_cv_delta_t_out           DOUBLE PRECISION,
    log1p_min_passthrough_sec_usdt DOUBLE PRECISION,
    elig_h1                        BOOLEAN,
    elig_h2_ge5                    BOOLEAN,
    elig_h4                        BOOLEAN,
    elig_h6_all                    BOOLEAN,
    elig_h6_out                    BOOLEAN,
    s1_pass                        BOOLEAN,
    s2_pass                        BOOLEAN,
    s3_pass                        BOOLEAN,
    s4_pass                        BOOLEAN,
    s5_score                       DOUBLE PRECISION,
    s6_pass                        BOOLEAN,
    risk_score                     DOUBLE PRECISION,
    snapshot_id                    VARCHAR(80)      NOT NULL,
    updated_at                     TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);
`;

const CREATE_WALLET_HOP_SERVING_SQL = `
CREATE TABLE IF NOT EXISTS wallet_hop_serving (
    wallet_address             VARCHAR(40) NOT NULL,
    seed_address               VARCHAR(40) NOT NULL,
    parent_address             VARCHAR(40),
    via_tx_hash                VARCHAR(80),
    hop_level                  SMALLINT    NOT NULL,
    direction                  VARCHAR(16),
    via_tx_status              VARCHAR(32)
);
`;

const DROP_SERVING_INDEXES_SQL = `
ALTER TABLE wallet_serving DROP CONSTRAINT IF EXISTS wallet_serving_pkey;
DROP INDEX IF EXISTS idx_wallet_serving_class_risk;
DROP INDEX IF EXISTS idx_wallet_serving_seed;
`;

const CREATE_SERVING_INDEXES_SQL = `
ALTER TABLE wallet_serving
    ADD CONSTRAINT wallet_serving_pkey PRIMARY KEY (address);

CREATE INDEX IF NOT EXISTS idx_wallet_serving_class_risk
    ON wallet_serving (wallet_class, risk_score DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_wallet_serving_seed
    ON wallet_serving (primary_seed_address)
    WHERE primary_seed_address IS NOT NULL;

ANALYZE wallet_serving;
`;

const DROP_HOP_INDEXES_SQL = `
DROP INDEX IF EXISTS idx_hop_wallet;
DROP INDEX IF EXISTS idx_hop_parent;
DROP INDEX IF EXISTS idx_hop_seed;
`;

const CREATE_HOP_INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_hop_wallet
    ON wallet_hop_serving (wallet_address, hop_level);

CREATE INDEX IF NOT EXISTS idx_hop_parent
    ON wallet_hop_serving (parent_address, hop_level);

CREATE INDEX IF NOT EXISTS idx_hop_seed
    ON wallet_hop_serving (seed_address, hop_level);

ANALYZE wallet_hop_serving;
`;

export function assertReplaceAllowed(
  replace: boolean,
  nonEmptyTables: readonly string[],
): void {
  if (replace || nonEmptyTables.length === 0) return;

  throw new Error(
    `Serving tables already contain rows: ${nonEmptyTables.join(', ')}. ` +
      'Re-run the loader with --replace to truncate both enabled tables and rebuild ' +
      'the primary key and secondary indexes.',
  );
}

function parseArgs(argv: string[]) {
  let inputPath: string | null = null;
  let verifyOnly = false;
  let skipVerify = false;
  let skipHops = false;
  let replace = false;

  for (const arg of argv) {
    if (arg === '--verify-only') verifyOnly = true;
    else if (arg === '--skip-verify') skipVerify = true;
    else if (arg === '--skip-hops') skipHops = true;
    else if (arg === '--replace') replace = true;
    else if (!arg.startsWith('--') && inputPath === null) inputPath = arg;
  }

  return { inputPath, verifyOnly, skipVerify, skipHops, replace };
}

function resolveBundleDir(inputPath: string): string {
  const fullPath = resolve(inputPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Bundle path not found: ${fullPath}`);
  }

  const stat = statSync(fullPath);
  if (stat.isDirectory()) {
    if (existsSync(join(fullPath, 'manifest.json'))) {
      return fullPath;
    }
    throw new Error(`Directory does not contain manifest.json: ${fullPath}`);
  }

  if (!fullPath.toLowerCase().endsWith('.zip')) {
    throw new Error(`Expected a bundle directory or .zip file, got: ${fullPath}`);
  }

  const stem = basename(fullPath, '.zip');
  const extractParent = dirname(fullPath);
  const candidateDir = join(extractParent, stem);

  if (existsSync(join(candidateDir, 'manifest.json'))) {
    console.log(`[extract] Using already-extracted bundle: ${candidateDir}`);
    return candidateDir;
  }

  console.log(`[extract] Unpacking ${fullPath} -> ${extractParent} ...`);
  mkdirSync(extractParent, { recursive: true });

  const result =
    process.platform === 'win32'
      ? spawnSync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${fullPath.replace(/'/g, "''")}', '${extractParent.replace(/'/g, "''")}')`,
          ],
          { stdio: 'inherit' },
        )
      : spawnSync('unzip', ['-o', '-q', fullPath, '-d', extractParent], {
          stdio: 'inherit',
        });

  if (result.status !== 0) {
    throw new Error(`Failed to extract zip archive (exit ${result.status ?? 'unknown'})`);
  }

  if (!existsSync(join(candidateDir, 'manifest.json'))) {
    throw new Error(`Extracted archive did not produce ${join(candidateDir, 'manifest.json')}`);
  }

  return candidateDir;
}

async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  const totalBytes = statSync(filePath).size;
  let seenBytes = 0;
  let lastLoggedPct = -10;

  const progress = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      seenBytes += chunk.length;
      const pct = Math.floor((seenBytes / totalBytes) * 100);
      if (pct >= lastLoggedPct + 20) {
        lastLoggedPct = pct;
        process.stdout.write(`  checksum ${basename(filePath)}: ${pct}%\r`);
      }
      callback(null, chunk);
    },
  });

  await pipeline(
    createReadStream(filePath, { highWaterMark: 4 * 1024 * 1024 }),
    progress,
    new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    }),
  );
  process.stdout.write(`  checksum ${basename(filePath)}: 100%\n`);
  return hash.digest('hex');
}

async function tableHasRows(
  client: Client,
  table: 'wallet_serving' | 'wallet_hop_serving',
): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM ${table} LIMIT 1) AS exists`,
  );
  return result.rows[0]?.exists === true;
}

async function copyCsvIntoTable(
  client: Client,
  tableName: string,
  csvPath: string,
): Promise<void> {
  const totalBytes = statSync(csvPath).size;
  let sentBytes = 0;
  let lastLoggedPct = -5;
  const startedAt = Date.now();

  const progress = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      sentBytes += chunk.length;
      const pct = Math.floor((sentBytes / totalBytes) * 100);
      if (pct >= lastLoggedPct + 5) {
        lastLoggedPct = pct;
        const elapsedSec = Math.max((Date.now() - startedAt) / 1000, 0.1);
        const mbPerSec = (sentBytes / (1024 * 1024) / elapsedSec).toFixed(1);
        process.stdout.write(
          `  COPY ${tableName}: ${pct}% (${(sentBytes / (1024 * 1024)).toFixed(0)} MB @ ${mbPerSec} MB/s)\r`,
        );
      }
      callback(null, chunk);
    },
  });

  const copyStream = client.query(
    copyFrom(`COPY ${tableName} FROM STDIN WITH (FORMAT csv, HEADER true)`),
  );

  await pipeline(
    createReadStream(csvPath, { highWaterMark: 4 * 1024 * 1024 }),
    progress,
    copyStream,
  );
  process.stdout.write(`  COPY ${tableName}: 100% done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s\n`);
}

async function main() {
  const { inputPath, verifyOnly, skipVerify, skipHops, replace } = parseArgs(
    process.argv.slice(2),
  );

  if (!inputPath) {
    console.error(
      'Usage: npm run load:serving -- <path-to-bundle-dir-or-zip> [--verify-only] [--skip-verify] [--skip-hops] [--replace]\n' +
        'Re-running against a database whose serving tables already contain rows requires --replace.',
    );
    process.exit(1);
  }

  const bundleDir = resolveBundleDir(inputPath);
  const manifestPath = join(bundleDir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ServingManifest;

  console.log(`[bundle] snapshot=${manifest.source_snapshot}`);
  console.log(`[bundle] rule_config=${manifest.rule_config}`);

  const walletCsv = join(bundleDir, 'wallet_serving.csv');
  const hopCsv = join(bundleDir, 'wallet_hop_serving.csv');
  const hasHopFile = !skipHops && existsSync(hopCsv) && Boolean(manifest.files['wallet_hop_serving.csv']);

  const filesToCheck: Array<[string, string]> = [['wallet_serving.csv', walletCsv]];
  if (hasHopFile) {
    filesToCheck.push(['wallet_hop_serving.csv', hopCsv]);
  }

  if (!skipVerify) {
    console.log('[step 1/4] Verifying SHA-256 checksums against manifest.json...');
    for (const [name, filePath] of filesToCheck) {
      const expected = manifest.files[name];
      if (!expected) throw new Error(`Missing manifest entry for ${name}`);
      const actual = await sha256File(filePath);
      if (actual !== expected.sha256) {
        throw new Error(
          `SHA-256 mismatch for ${name}: expected ${expected.sha256}, got ${actual}`,
        );
      }
      console.log(`  OK ${name} (${expected.rows?.toLocaleString() ?? '?'} rows)`);
    }
  }

  if (verifyOnly) {
    console.log('[done] Verification passed (--verify-only).');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Add it to the repository root .env file.');
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    console.log('[step 2/4] Preparing unindexed serving tables...');
    await client.query(CREATE_WALLET_SERVING_SQL);
    if (hasHopFile) {
      await client.query(CREATE_WALLET_HOP_SERVING_SQL);
    }

    const nonEmptyTables: string[] = [];
    if (await tableHasRows(client, 'wallet_serving')) {
      nonEmptyTables.push('wallet_serving');
    }
    if (hasHopFile && (await tableHasRows(client, 'wallet_hop_serving'))) {
      nonEmptyTables.push('wallet_hop_serving');
    }
    assertReplaceAllowed(replace, nonEmptyTables);

    await client.query(DROP_SERVING_INDEXES_SQL);
    if (replace) {
      await client.query('TRUNCATE TABLE wallet_serving;');
    }

    if (hasHopFile) {
      await client.query(DROP_HOP_INDEXES_SQL);
      if (replace) {
        await client.query('TRUNCATE TABLE wallet_hop_serving;');
      }
    }

    console.log('[step 3/4] Bulk-loading CSV files via COPY FROM STDIN...');
    await copyCsvIntoTable(client, 'wallet_serving', walletCsv);
    if (hasHopFile) {
      await copyCsvIntoTable(client, 'wallet_hop_serving', hopCsv);
    }

    console.log('[step 4/4] Building PRIMARY KEY, secondary indexes, and running ANALYZE...');
    await client.query(CREATE_SERVING_INDEXES_SQL);
    const walletCountRes = await client.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM wallet_serving',
    );
    const walletCount = Number(walletCountRes.rows[0]?.count ?? 0);
    const expectedWallets = manifest.files['wallet_serving.csv']?.rows;
    console.log(
      `  wallet_serving rows: ${walletCount.toLocaleString()} (manifest: ${expectedWallets?.toLocaleString() ?? 'n/a'})`,
    );
    if (expectedWallets !== undefined && walletCount !== expectedWallets) {
      throw new Error(
        `wallet_serving row count mismatch: expected ${expectedWallets}, got ${walletCount}`,
      );
    }

    if (hasHopFile) {
      await client.query(CREATE_HOP_INDEXES_SQL);
      const hopCountRes = await client.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM wallet_hop_serving',
      );
      const hopCount = Number(hopCountRes.rows[0]?.count ?? 0);
      const expectedHops = manifest.files['wallet_hop_serving.csv']?.rows;
      console.log(
        `  wallet_hop_serving rows: ${hopCount.toLocaleString()} (manifest: ${expectedHops?.toLocaleString() ?? 'n/a'})`,
      );
      if (expectedHops !== undefined && hopCount !== expectedHops) {
        throw new Error(
          `wallet_hop_serving row count mismatch: expected ${expectedHops}, got ${hopCount}`,
        );
      }
    }

    console.log('[done] Option B serving tables loaded, indexed, and verified.');
  } finally {
    await client.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error('[error]', error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
