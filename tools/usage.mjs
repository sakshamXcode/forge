// node tools/usage.mjs - how much of the Claude plan's session (5h) and weekly window is used (one tiny Haiku call).
import { spawn } from 'node:child_process';
import { findClaude } from '../server/claude.js';

const child = spawn(findClaude(), ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--model', 'haiku', '--tools', ''], { windowsHide: true });
let buf = '';
let info = null;
child.stdout.on('data', (d) => { buf += d; });
child.on('close', () => {
  for (const line of buf.split('\n')) { try { const e = JSON.parse(line); if (e.type === 'rate_limit_event') info = e.rate_limit_info; } catch { /* partial line */ } }
  console.log(JSON.stringify(info, null, 1));
});
child.stdin.end('Reply with: ok');
