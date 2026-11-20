import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const here = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Monorepo: let Next find the workspace root (and the shared packages).
  turbopack: { root: path.join(here, '../..') },
  outputFileTracingRoot: path.join(here, '../..'),
  transpilePackages: ['@ra/engine', '@ra/comments', '@ra/sim'],
  poweredByHeader: false,
};

export default nextConfig;
