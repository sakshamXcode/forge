// Telegram alerts through the official Bot API (allowed by Telegram, free, rings your phone).
// Setup: create a bot with @BotFather, paste its token on Admin -> Alerts, send your bot any message, press Connect.
const API = 'https://api.telegram.org';

async function call(token, method, body) {
  const r = await fetch(`${API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  if (!j.ok) throw new Error(j.description || `Telegram error (${r.status})`);
  return j.result;
}

/** Check the token and find the chat of whoever last messaged the bot. */
export async function connect(token) {
  const me = await call(token, 'getMe');
  const updates = await call(token, 'getUpdates', { limit: 50, timeout: 0 });
  const msg = [...updates].reverse().map((u) => u.message || u.edited_message).find((m) => m?.chat?.type === 'private');
  if (!msg) return { bot: me.username, chatId: null, hint: `Open Telegram, find @${me.username}, press Start (or send any message), then press Connect again.` };
  return { bot: me.username, chatId: String(msg.chat.id), name: [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') };
}

/** Send a message; silent=true delivers without sound (used during quiet hours). */
export async function send(token, chatId, text, { silent = false } = {}) {
  await call(token, 'sendMessage', { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true, disable_notification: silent });
  return true;
}
