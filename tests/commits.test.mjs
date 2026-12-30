// The Commits page: it finds the learner's own commits, shows what they changed without showing a secret, keeps the story they tell,
// and never writes to a repository. Everything happens in a temporary repository with invented people.
import { test, before } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const state = tmpDir('forge-commits-');
process.env.FORGE_STATE_DIR = state;
process.env.FORGE_NO_NOTIFY = '1';
const C = await import('../server/config.js');
const M = await import('../server/commits.js');
const repo = path.join(state, 'work', 'shop'); const other = path.join(state, 'work', 'blog');
const ADA = ['Ada Example', 'ada@example.com']; const BOB = ['Bob Other', 'bob@example.com'];
const run = (dir, args, who = ADA, at = '2026-03-01T10:00:00+05:30') => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_AUTHOR_NAME: who[0], GIT_AUTHOR_EMAIL: who[1], GIT_COMMITTER_NAME: who[0], GIT_COMMITTER_EMAIL: who[1], GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at, GIT_CONFIG_GLOBAL: path.join(state, 'none'), GIT_CONFIG_NOSYSTEM: '1' } });
function commit(dir, files, message, who, at) {
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  run(dir, ['add', '-A', '-f'], who, at); run(dir, ['commit', '-q', '-m', message], who, at); return run(dir, ['rev-parse', 'HEAD']).trim();
}
const lines = (n, t = 'x') => Array.from({ length: n }, (_, i) => `${t} = ${i}`).join('\n');
let first; let second; let secret;
before(() => {
  for (const d of [repo, other]) { fs.mkdirSync(d, { recursive: true }); run(d, ['init', '-q', '-b', 'main']); }
  first = commit(repo, { 'app/search.py': lines(20), 'package-lock.json': lines(400) }, 'feat: search with redis', ADA, '2026-03-01T10:00:00+05:30');
  commit(repo, { 'app/bob.py': lines(9) }, 'feat: something of Bob', BOB, '2026-03-02T10:00:00+05:30');
  secret = commit(repo, { '.env': 'API_KEY=very-secret-value', 'config/secrets.json': '{"k":"very-secret-value"}', 'app/conf.py': lines(8, 'c') }, 'chore: settings', ADA, '2026-03-03T10:00:00+05:30');
  second = commit(repo, { 'app/search.py': lines(26), 'app/n\u00e4m\u00e9 [1].py': lines(7) }, 'fix: <img src=x> search\n\nThe cache was empty.\n\nCo-Authored-By: Claude <noreply@anthropic.com>', ADA, '2026-03-04T10:00:00+05:30');
  C.patchConfig({ repo, user: { name: 'Ada Example' }, commits: { repos: [], author: '' } });
});
const mine = async (id = 'shop') => (await M.overview()).commits.filter((c) => c.repo === id);

