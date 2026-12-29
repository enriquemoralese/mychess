import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

test('el lint está en cero', async () => {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  await assert.doesNotReject(promisify(execFile)('node_modules/.bin/biome', ['lint', '--error-on-warnings', '.'], { cwd: raiz }));
});
