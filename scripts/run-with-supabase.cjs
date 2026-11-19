#!/usr/bin/env node
/**
 * Helper script to execute Prisma commands against Supabase.
 * 
 * Supports:
 * - Loading from .env.supabase (if present), overriding .env
 * - Mapping SUPABASE_DATABASE_URL -> DATABASE_URL
 * - Mapping SUPABASE_DIRECT_URL -> DIRECT_URL
 * - Automatically using DIRECT_URL for Prisma Studio (since Supabase transaction pooler port 6543 doesn't support Studio)
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, '.env');
const envSupabasePath = path.join(rootDir, '.env.supabase');

// Simple env file parser that doesn't depend on node_modules being installed
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

// 1. Load base .env first, then override with .env.supabase if present
loadEnvFile(envPath);
loadEnvFile(envSupabasePath);

// 2. Map dedicated Supabase environment variables if present
if (process.env.SUPABASE_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.SUPABASE_DATABASE_URL;
}
if (process.env.SUPABASE_DIRECT_URL) {
  process.env.DIRECT_URL = process.env.SUPABASE_DIRECT_URL;
}

// 3. For commands like `prisma studio` or seed scripts, use DIRECT_URL if available
// (Supabase transaction pooler at port 6543 has connection limits and doesn't support Prisma Studio)
const command = process.argv.slice(2).join(' ').trim();
if (!command) {
  console.error('\x1b[31m[supabase-runner] Error: No command provided to run.\x1b[0m');
  console.error('Usage: node scripts/run-with-supabase.cjs "<command>"');
  process.exit(1);
}

if ((command.includes('prisma studio') || command.includes('seed.ts')) && process.env.DIRECT_URL) {
  console.log('\x1b[33m[supabase-runner] Using DIRECT_URL for direct session connection.\x1b[0m');
  process.env.DATABASE_URL = process.env.DIRECT_URL;
}

// 4. Validate that a database URL is present
if (!process.env.DATABASE_URL) {
  console.error('\x1b[31m[supabase-runner] Error: DATABASE_URL (or SUPABASE_DATABASE_URL) is not set!\x1b[0m');
  console.error('Please configure your Supabase connection strings in .env or .env.supabase.');
  process.exit(1);
}

console.log(`\x1b[36m[supabase-runner]\x1b[0m Executing: ${command}`);

try {
  execSync(command, {
    stdio: 'inherit',
    cwd: rootDir,
    env: process.env,
  });
} catch (error) {
  process.exit(error.status || 1);
}
