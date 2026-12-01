// node --test docs/delete-account/delete.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const api = require('./delete.js');
const cfg = {
  supabaseUrl: 'https://abcdefgh.supabase.co',
  publishableKey: 'sb_publishable_abcdef',
};

test('parseFragment lit le jeton et décode les erreurs', () => {
  assert.deepEqual(api.parseFragment('#access_token=a.b.c&token_type=bearer&expires_in=3600'), {
    access_token: 'a.b.c',
    token_type: 'bearer',
    expires_in: '3600',
  });
  assert.equal(
    api.parseFragment('#error=access_denied&error_description=User+denied%20access')
      .error_description,
    'User denied access',
  );
  assert.deepEqual(api.parseFragment(''), {});
  assert.deepEqual(api.parseFragment(undefined), {});
});

test('isConfigured : seulement une URL supabase.co en https et une clé', () => {
  assert.equal(api.isConfigured(cfg), true);
  assert.equal(api.isConfigured({ supabaseUrl: '', publishableKey: '' }), false);
  assert.equal(api.isConfigured(undefined), false);
  assert.equal(api.isConfigured({ ...cfg, supabaseUrl: 'http://abcdefgh.supabase.co' }), false);
  assert.equal(
    api.isConfigured({ ...cfg, supabaseUrl: 'https://evil.example/.supabase.co' }),
    false,
  );
  assert.equal(api.isConfigured({ ...cfg, supabaseUrl: 'https://abcdefgh.supabase.co/x' }), false);
  assert.equal(api.isConfigured({ ...cfg, publishableKey: 'x' }), false);
});

test('isConfirmed accepte SUPPRIMER ou DELETE, quelle que soit la casse', () => {
  for (const ok of ['SUPPRIMER', ' supprimer ', 'delete', 'DELETE'])
    assert.equal(api.isConfirmed(ok), true, ok);
  for (const ko of ['', 'supprim', 'yes', null, undefined])
    assert.equal(api.isConfirmed(ko), false, String(ko));
});

test('authorizeUrl encode le retour', () => {
  assert.equal(
    api.authorizeUrl(cfg, 'https://x.github.io/app/delete-account/'),
    'https://abcdefgh.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fx.github.io%2Fapp%2Fdelete-account%2F',
  );
});

test('messageFor : langue, repli sur other', () => {
  assert.match(api.messageFor('rate_limited', 'fr'), /Trop de tentatives/);
  assert.match(api.messageFor('rate_limited', 'en'), /Too many/);
  assert.match(api.messageFor('inconnu', 'en'), /failed/);
  assert.match(api.messageFor('done', 'zz'), /deleted/);
});

test('deleteAccount : requête exacte, succès', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { ok: true, json: async () => ({ status: 'deleted', verified: true }) };
  };
  const r = await api.deleteAccount(cfg, 'tok', fetchImpl);
  assert.deepEqual(r, { ok: true, code: null, report: { status: 'deleted', verified: true } });
  assert.equal(seen.url, 'https://abcdefgh.supabase.co/functions/v1/delete-account');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers.Authorization, 'Bearer tok');
  assert.equal(seen.init.headers.apikey, cfg.publishableKey);
  assert.equal(seen.init.body, '{"confirm":true}');
});

test('deleteAccount : code d erreur du serveur, corps illisible, réseau', async () => {
  const err = (status, body) => async () => ({
    ok: false,
    status,
    json: body === undefined ? async () => Promise.reject(new Error('x')) : async () => body,
  });
  assert.equal(
    (await api.deleteAccount(cfg, 't', err(401, { error: { code: 'unauthorized' } }))).code,
    'unauthorized',
  );
  assert.equal((await api.deleteAccount(cfg, 't', err(500, undefined))).code, 'other');
  assert.equal(
    (await api.deleteAccount(cfg, 't', async () => Promise.reject(new Error('down')))).code,
    'network',
  );
});

test('la page : aucun secret, CSP stricte, script et config chargés', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const config = readFileSync(new URL('./config.js', import.meta.url), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /<script src="config\.js">/);
  assert.match(html, /<script src="delete\.js">/);
  for (const text of [
    html,
    config,
    readFileSync(new URL('./delete.js', import.meta.url), 'utf8'),
  ]) {
    assert.doesNotMatch(text, /sb_secret_|service_role|eyJ[A-Za-z0-9_-]{20,}/);
  }
  assert.match(config, /supabaseUrl: ''/);
});
