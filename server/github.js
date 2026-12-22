// GitHub helpers for onboarding: find a token (only with the user's consent) and create the project repo.
import { execFileSync } from 'node:child_process';
import { readSecrets } from './config.js';

/** method: 'git-credential' (reuse the login Git already stored on this PC) or 'token' (pasted, kept in state/secrets.json). */
export function getToken(method) {
  if (method === 'token') return readSecrets().githubToken || null;
  if (method === 'git-credential') {
    try {
      const out = execFileSync('git', ['credential', 'fill'], {
        input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', windowsHide: true, timeout: 20000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      });
      return (out.split('\n').find((l) => l.startsWith('password=')) || '').slice(9) || null;
    } catch { return null; }
  }
  return null;
}

const headers = (token) => ({ authorization: `token ${token}`, 'user-agent': 'forge', accept: 'application/vnd.github+json', 'content-type': 'application/json' });

export async function whoami(token) {
  const r = await fetch('https://api.github.com/user', { headers: headers(token), signal: AbortSignal.timeout(20000) });
  if (r.status !== 200) throw new Error(r.status === 401 ? 'GitHub rejected the token' : `GitHub error ${r.status}`);
  const j = await r.json();
  return { login: j.login, scopes: r.headers.get('x-oauth-scopes') || '(fine-grained token)' };
}

/** Create the repo, or reuse it if it already exists and is empty. Returns {fullName, url, cloneUrl, created}. */
export async function ensureRepo(token, { name, isPrivate = true, description = '' }) {
  const me = await whoami(token);
  const existing = await fetch(`https://api.github.com/repos/${me.login}/${name}`, { headers: headers(token) });
  if (existing.status === 200) {
    const j = await existing.json();
    if (j.size > 0) throw new Error(`github.com/${j.full_name} already exists and is not empty - choose another name`);
    return { fullName: j.full_name, url: j.html_url, cloneUrl: j.clone_url, created: false };
  }
  const r = await fetch('https://api.github.com/user/repos', {
    method: 'POST', headers: headers(token),
    body: JSON.stringify({ name, private: isPrivate, description: description.slice(0, 300), has_wiki: false }),
  });
  const j = await r.json();
  if (r.status !== 201) throw new Error(`could not create the repo: ${j.message || r.status}`);
  return { fullName: j.full_name, url: j.html_url, cloneUrl: j.clone_url, created: true };
}
