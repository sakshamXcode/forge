// A throwaway folder that is removed when the test process ends, so test runs leave nothing on the disk.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tmpDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  process.on('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* still open somewhere: the next clean-up gets it */ }
  });
  return dir;
}
