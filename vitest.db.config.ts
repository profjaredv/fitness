import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// These tests empty the database, so its name must end in "_test".
if (!new URL(process.env.DATABASE_URL ?? 'postgres://none/none').pathname.endsWith('_test')) {
  throw new Error('Set DATABASE_URL to a database whose name ends in _test')
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/db/**/*.test.ts'], fileParallelism: false },
})
