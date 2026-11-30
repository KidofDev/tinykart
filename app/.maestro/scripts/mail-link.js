// Reads the last Chrono Karting e-mail sent to EMAIL by the LOCAL Supabase (`supabase start`) and
// turns its link into the app deep link the e-mail would end on:
//   chronokart://account/callback?token_hash=...&type=signup
// so the flow never goes through a browser. MAIL_API defaults to the Android emulator's view of
// the host (10.0.2.2); iOS simulator: -e MAIL_API=http://127.0.0.1:54324
// Works with Mailpit (Supabase CLI >= 2) and the older Inbucket API.
var api = typeof MAIL_API !== 'undefined' && MAIL_API ? MAIL_API : 'http://10.0.2.2:54324';
var to = EMAIL;
var kind = typeof KIND !== 'undefined' && KIND ? KIND : 'signup';

function mailpitBody() {
  var r = http.get(api + '/api/v1/search?query=' + encodeURIComponent('to:"' + to + '"'));
  if (!r.ok) return null;
  var list = json(r.body).messages || [];
  if (!list.length) return null;
  var m = http.get(api + '/api/v1/message/' + list[0].ID);
  if (!m.ok) return null;
  var msg = json(m.body);
  return (msg.HTML || '') + '\n' + (msg.Text || '');
}

function inbucketBody() {
  var box = to.split('@')[0];
  var r = http.get(api + '/api/v1/mailbox/' + box);
  if (!r.ok) return null;
  var list = json(r.body);
  if (!list.length) return null;
  var m = http.get(api + '/api/v1/mailbox/' + box + '/' + list[list.length - 1].id);
  if (!m.ok) return null;
  var msg = json(m.body);
  return (msg.body.html || '') + '\n' + (msg.body.text || '');
}

var body = null;
for (var i = 0; i < 30 && !body; i++) {
  try {
    body = mailpitBody();
  } catch (e) {
    body = null;
  }
  if (!body) {
    try {
      body = inbucketBody();
    } catch (e) {
      body = null;
    }
  }
}
if (!body)
  throw new Error('no e-mail for ' + to + ' at ' + api + ' (is `supabase start` running?)');

var text = body.replace(/&amp;/g, '&');
var token = /[?&]token=([A-Za-z0-9_\-]+)/.exec(text);
var type = /[?&]type=([a-z_]+)/.exec(text);
if (!token) throw new Error('no token in the e-mail sent to ' + to);
output.link =
  'chronokart://account/callback?token_hash=' + token[1] + '&type=' + (type ? type[1] : kind);
