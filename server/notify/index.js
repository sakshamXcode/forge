// Notification fan-out: Windows toast + Telegram (official bot API), quiet hours, history.
import { loadConfig, statePath, readSecrets } from '../config.js';
import { appendJSONL, readJSONL } from '../store.js';
import { log } from '../log.js';
import { toast } from './toast.js';
import * as tg from './telegram.js';

const HISTORY = statePath('notifications.jsonl');

function inQuietHours(cfg, now = new Date()) {
  const [a, b] = cfg.notify.quietHours || [];
  if (!a || !b) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  const toM = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const s = toM(a);
  const e = toM(b);
  return s <= e ? mins >= s && mins < e : mins >= s || mins < e;
}

/**
 * @param {{title: string, text: string, level?: 'info'|'warn'|'alert'|'success', phone?: boolean, toast?: boolean, force?: boolean}} m
 * phone=false skips Telegram; force=true ignores quiet hours.
 */
export async function notify(m) {
  const cfg = loadConfig();
  const level = m.level || 'info';
  const entry = { at: new Date().toISOString(), title: m.title, text: m.text, level, job: m.job, channels: {} };
  const url = `http://127.0.0.1:${cfg.port}/`;
  if (process.env.FORGE_NO_NOTIFY) {
    entry.channels.suppressed = true;
    appendJSONL(HISTORY, entry);
    log('notify', `(suppressed) ${level} "${m.title}"`);
    return entry;
  }
  if (cfg.notify.toast.enabled && m.toast !== false) {
    entry.channels.toast = await toast(m.title, m.text.replace(/[*_`]/g, '').slice(0, 300), url);
  }
  const t = cfg.notify.telegram;
  const tgToken = readSecrets().telegramToken;
  if (t?.enabled && tgToken && t.chatId && m.phone !== false) {
    const silent = !m.force && inQuietHours(cfg);
    try {
      // the morning brief often goes out seconds after the PC was switched on, before the network is up
      for (const wait of m.job ? [5000, 15000, 30000, 0] : [0]) {
        try { await tg.send(tgToken, t.chatId, `${m.title}\n${m.text}`, { silent }); break; } catch (e) {
          if (!wait || e.name !== 'TypeError') throw e; // Telegram answered: trying again will not help
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      entry.channels.telegram = silent ? 'sent silently (quiet hours)' : 'sent';
    } catch (e) {
      entry.channels.telegram = `failed: ${e.message}`;
    }
  }
  appendJSONL(HISTORY, entry);
  log('notify', `${level} "${m.title}" -> ${JSON.stringify(entry.channels)}`);
  return entry;
}

export const history = (n = 50) => readJSONL(HISTORY, n).reverse();
export const telegram = tg;
