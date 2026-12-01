/* Suppression de compte, côté page web (GitHub Pages). Aucune dépendance, aucun secret.
 *
 * Flux : connexion Google (Supabase Auth, flux implicite : le jeton revient dans le fragment de
 * l'URL) → confirmation tapée → POST {supabaseUrl}/functions/v1/delete-account { confirm: true }.
 * Le jeton reste en mémoire : jamais stocké, retiré de l'URL dès la lecture.
 * La configuration publique (URL du projet, clé publishable) est dans config.js.
 */
(function (root) {
  'use strict';

  var CONFIRM_WORDS = ['SUPPRIMER', 'DELETE'];

  /** Extrait access_token / erreur d'un fragment d'URL `#a=b&c=d`. */
  function parseFragment(hash) {
    var out = {};
    String(hash || '')
      .replace(/^#/, '')
      .split('&')
      .forEach(function (pair) {
        if (!pair) return;
        var i = pair.indexOf('=');
        var key = decodeURIComponent(i < 0 ? pair : pair.slice(0, i));
        var value = i < 0 ? '' : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
        out[key] = value;
      });
    return out;
  }

  function isConfigured(cfg) {
    return (
      !!cfg &&
      typeof cfg.supabaseUrl === 'string' &&
      /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.supabaseUrl) &&
      typeof cfg.publishableKey === 'string' &&
      cfg.publishableKey.length > 10
    );
  }

  function isConfirmed(text) {
    return (
      CONFIRM_WORDS.indexOf(
        String(text || '')
          .trim()
          .toUpperCase(),
      ) >= 0
    );
  }

  function authorizeUrl(cfg, redirectTo) {
    return (
      cfg.supabaseUrl +
      '/auth/v1/authorize?provider=google&redirect_to=' +
      encodeURIComponent(redirectTo)
    );
  }

  var MESSAGES = {
    fr: {
      unauthorized: 'Session expirée : reconnecte-toi puis réessaie.',
      rate_limited: 'Trop de tentatives. Réessaie dans une heure.',
      verification_failed:
        'La suppression est incomplète. Relance-la : elle reprend là où elle s’est arrêtée.',
      network: 'Impossible de joindre le serveur. Vérifie ta connexion et réessaie.',
      other: 'La suppression a échoué. Réessaie, ou écris-nous par e-mail.',
      done: 'Compte supprimé. Toutes tes données en ligne ont été effacées.',
    },
    en: {
      unauthorized: 'Session expired: sign in again, then retry.',
      rate_limited: 'Too many attempts. Try again in an hour.',
      verification_failed: 'Deletion is incomplete. Run it again: it resumes where it stopped.',
      network: 'Cannot reach the server. Check your connection and retry.',
      other: 'Deletion failed. Retry, or write to us by email.',
      done: 'Account deleted. All your online data has been erased.',
    },
  };

  function messageFor(code, lang) {
    var table = MESSAGES[lang] || MESSAGES.en;
    return table[code] || table.other;
  }

  /** Appelle la fonction ; renvoie { ok, code, report }. */
  function deleteAccount(cfg, token, fetchImpl) {
    return fetchImpl(cfg.supabaseUrl + '/functions/v1/delete-account', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        apikey: cfg.publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirm: true }),
    }).then(
      function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (body) {
            if (res.ok) return { ok: true, code: null, report: body };
            var code = body && body.error && body.error.code ? body.error.code : 'other';
            return { ok: false, code: code, report: null };
          });
      },
      function () {
        return { ok: false, code: 'network', report: null };
      },
    );
  }

  var api = {
    parseFragment: parseFragment,
    isConfigured: isConfigured,
    isConfirmed: isConfirmed,
    authorizeUrl: authorizeUrl,
    messageFor: messageFor,
    deleteAccount: deleteAccount,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChronoDelete = api;

  // ------------------------------------------------------------------ page
  if (typeof document === 'undefined') return;
  var cfg = root.CHRONO_CONFIG;
  var lang =
    String(root.navigator && root.navigator.language)
      .toLowerCase()
      .indexOf('fr') === 0
      ? 'fr'
      : 'en';
  var $ = function (id) {
    return document.getElementById(id);
  };
  var web = $('web-flow');
  if (!web) return;
  if (!isConfigured(cfg)) {
    web.hidden = true;
    return;
  }
  web.hidden = false;

  var token = null;
  var fragment = parseFragment(root.location.hash);
  if (fragment.access_token) {
    token = fragment.access_token;
    // Le jeton ne doit ni rester dans l'URL ni dans l'historique.
    root.history.replaceState(null, '', root.location.pathname + root.location.search);
  }

  function show(id, text) {
    var el = $(id);
    if (text !== undefined) el.textContent = text;
    el.hidden = false;
  }

  function render() {
    $('step-signin').hidden = !!token;
    $('step-confirm').hidden = !token;
    if (fragment.error_description && !token) show('flow-error', fragment.error_description);
  }

  $('btn-google').addEventListener('click', function () {
    root.location.href = authorizeUrl(cfg, root.location.origin + root.location.pathname);
  });

  $('confirm-input').addEventListener('input', function (e) {
    $('btn-delete').disabled = !isConfirmed(e.target.value);
  });

  $('btn-delete').addEventListener('click', function () {
    if (!token || !isConfirmed($('confirm-input').value)) return;
    $('btn-delete').disabled = true;
    $('flow-error').hidden = true;
    deleteAccount(cfg, token, root.fetch.bind(root)).then(function (r) {
      if (r.ok) {
        token = null;
        $('step-confirm').hidden = true;
        show('flow-done', messageFor('done', lang));
      } else {
        $('btn-delete').disabled = false;
        show('flow-error', messageFor(r.code, lang));
        if (r.code === 'unauthorized') {
          token = null;
          render();
        }
      }
    });
  });

  render();
})(typeof window !== 'undefined' ? window : globalThis);
