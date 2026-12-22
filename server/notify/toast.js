// Windows toast notifications through Windows PowerShell (no extra modules). Clicking opens Forge.
import { spawn } from 'node:child_process';

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export function toast(title, body, url = 'http://127.0.0.1:8770/') {
  if (process.platform === 'darwin') return simple('osascript', ['-e', `display notification ${JSON.stringify(String(body).slice(0, 300))} with title ${JSON.stringify(String(title))}`]);
  if (process.platform === 'linux') return simple('notify-send', ['--app-name=Forge', String(title), String(body).slice(0, 300)]);
  if (process.platform !== 'win32') return Promise.resolve(false);
  const xml = `<toast activationType="protocol" launch="${xmlEsc(url)}"><visual><binding template="ToastGeneric"><text>${xmlEsc(title)}</text><text>${xmlEsc(body).slice(0, 600)}</text></binding></visual><audio src="ms-winsoundevent:Notification.Default"/></toast>`;
  const ps = [
    "$ErrorActionPreference='Stop'",
    "$ProgressPreference='SilentlyContinue'",
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$x = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$x.LoadXml('${xml.replace(/'/g, "''")}')`,
    '$t = [Windows.UI.Notifications.ToastNotification]::new($x)',
    "$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
    '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show($t)',
  ].join('; ');
  const encoded = Buffer.from(ps, 'utf16le').toString('base64');
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', () => resolve(false));
    // PowerShell may write CLIXML progress records to stderr even on success: trust the exit code.
    child.on('close', (code) => resolve(code === 0 || (code === null && !/Exception|Error/i.test(err))));
  });
}

function simple(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}