test('only the learner\u2019s commits, newest first, without generated files, with the kind of work', async () => {
  const list = await mine(); assert.deepEqual(list.map((c) => c.sha), [second, secret, first]);
  const c = list[2]; assert.deepEqual([c.files, c.plus], [1, 20], 'the lock file is not work'); assert.ok(c.skills.some((s) => /Redis/.test(s)) && c.skills.some((s) => /Python/.test(s)));
  assert.equal(list[0].helped, true); assert.equal(c.helped, false);
  const o = await M.overview(); assert.equal(o.author, 'Ada'); assert.equal(o.next.sha, second); assert.equal(o.repos.find((r) => r.id === 'shop').count, 3);
});
test('one commit with its changes; files that hold secrets are named but never shown', async () => {
  const c = await M.commit('shop', second.slice(0, 9)); assert.match(c.body, /cache was empty/); assert.doesNotMatch(c.body, /Co-Authored/); assert.equal(c.older, secret); assert.equal(c.newer, null);
  assert.ok(c.diff.find((d) => d.path === 'app/search.py').text.includes('+x = 25')); assert.deepEqual(c.files.map((f) => f.path).sort(), ['app/n\u00e4m\u00e9 [1].py', 'app/search.py']); assert.equal(c.diff.length, 2, 'a file with an unusual name is shown too');
  const s = await M.commit('shop', secret); assert.ok(s.files.some((f) => f.path === '.env')); assert.doesNotMatch(JSON.stringify(s.diff), /very-secret-value/);
  assert.doesNotMatch(JSON.stringify(await M.material('shop', secret)), /very-secret-value/, 'nor does Claude get to see them');
  for (const [r, x] of [['shop', 'zz'], ['shop', '--output=x'], ['shop', 'f'.repeat(40)], ['nope', first]]) await assert.rejects(M.commit(r, x), (e) => e.status === 404, `${r} ${x}`);
});
test('a commit counts as told after three answers, a draft never replaces them', async () => {
  const t = { repo: 'shop', sha: second };
  assert.equal((await M.tell({ ...t, problem: 'The search was empty.', change: 'It fills the cache first.' })).told, false);
  await M.keepDraft('shop', second, { short: 'draft' });
  assert.equal((await M.tell({ ...t, reason: 'It was the smallest change.' })).told, true);
  const c = await M.commit('shop', second); assert.equal(c.mine.problem, 'The search was empty.'); assert.equal(c.mine.draft.short, 'draft');
  const o = await M.overview(); assert.equal(o.totals.told, 1); assert.equal(o.next.sha, secret);
  assert.equal((await M.ofFile('app/search.py')).commits.length, 2); assert.deepEqual((await M.ofFile('nothing.py')).commits, []);
});
test('new commits are found, a rewritten history is read again', async () => {
  const third = commit(repo, { 'app/new.py': lines(12) }, 'feat: new', ADA, '2026-03-05T10:00:00+05:30'); assert.deepEqual((await mine()).map((c) => c.sha), [third, second, secret, first]);
  run(repo, ['commit', '-q', '--amend', '-m', 'feat: new, better words'], ADA, '2026-03-05T11:00:00+05:30');
  const list = await mine(); assert.equal(list.length, 4); assert.equal(list[0].subject, 'feat: new, better words'); assert.equal((await M.commit('shop', second)).mine.change, 'It fills the cache first.');
});
test('another repository can be followed and left again; it is only ever read', async () => {
  const sha = commit(other, { 'post.md': lines(9) }, 'docs: first post', ADA, '2026-03-06T10:00:00+05:30');
  const look = () => [run(other, ['status', '--porcelain']), run(other, ['rev-parse', 'HEAD']), run(other, ['for-each-ref']), fs.readdirSync(other).join()].join('|'); const was = look();
  await assert.rejects(M.follow({ path: path.join(state, 'missing') }), /does not exist/); await assert.rejects(M.follow({ path: state }), /no Git repository/); await assert.rejects(M.follow({ path: '' }), /does not exist/);
  await M.follow({ path: `"${other}"`, story: 'a1', name: 'Blog' }); await M.follow({ path: other, story: 'a1', name: 'Blog' });
  const r = M.repos().filter((x) => x.id === 'blog'); assert.equal(r.length, 1); assert.deepEqual([r[0].name, r[0].story, r[0].fixed], ['Blog', 'A1', false]);
  assert.deepEqual((await mine('blog')).map((c) => c.sha), [sha]); await M.commit('blog', sha); await M.tell({ repo: 'blog', sha, problem: 'There was no post.' });
  assert.equal(look(), was, 'the repository is untouched');
  M.unfollow({ path: other }); assert.equal(M.repos().some((x) => x.id === 'blog'), false);
});
test('an empty repository and a missing one do not break the page', async () => {
  const empty = path.join(state, 'work', 'empty'); fs.mkdirSync(empty); run(empty, ['init', '-q']); await M.follow({ path: empty });
  C.patchConfig({ commits: { repos: [...C.loadConfig().commits.repos, { path: path.join(state, 'gone') }] } });
  const o = await M.overview(); assert.equal(o.repos.find((r) => r.id === 'empty').count, 0); assert.equal(o.commits.length > 0, true);
});
