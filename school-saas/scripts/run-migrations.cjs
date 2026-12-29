const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
try { require('dotenv').config({ path: '.env.local' }); } catch (e) {}

async function runMigrations() {
  if (!process.env.DATABASE_URL) {
    console.error('❌ Migration failed: DATABASE_URL is not configured.');
    process.exitCode = 1;
    return;
  }

  console.log('Connecting to database...');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await client.connect();
    console.log('Connected successfully.\n');

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedResult = await client.query('SELECT filename FROM public.schema_migrations');
    const applied = new Set(appliedResult.rows.map((row) => row.filename));

    const migrationsDir = path.join(__dirname, '..', 'supabase', 'migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

    let appliedCount = 0;
    let skippedCount = 0;

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`⏭️  Skipping already applied migration: ${file}`);
        skippedCount += 1;
        continue;
      }

      console.log(`Running migration: ${file}`);
      // GitHub/Windows-authored SQL files may contain a UTF-8 BOM. PostgreSQL
      // treats it as part of the first token, so remove only a leading BOM before execution.
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8').replace(/^\\uFEFF/, '');

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO public.schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
          [file],
        );
        await client.query('COMMIT');
        appliedCount += 1;
        console.log(`✅ ${file} applied successfully.\n`);
      } catch (migrationErr) {
        await client.query('ROLLBACK');
        throw new Error(`${file}: ${migrationErr.message}`);
      }
    }

    console.log(`🎉 Done! Applied ${appliedCount}, skipped ${skippedCount} already-applied migration(s).`);
  } catch (err) {
    console.error('\n❌ Migration failed:');
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

runMigrations();
