# Politique de confidentialité — Chrono Karting

_Dernière mise à jour : 1er décembre 2026 · [English version below](#privacy-policy--chrono-karting)_

## En bref

Sans compte, Chrono Karting ne collecte **aucune donnée personnelle** : tout reste sur ton téléphone.
Le **compte est optionnel**. Si tu en crées un, tes sessions, circuits, réglages, ton profil pilote et tes
boîtiers sont sauvegardés sur notre serveur, hébergé dans l'Union européenne, pour que tu les retrouves sur
tes autres appareils. Si tu le choisis, tu peux aussi afficher ton pseudo et tes meilleurs tours dans les
classements, ajouter des amis et ouvrir une session en direct avec un stand. Rien d'autre : pas de
publicité, pas de mesure d'audience, pas de traceur, aucune revente ni aucun partage.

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

Les données de cette partie ne quittent ton téléphone que si tu crées un compte et que tu utilises la
synchronisation ou une fonction en ligne. Elles restent aussi sur ton téléphone.

### Quelles données

| Donnée | Pourquoi |
| --- | --- |
| **Adresse e-mail** | Te connecter, vérifier ton adresse, réinitialiser ton mot de passe. |
| **Identifiant de compte** | Relier tes données à ton compte. |
| **Nom et photo transmis par Google ou Apple** | Si tu te connectes avec Google ou Apple, ce service nous transmet le nom (et, pour Google, la photo) associés à ton compte. Nous ne les utilisons ni pour t'identifier ni dans les classements. Avec Apple, tu peux masquer ton adresse e-mail. |
| **Dates de connexion, adresse IP et type de navigateur ou d'appareil** | Sécurité du compte : repérer une connexion inhabituelle, limiter les abus. Journaux techniques de l'hébergeur. |
| **Profil pilote** : prénom, niveau, type de kart, catégorie, unités, langue | L'afficher dans l'appli et sur tes autres appareils. |
| **Pseudo, profil public (oui/non), photo de profil** (tous optionnels) | Te faire trouver par tes amis, apparaître dans les classements si tu le choisis. |
| **Amitiés et blocages** | Gérer tes demandes d'amis, et les blocages que tu poses ou subis. |
| **Sessions** : date et heure, temps, tours, secteurs, résumé, réglages, notes libres, météo | Sauvegarde et synchronisation entre tes appareils. |
| **Traces de session** : positions GPS (position, vitesse, cap, précision, horodatage) et, si ton boîtier KartBox les envoie, mesures du capteur de mouvement (accélération, rotation) | Retrouver le tracé de la session et l'analyser sur tes autres appareils. Un seul fichier compressé par session. |
| **Circuits personnels, karts, préréglages** : nom, ville, pays, ligne d'arrivée, numéro et centre des karts de location | Sauvegarde et synchronisation. |
| **Boîtiers KartBox** : numéro de série (ou identifiant technique dérivé de l'identifiant Bluetooth, jamais l'adresse Bluetooth en clair), nom donné, version du firmware, dernière connexion | Afficher tes boîtiers et leur état. |
| **Tours vérifiés** (si tu les envoies au classement) : temps, date, type de kart, numéro de kart de location | Classements. |
| **Sessions en direct** (mode stand) : code d'invitation, nom du circuit, dates, personnes invitées | Permettre à un proche de suivre tes tours depuis le stand. |

Pendant une session en direct, seuls les temps de tour et les consignes échangés entre ton téléphone et
le stand transitent. Ils ne sont **pas** enregistrés, et aucune position n'est envoyée.

- **Mot de passe** : jamais stocké en clair, géré par notre fournisseur d'authentification.
- **Hébergement** : [Supabase](https://supabase.com) (base de données, authentification, fichiers,
  temps réel), région **Union européenne (Paris)**. Supabase agit comme sous-traitant et n'utilise pas
  tes données pour son propre compte.
- **Sauvegardes** : copies chiffrées de la base, conservées 30 jours chez GitHub, qui héberge notre
  dépôt et agit comme sous-traitant. Les fichiers de traces n'y figurent pas.
- **Sécurité** : connexions chiffrées (HTTPS/TLS). Chaque compte n'a accès qu'à ses propres données
  (règles appliquées par la base, ligne par ligne). Les autres pilotes ne voient que les informations
  publiques décrites ci-dessous. Sur le téléphone, la session de connexion est conservée dans le
  stockage sécurisé du système (Keychain ou Keystore).
- **Utilisation** : uniquement pour faire fonctionner l'appli (sauvegarde, synchronisation, connexion,
  classements, amis, mode stand). Aucune publicité, aucun profilage, aucune vente, aucun partage avec
  des tiers pour leur propre usage.

### Ce qui est public

Rien n'est public par défaut. Si tu actives ton **profil public** :

- ton **pseudo**, ta **photo de profil** (si tu en as mis une) et tes **meilleurs tours vérifiés**
  (temps, date, type de kart) apparaissent dans les classements, visibles des personnes connectées à l'appli ;
