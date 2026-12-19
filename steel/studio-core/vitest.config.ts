import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', root: process.cwd(), include: ['studio-core/tests/**/*.test.ts'] } });
