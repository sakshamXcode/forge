// Start Forge with the computer (asked once in the set-up wizard, toggle in Admin -> System).
//   Windows: Task Scheduler ("Forge" at logon + hourly "Forge Watchdog") via tools/install-tasks.ps1
//   macOS:   ~/Library/LaunchAgents/dev.forge.mentor.plist (RunAtLoad + KeepAlive) via launchctl
//   Linux:   ~/.config/systemd/user/forge.service (Restart=always) via systemctl --user
// Phones (iOS/Android) cannot host a background Node server; Forge reaches them through Telegram instead.
import { run as runProcess } from './proc.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, STATE } from './config.js';

const LABEL = 'dev.forge.mentor';
const plistPath = () => path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const unitPath = () => path.join(os.homedir(), '.config', 'systemd', 'user', 'forge.service');
const run = async (cmd, args) => { const r = await runProcess(cmd, args, { timeoutMs: 120000 }); return { status: r.code, stdout: r.out, stderr: r.err || r.error || '' }; };

export async function status() {
  const platform = process.platform;
  if (platform === 'win32') {
    const [r, w] = await Promise.all([run('schtasks', ['/Query', '/TN', 'Forge']), run('schtasks', ['/Query', '/TN', 'Forge Watchdog'])]);
    return { platform, enabled: r.status === 0, watchdog: w.status === 0, how: 'Task Scheduler: "Forge" at logon + "Forge Watchdog" hourly' };
  }
  if (platform === 'darwin') return { platform, enabled: fs.existsSync(plistPath()), how: `LaunchAgent ${plistPath()}` };
  if (platform === 'linux') {
    const r = await run('systemctl', ['--user', 'is-enabled', 'forge.service']);
    return { platform, enabled: r.stdout.trim() === 'enabled', how: `systemd user service ${unitPath()}` };
  }
  return { platform, enabled: false, unsupported: true, how: 'not supported on this platform' };
}

export async function enable() {
  const node = process.execPath;
  const logs = path.join(STATE, 'logs');
  fs.mkdirSync(logs, { recursive: true });
  if (process.platform === 'win32') {
    const r = await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'install-tasks.ps1')]);
    if (r.status !== 0) throw new Error(`could not register the scheduled tasks: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  } else if (process.platform === 'darwin') {
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${node}</string><string>${path.join(ROOT, 'server', 'index.js')}</string></array>
  <key>WorkingDirectory</key><string>${ROOT}</string>
  <key>EnvironmentVariables</key><dict><key>FORGE_SUPERVISED</key><string>1</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${path.join(logs, 'server.out.log')}</string>
  <key>StandardErrorPath</key><string>${path.join(logs, 'server.out.log')}</string>
</dict></plist>
`;
    fs.mkdirSync(path.dirname(plistPath()), { recursive: true });
    fs.writeFileSync(plistPath(), plist);
    await run('launchctl', ['unload', plistPath()]);
    const r = await run('launchctl', ['load', '-w', plistPath()]);
    if (r.status !== 0) throw new Error(`launchctl failed: ${r.stderr.trim()}`);
  } else if (process.platform === 'linux') {
    const unit = `[Unit]
Description=Forge - local AI mentor (http://127.0.0.1:8770)
After=network-online.target

[Service]
WorkingDirectory=${ROOT}
ExecStart=${node} ${path.join(ROOT, 'server', 'index.js')}
Environment=FORGE_SUPERVISED=1
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
`;
    fs.mkdirSync(path.dirname(unitPath()), { recursive: true });
    fs.writeFileSync(unitPath(), unit);
    await run('systemctl', ['--user', 'daemon-reload']);
    const r = await run('systemctl', ['--user', 'enable', 'forge.service']);
    if (r.status !== 0) throw new Error(`systemctl failed: ${r.stderr.trim()}`);
  } else {
    throw new Error(`autostart is not supported on ${process.platform}`);
  }
  return status();
}

export async function disable() {
  if (process.platform === 'win32') {
    for (const t of ['Forge', 'Forge Watchdog']) await run('schtasks', ['/Delete', '/TN', t, '/F']);
  } else if (process.platform === 'darwin') {
    await run('launchctl', ['unload', '-w', plistPath()]);
    try { fs.unlinkSync(plistPath()); } catch { /* none */ }
  } else if (process.platform === 'linux') {
    await run('systemctl', ['--user', 'disable', 'forge.service']);
    try { fs.unlinkSync(unitPath()); } catch { /* none */ }
  }
  return status();
}

export const _forTests = { plistPath, unitPath };