- les **amis acceptés** voient tes tours vérifiés et ton pseudo, même si ton profil n'est pas public
  (l'amitié est un accord mutuel).

Les autres pilotes ne voient jamais ton prénom, ton niveau, tes sessions, tes traces ni ton adresse e-mail.
Un circuit que tu publies ne montre pas ton nom. Les statistiques des karts de location sont agrégées : un
numéro de kart n'apparaît que s'il a été conduit par au moins trois pilotes différents, et jamais avec un pseudo.

### Base légale (RGPD)

| Finalité | Base légale |
| --- | --- |
| Créer et gérer ton compte, sauvegarder et synchroniser tes données, amis, mode stand | Exécution du service que tu demandes (art. 6.1.b). |
| Afficher ton pseudo, ta photo et tes tours dans les classements, publier un circuit | Ton consentement (art. 6.1.a), donné en activant le profil public ou en envoyant un tour. Tu peux le retirer à tout moment. |
| Statistiques anonymes des karts de location | Ton envoi volontaire du tour (art. 6.1.a). Une fois agrégées, les données ne permettent plus de t'identifier. |
| Sécurité du compte, prévention des abus, journaux | Notre intérêt légitime à protéger le service et les comptes (art. 6.1.f). |
| Sauvegardes techniques | Notre intérêt légitime à pouvoir restaurer le service (art. 6.1.f). |

### Durée de conservation

| Donnée | Durée |
| --- | --- |
| Compte et données sauvegardées | Tant que ton compte existe. |
| Session, circuit, kart, boîtier ou préréglage que tu supprimes | Retirés de tes appareils et de notre base. Les lignes supprimées sont purgées définitivement au bout de **30 jours**. Le fichier de trace est supprimé dans l'heure qui suit. |
| Tours vérifiés refusés (tour incohérent avec le circuit) | 90 jours. |
| Sessions en direct | Terminées au plus tard 12 h après leur ouverture ; supprimées 7 jours après la fin. |
| Compteurs anti-abus | 2 jours. |
| Journaux de connexion | Durée limitée au nécessaire pour la sécurité du service. |
| Sauvegardes chiffrées du serveur | 30 jours. |
| Suppression de ton compte | Effacement immédiat de tes données sur nos serveurs (base et fichiers). Les sauvegardes chiffrées expirent dans les 30 jours au plus. |

## Tes droits et la suppression

- **Dans l'appli** :
  - Réglages → Compte → « Exporter mes données » : un fichier JSON avec tes données, et des liens de
    téléchargement de tes traces valables 15 minutes ;
  - Réglages → Compte → « Se déconnecter » : tes données restent sur le téléphone et sur le serveur ;
  - Réglages → Compte → « Supprimer mon compte » : efface le compte et **toutes** ses données sur nos
    serveurs, sans délai.
- **Sans l'appli** : formulaire de demande sur la [page de suppression de compte](delete-account/index.html).
- **Retirer ton consentement aux classements** : passe ton profil en privé à tout moment, ou supprime ton compte.
- **Accès, portabilité** : l'export « Exporter mes données » te donne une copie de tes données.
- **Rectification** : tu modifies tes données directement dans l'appli.
- **Effacement, limitation, opposition** : supprime le contenu concerné dans l'appli, ou écris-nous (voir [Contact](#contact)).
- **Réclamation** : tu peux saisir la CNIL (www.cnil.fr) si tu estimes que tes droits ne sont pas respectés.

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

Éditeur et contact : voir les [mentions légales](legal.md). Pour exercer tes droits sur tes données
personnelles, utilise le contact des mentions légales, pas la section « Issues » du dépôt : les issues sont publiques.
Questions générales : section « Issues » du dépôt du projet.

---

# Privacy Policy — Chrono Karting

_Last updated: December 1, 2026_

## In short

Without an account, Chrono Karting collects **no personal data**: everything stays on your phone.
The **account is optional**. If you create one, your sessions, tracks, setups, driver profile and KartBox
units are backed up on our server, hosted in the European Union, so you find them on your other devices.
If you choose to, you can also show your nickname and best laps on the leaderboards, add friends and open
a live session with a pit stand. Nothing else: no ads, no analytics, no trackers, no selling and no sharing.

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

The data in this part leaves your phone only if you create an account and use sync or an online feature.
It also stays on your phone.

### What data

| Data | Why |
| --- | --- |
| **E-mail address** | Sign in, verify your address, reset your password. |
| **Account identifier** | Link your data to your account. |
| **Name and photo sent by Google or Apple** | If you sign in with Google or Apple, that service sends us the name (and, for Google, the photo) attached to your account. We do not use them to identify you or on the leaderboards. With Apple, you can hide your e-mail address. |
| **Sign-in dates, IP address and browser or device type** | Account security: spot unusual sign-ins, limit abuse. Technical logs kept by the hosting provider. |
| **Driver profile**: first name, level, kart type, category, units, language | Show it in the app and on your other devices. |
| **Nickname, public profile (yes/no), profile photo** (all optional) | Let friends find you, appear on the leaderboards if you choose. |
| **Friendships and blocks** | Manage friend requests, and the blocks you set or receive. |
| **Sessions**: date and time, times, laps, sectors, summary, setup, free notes, weather | Backup and sync between your devices. |
| **Session traces**: GPS positions (position, speed, heading, accuracy, timestamp) and, if your KartBox unit sends them, motion sensor readings (acceleration, rotation) | Retrieve the session line and analyse it on your other devices. One compressed file per session. |
| **Personal tracks, karts, presets**: name, city, country, finish line, rental kart number and rental centre | Backup and sync. |
| **KartBox units**: serial number (or a technical identifier derived from the Bluetooth identifier, never the raw Bluetooth address), name you gave it, firmware version, last connection | Show your units and their status. |
| **Verified laps** (if you send them to the leaderboard): time, date, kart type, rental kart number | Leaderboards. |
| **Live sessions** (stand mode): invitation code, track name, dates, invited people | Let someone at the pit stand follow your laps. |

During a live session, only lap times and the messages exchanged between your phone and the stand pass
through. They are **not** stored, and no position is sent.

- **Password**: never stored in clear text, handled by our authentication provider.
- **Hosting**: [Supabase](https://supabase.com) (database, authentication, files, real-time), European
  Union region (Paris). Supabase acts as a processor and does not use your data for its own purposes.
- **Backups**: encrypted copies of the database, kept for 30 days on GitHub, which hosts our repository and
  acts as a processor. Track files are not included.
- **Security**: encrypted connections (HTTPS/TLS). Each account can only reach its own data (access
  rules enforced by the database, row by row). Other drivers only see the public information described
  below. On the phone, the sign-in session is kept in the system's secure storage (Keychain or Keystore).
- **Use**: only to run the app (backup, sync, sign-in, leaderboards, friends, stand mode). No ads, no
  profiling, no selling, no sharing with third parties for their own use.

### What is public

Nothing is public by default. If you turn on your **public profile**:

- your **nickname**, your **profile photo** (if you added one) and your **best verified laps** (time,
  date, kart type) appear on the leaderboards, visible to signed-in users of the app;
- your **accepted friends** see your verified laps and your nickname, even if your profile is not public
  (friendship is mutual consent).

Other drivers never see your first name, level, sessions, traces or e-mail address. A track you publish
does not show your name. Rental kart statistics are aggregated: a kart number only appears if at least three
different drivers have driven it, and never with a nickname.

### Legal basis (GDPR)

| Purpose | Legal basis |
| --- | --- |
| Create and manage your account, back up and sync your data, friends, stand mode | Performance of the service you request (art. 6.1.b). |
| Show your nickname, photo and laps on the leaderboards, publish a track | Your consent (art. 6.1.a), given when you turn on the public profile or send a lap. You can withdraw it at any time. |
| Anonymous rental kart statistics | Your voluntary sending of the lap (art. 6.1.a). Once aggregated, the data no longer identifies you. |
| Account security, abuse prevention, logs | Our legitimate interest in protecting the service and accounts (art. 6.1.f). |
| Technical backups | Our legitimate interest in being able to restore the service (art. 6.1.f). |

### Retention

| Data | Duration |
| --- | --- |
| Account and backed-up data | As long as your account exists. |
| Session, track, kart, unit or preset you delete | Removed from your devices and from our database. Deleted rows are purged permanently after **30 days**. The trace file is deleted within the following hour. |
| Rejected verified laps (lap inconsistent with the track) | 90 days. |
| Live sessions | Ended at the latest 12 hours after opening; deleted 7 days after they end. |
| Anti-abuse counters | 2 days. |
| Sign-in logs | Limited to what is needed for the security of the service. |
| Encrypted server backups | 30 days. |
| Deletion of your account | Immediate erasure of your data on our servers (database and files). Encrypted backups expire within 30 days at most. |

## Your rights and deletion

- **In the app**:
  - Settings → Account → "Export my data": a JSON file with your data, and download links for your traces
    valid for 15 minutes;
  - Settings → Account → "Sign out": your data stays on the phone and on the server;
  - Settings → Account → "Delete my account": erases the account and **all** its data on our servers, right away.
- **Without the app**: request form on the [account deletion page](delete-account/index.html).
- **Withdraw consent for the leaderboards**: set your profile back to private at any time, or delete your account.
- **Access, portability**: the "Export my data" option gives you a copy of your data.
- **Correction**: edit your data directly in the app.
- **Erasure, restriction, objection**: delete the relevant content in the app, or write to us (see [Contact](#contact-1)).
- **Complaint**: you can complain to your data protection authority (in France, the CNIL, www.cnil.fr).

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

Publisher and contact: see the [legal notice](legal.md). To exercise your rights over your personal data,
use the contact in the legal notice, not the "Issues" section of the repository, which is public.
General questions: the project repository's "Issues" section.
