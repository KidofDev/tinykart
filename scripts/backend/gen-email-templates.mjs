// Génère supabase/templates/*.html (aux couleurs « Cockpit », FR / EN selon user_metadata.locale).
// Usage : node scripts/backend/gen-email-templates.mjs && npx prettier --write supabase/templates
import { writeFileSync } from 'node:fs';

const C = {
  bg: '#070B14',
  surface: '#0F1626',
  border: '#26324F',
  text: '#EEF3FF',
  dim: '#9FB0D0',
  faint: '#7083A8',
  accent: '#5AA8FF',
  onAccent: '#04112B',
};
const FONT_TEXT = "Inter, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const FONT_DISPLAY = "'Barlow Condensed', 'Arial Narrow', Inter, Arial, sans-serif";

const T = {
  confirmation: {
    fr: {
      title: 'Bienvenue dans Chrono Karting !',
      body: 'Touche le bouton depuis ton téléphone pour confirmer ton adresse et activer ton compte.',
      cta: 'Confirmer mon adresse',
      ignore: 'Tu n’as pas créé de compte ? Ignore cet e-mail.',
    },
    en: {
      title: 'Welcome to Chrono Karting!',
      body: 'Tap the button on your phone to confirm your address and activate your account.',
      cta: 'Confirm my email',
      ignore: 'Didn’t sign up? Just ignore this email.',
    },
    url: true,
  },
  magic_link: {
    fr: {
      title: 'Ton lien de connexion',
      body: 'Touche le bouton depuis ton téléphone pour te connecter. Le lien ne marche qu’une fois.',
      cta: 'Me connecter',
      ignore: 'Tu n’as rien demandé ? Ignore cet e-mail.',
    },
    en: {
      title: 'Your sign-in link',
      body: 'Tap the button on your phone to sign in. The link works only once.',
      cta: 'Sign in',
      ignore: 'Didn’t ask for this? Just ignore this email.',
    },
    url: true,
  },
  recovery: {
    fr: {
      title: 'Nouveau mot de passe',
      body: 'Touche le bouton depuis ton téléphone pour choisir un nouveau mot de passe dans l’app.',
      cta: 'Choisir un mot de passe',
      ignore: 'Tu n’as rien demandé ? Ignore cet e-mail : ton mot de passe ne change pas.',
    },
    en: {
      title: 'Reset your password',
      body: 'Tap the button on your phone to choose a new password in the app.',
      cta: 'Choose a password',
      ignore: 'Didn’t ask for this? Ignore this email: your password stays the same.',
    },
    url: true,
  },
  email_change: {
    fr: {
      title: 'Confirme ta nouvelle adresse',
      body: 'Tu as demandé à passer de {{ .Email }} à {{ .NewEmail }}. Touche le bouton depuis ton téléphone pour confirmer.',
      cta: 'Confirmer la nouvelle adresse',
      ignore: 'Tu n’as rien demandé ? Ignore cet e-mail et change ton mot de passe par précaution.',
    },
    en: {
      title: 'Confirm your new email',
      body: 'You asked to change {{ .Email }} to {{ .NewEmail }}. Tap the button on your phone to confirm.',
      cta: 'Confirm the new email',
      ignore: 'Didn’t ask for this? Ignore this email and change your password to be safe.',
    },
    url: true,
  },
  reauthentication: {
    fr: {
      title: 'Code de vérification',
      body: 'Saisis ce code dans l’app pour confirmer que c’est bien toi :',
      ignore: 'Tu n’as rien demandé ? Ignore cet e-mail et change ton mot de passe par précaution.',
    },
    en: {
      title: 'Verification code',
      body: 'Enter this code in the app to confirm it’s you:',
      ignore: 'Didn’t ask for this? Ignore this email and change your password to be safe.',
    },
    url: false,
  },
};

const block = (t, url) => `
              <tr>
                <td style="padding: 8px 32px 0 32px">
                  <h1 style="margin: 0 0 12px 0; font-family: ${FONT_DISPLAY}; font-size: 28px; line-height: 32px; font-weight: 700; color: ${C.text}">${t.title}</h1>
                  <p style="margin: 0 0 24px 0; font-size: 16px; line-height: 24px; color: ${C.dim}">${t.body}</p>
${
  url
    ? `                  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                    <td style="border-radius: 12px; background: ${C.accent}">
                      <a href="{{ .ConfirmationURL }}" style="display: inline-block; padding: 14px 28px; font-size: 16px; font-weight: 700; color: ${C.onAccent}; text-decoration: none; border-radius: 12px">${t.cta}</a>
                    </td>
                  </tr></table>`
    : `                  <p style="margin: 0; font-family: ${FONT_DISPLAY}; font-size: 40px; line-height: 44px; font-weight: 700; letter-spacing: 8px; color: ${C.accent}">{{ .Token }}</p>`
}
                </td>
              </tr>
              <tr>
                <td style="padding: 16px 32px 0 32px; font-size: 13px; line-height: 18px; color: ${C.faint}">${t.ignore}</td>
              </tr>
${
  url
    ? `              <tr>
                <td style="padding: 16px 32px 0 32px; font-size: 12px; line-height: 18px; color: ${C.faint}">
                  ${t === undefined ? '' : '{{LINKHINT}}'}<br />
                  <a href="{{ .ConfirmationURL }}" style="color: ${C.accent}; word-break: break-all">{{ .ConfirmationURL }}</a>
                </td>
              </tr>`
    : ''
}`;

for (const [name, def] of Object.entries(T)) {
  const fr = block(def.fr, def.url).replace(
    '{{LINKHINT}}',
    'Le bouton ne marche pas ? Copie ce lien :',
  );
  const en = block(def.en, def.url).replace('{{LINKHINT}}', 'Button not working? Copy this link:');
  const html = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <meta name="supported-color-schemes" content="dark" />
    <title>${def.fr.title} · ${def.en.title}</title>
  </head>
  <body style="margin: 0; padding: 0; background: ${C.bg}; font-family: ${FONT_TEXT}">
    <!-- Chrono Karting — Supabase template "${name}" (généré par scripts/backend/gen-email-templates.mjs).
         Langue : user_metadata.locale ("en" => anglais, sinon français). -->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background: ${C.bg}">
      <tr>
        <td align="center" style="padding: 32px 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 520px; background: ${C.surface}; border: 1px solid ${C.border}; border-radius: 20px">
            <tr>
              <td style="padding: 28px 32px 8px 32px; font-family: ${FONT_DISPLAY}; font-size: 14px; letter-spacing: 3px; text-transform: uppercase; color: ${C.accent}; font-weight: 700">Chrono Karting</td>
            </tr>
            {{ if and .Data .Data.locale (eq .Data.locale "en") }}${en}
            {{ else }}${fr}
            {{ end }}
            <tr><td style="padding: 0 0 28px 0"></td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
  writeFileSync(new URL(`../../supabase/templates/${name}.html`, import.meta.url), html);
  console.log('écrit', name);
}
