# Politique de confidentialité — Chrono Karting

_Dernière mise à jour : 30 novembre 2026 · [English version below](#privacy-policy--chrono-karting)_

## En bref

Sans compte, Chrono Karting ne collecte **aucune donnée personnelle** : tout reste sur ton téléphone.
Le **compte est optionnel**. Si tu en crées un, tes sessions, circuits, réglages et ton profil pilote
sont sauvegardés sur notre serveur pour que tu les retrouves sur tes autres appareils. Rien d'autre :
pas de publicité, pas de mesure d'audience, pas de traceur, aucune revente ni aucun partage.

## Ce que l'appli utilise, et pourquoi

| Accès | Pourquoi | Où vont les données |
| --- | --- | --- |
| **Localisation précise** | Détecter le circuit, chronométrer les tours, calculer l'écart en direct, tracer la trajectoire. | Sur l'appareil. Avec un compte, les traces de tes sessions sont aussi sauvegardées dans ton espace (voir plus bas). |
| **Localisation en arrière-plan** (optionnel) | Seulement si tu l'actives, et seulement **pendant une session en cours** : le chrono continue quand l'écran est verrouillé. Avec le boîtier KartBox, le téléphone garde une localisation basse précision (environ une fois par minute, non enregistrée) qui maintient la session et la liaison Bluetooth actives, et permet de basculer seul sur le GPS du téléphone si le boîtier décroche. Sur Android, une notification permanente l'indique. Elle s'arrête avec la session. | Sur l'appareil uniquement. |
| **Bluetooth** | Se connecter à ton boîtier GPS KartBox. L'appli ne cherche que ce boîtier et ne sert pas à te localiser. | Sur l'appareil uniquement. |
| **Notifications** (Android 13+) | Afficher la notification « chrono en cours » pendant une session écran éteint. | Rien n'est enregistré. |
| **Vibration, écran toujours allumé** | Signaler un tour sans regarder l'écran ; garder le chrono visible en roulant. | Rien n'est enregistré. |
| **Synthèse vocale** | Annoncer les temps au tour (fonction du système, sans réseau). | Rien n'est enregistré. |

L'appli n'utilise **ni le micro, ni l'appareil photo, ni les contacts, ni les photos, ni l'identifiant publicitaire**.

## Sans compte : données enregistrées sur ton téléphone

Sessions (positions, vitesses, tours, secteurs), circuits, karts, notes de réglages, profil pilote et
préférences sont stockés dans la base locale de l'appli. Ils ne sont **pas** inclus dans la
sauvegarde cloud automatique d'Android.

- **Partage et export** : quand tu partages une image ou exportes un fichier (CSV, GPX, JSON…),
  c'est toi qui choisis l'appli ou le destinataire. Chrono Karting n'envoie rien de lui-même.
- **Suppression** : Réglages → Données → « Tout effacer », ou désinstaller l'appli.

## Avec un compte (optionnel)

| Donnée | Pourquoi |
| --- | --- |
| **Adresse e-mail** | Te connecter, vérifier ton adresse, réinitialiser ton mot de passe. |
| **Identifiant de compte** | Relier tes données à ton compte. Si tu te connectes avec Google ou Apple, nous recevons l'identifiant et l'e-mail que ce service nous transmet (avec Apple, tu peux masquer ton adresse). |
| **Profil pilote** : prénom, niveau, type de kart, catégorie, unités | L'afficher dans l'appli et sur tes autres appareils. |
| **Sessions** : traces GPS (positions, vitesses, horodatage), tours, secteurs, résumés | Sauvegarde et synchronisation entre tes appareils. |
| **Circuits, karts, notes de réglages** | Sauvegarde et synchronisation. |

- **Mot de passe** : jamais stocké en clair, géré par notre fournisseur d'authentification.
- **Hébergement** : [Supabase](https://supabase.com) (base de données et authentification), région
  Union européenne. Supabase agit comme sous-traitant et n'utilise pas tes données pour son propre compte.
- **Sécurité** : connexions chiffrées (HTTPS/TLS). Chaque compte n'a accès qu'à ses propres
  données (règles d'accès appliquées par la base, ligne par ligne). Sur le téléphone, la session de
  connexion est conservée dans le stockage sécurisé du système (Keychain ou Keystore).
- **Utilisation** : uniquement pour faire fonctionner l'appli (sauvegarde, synchronisation, connexion).
  Aucune publicité, aucun profilage, aucune vente, aucun partage avec des tiers.
- **Durée** : tant que ton compte existe. À la suppression du compte, tout est effacé de nos serveurs
  immédiatement (les sauvegardes techniques du fournisseur expirent sous 7 jours au plus).
- **Base légale (RGPD)** : exécution du service que tu demandes en créant un compte (art. 6.1.b).

## Tes droits et la suppression

- **Dans l'appli** : Réglages → Compte → « Exporter mes données » (fichier JSON), « Se déconnecter »
  (tes données restent sur le téléphone), « Supprimer mon compte » (efface le compte et **toutes**
  ses données sur nos serveurs, sans délai).
- **Sans l'appli** : formulaire de demande sur la [page de suppression de compte](delete-account/index.html).
- Tu peux aussi demander l'accès, la rectification ou la portabilité de tes données (voir [Contact](#contact)),
  et saisir la CNIL (www.cnil.fr) si tu estimes que tes droits ne sont pas respectés.

## Carte

Pour afficher une carte, l'appli télécharge des images de fond (« tuiles ») auprès du fournisseur de
cartes configuré dans l'appli (données © contributeurs OpenStreetMap). Comme pour tout site web, ce
fournisseur voit l'**adresse IP** de ton téléphone et les zones de carte demandées. L'appli ne lui
envoie ni ta position en direct, ni tes sessions, ni aucun identifiant. Sans carte affichée, aucune
requête n'est faite. Le chrono fonctionne sans réseau.

## Enfants

L'appli ne s'adresse pas spécialement aux enfants. La création d'un compte est réservée aux
personnes de 15 ans et plus, ou à partir de l'âge où le droit de leur pays le permet sans accord
parental.

## Modifications

Toute nouvelle collecte de données sera annoncée ici **avant**, et l'appli te le dira.

## Contact

Éditeur et contact : voir les [mentions légales](legal.md). Questions publiques : section « Issues » du dépôt du projet.

---

# Privacy Policy — Chrono Karting

_Last updated: November 30, 2026_

## In short

Without an account, Chrono Karting collects **no personal data**: everything stays on your phone.
The **account is optional**. If you create one, your sessions, tracks, setups and driver profile are
backed up on our server so you find them on your other devices. Nothing else: no ads, no analytics,
no trackers, no selling and no sharing.

## What the app uses, and why

| Access | Why | Where the data goes |
| --- | --- | --- |
| **Precise location** | Detect the track, time laps, compute the live delta, draw your line. | On the device. With an account, your session traces are also backed up to your space (see below). |
| **Background location** (optional) | Only if you turn it on, and only **while a session is running**: timing continues when the screen is locked. With the KartBox unit, the phone keeps a low-accuracy location request (about once a minute, not stored) that keeps the session and the Bluetooth link alive, and lets the app switch to the phone's GPS by itself if the unit drops out. On Android a persistent notification shows it. It stops when the session ends. | On the device only. |
| **Bluetooth** | Connect to your KartBox GPS unit. The app only looks for that unit and does not use Bluetooth to locate you. | On the device only. |
| **Notifications** (Android 13+) | Show the "timing in progress" notification during a screen-off session. | Nothing is stored. |
| **Vibration, keep screen on** | Signal a lap without looking; keep the timer visible while driving. | Nothing is stored. |
| **Text-to-speech** | Announce lap times (system feature, offline). | Nothing is stored. |

The app does **not** use the microphone, camera, contacts, photos or advertising ID.

## Without an account: data stored on your phone

Sessions (positions, speeds, laps, sectors), tracks, karts, setup notes, driver profile and
preferences are kept in the app's local database. They are **not** included in Android's automatic
cloud backup.

- **Sharing and export**: when you share an image or export a file (CSV, GPX, JSON…), you choose the
  app or the recipient. Chrono Karting sends nothing on its own.
- **Deletion**: Settings → Data → "Erase everything", or uninstall the app.

## With an account (optional)

| Data | Why |
| --- | --- |
| **E-mail address** | Sign in, verify your address, reset your password. |
| **Account identifier** | Link your data to your account. If you sign in with Google or Apple, we receive the identifier and e-mail that service sends us (Apple lets you hide your address). |
| **Driver profile**: first name, level, kart type, category, units | Show it in the app and on your other devices. |
| **Sessions**: GPS traces (positions, speeds, timestamps), laps, sectors, summaries | Backup and sync between your devices. |
| **Tracks, karts, setup notes** | Backup and sync. |

- **Password**: never stored in clear text, handled by our authentication provider.
- **Hosting**: [Supabase](https://supabase.com) (database and authentication), European Union region.
  Supabase acts as a processor and does not use your data for its own purposes.
- **Security**: encrypted connections (HTTPS/TLS). Each account can only reach its own data (access
  rules enforced by the database, row by row). On the phone, the sign-in session is kept in the
  system's secure storage (Keychain or Keystore).
- **Use**: only to run the app (backup, sync, sign-in). No ads, no profiling, no selling, no sharing
  with third parties.
- **Retention**: as long as your account exists. When you delete your account, everything is erased
  from our servers immediately (the provider's technical backups expire within 7 days at most).
- **Legal basis (GDPR)**: performance of the service you request by creating an account (art. 6.1.b).

## Your rights and deletion

- **In the app**: Settings → Account → "Export my data" (JSON file), "Sign out" (your data stays on
  the phone), "Delete my account" (erases the account and **all** its data on our servers, right away).
- **Without the app**: request form on the [account deletion page](delete-account/index.html).
- You can also ask for access, correction or portability of your data (see [Contact](#contact-1)),
  and complain to your data protection authority.

## Map

To display a map, the app downloads background images ("tiles") from the map provider configured in
the app (data © OpenStreetMap contributors). As with any website, that provider sees your phone's
**IP address** and the map areas requested. The app sends it neither your live position, nor your
sessions, nor any identifier. When no map is shown, no request is made. Timing works offline.

## Children

The app is not specifically aimed at children. Creating an account is reserved for people aged 15 or
over, or from the age at which the law of their country allows it without parental consent.

## Changes

Any new data collection will be announced here **first**, and the app will tell you.

## Contact

Publisher and contact: see the [legal notice](legal.md). Public questions: the project repository's "Issues" section.
