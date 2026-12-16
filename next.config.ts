import type { NextConfig } from 'next';

const stub = process.env.FORMA_API_STUB;

const config: NextConfig = {
  reactStrictMode: true,
  // A second folder lets a real build run while `next dev` is open.
  distDir: process.env.FORMA_DIST ?? '.next',
  poweredByHeader: false,
  serverExternalPackages: ['sharp', 'pg'],
  outputFileTracingRoot: __dirname,
  // Screen tests and design work can run against a stand-in API. Never set this on a real deployment.
  ...(stub && !process.env.VERCEL ? { rewrites: async () => ({ beforeFiles: [{ source: '/api/v1/:path*', destination: `${stub}/api/v1/:path*` }], afterFiles: [], fallback: [] }) } : {}),
};

export default config;
