import { describe, expect, test } from 'vitest';
import { connection, openPool } from '@/server/db/pool';
import { readEnv } from '@/server/env';

const REMOTE = 'postgresql://api_login.abc:word@pooler.example.test:6543/postgres';
const CA = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----';
const good = {
  SUPABASE_URL: 'https://abc.example.test/', SUPABASE_PUBLISHABLE_KEY: 'publishable-key-for-tests', SUPABASE_SECRET_KEY: 'secret-key-for-tests-only', DATABASE_URL: REMOTE, DATABASE_CA: CA,
  FORMA_RETRIEVE_SECRET: 'a-shared-secret-that-is-long-enough', FORMA_SITE_URL: 'https://forma.example.test/',
};

describe('the database connection', () => {
  test('refuses a remote host without the authority that signs its certificate', () => {
    expect(() => openPool(REMOTE)).toThrow(/DATABASE_CA/);
    expect(() => openPool(REMOTE, '  ')).toThrow(/DATABASE_CA/);
  });
  test('checks the certificate, and nothing in the address can turn that off', () => {
    for (const extra of ['', '?sslmode=no-verify', '?sslmode=disable', '?ssl=false', '?ssl=0&sslrootcert=/tmp/x', '?uselibpqcompat=true&sslmode=require']) {
      const c = connection(REMOTE + extra, CA);
      expect(c.ssl, extra).toEqual({ ca: CA, rejectUnauthorized: true });
      expect(c.connectionString, extra).not.toMatch(/ssl|compat/);
    }
  });
  test('needs no certificate on this computer', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) expect(connection(`postgresql://u:p@${host}:5432/postgres`).ssl, host).toBe(false);
    expect(() => connection('postgresql://u:p@localhost.evil.example:5432/postgres')).toThrow(/DATABASE_CA/);
  });
});

describe('settings', () => {
  test('are read once, without trailing slashes, and a certificate may be written on one line', () => {
    const env = readEnv({ ...good, DATABASE_CA: CA.replaceAll('\n', '\\n') });
    expect(env).toMatchObject({ SUPABASE_URL: 'https://abc.example.test', FORMA_SITE_URL: 'https://forma.example.test', DATABASE_CA: CA });
  });
  test('that are missing are named, and what was given is never repeated', () => {
    const { DATABASE_CA: _ca, FORMA_RETRIEVE_SECRET: _secret, ...rest } = good;
    const read = () => readEnv({ ...rest, SUPABASE_SECRET_KEY: 'short-secret' });
    expect(read).toThrow(/DATABASE_CA/);
    expect(read).toThrow(/FORMA_RETRIEVE_SECRET/);
    expect(read).toThrow(/SUPABASE_SECRET_KEY/);
    expect(read).not.toThrow(/short-secret|word/);
  });
});
