# Brief — agent `ux` (intuitivité de toute l'app, hors onboarding)

Worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-ux`, branche `improve/ux`.
Lis d'abord `improve-common.md`, `_common.md` et surtout `.team/UX_AUDIT.md`.

## Périmètre
`app/src/features/{home,sessions,tracks,settings,share,simulator,common,permissions}/**`, les
routes correspondantes de `app/src/app/` (sauf onboarding, account, live), `app/src/app/(tabs)/**`
(sauf la logique de redirection vers l'onboarding), et les namespaces i18n `live` (hors écran Live),
`sessions`, `analysis`, `tracks`, `settings`, `share`, `kartbox`, `common` et `tips`.
**Hors périmètre** : `features/live/**`, `features/charts/**`, `features/map/**` et `design/**`
(agent motion), `features/onboarding/**`, `features/auth/**`.

## Outils déjà disponibles (`@/design`)
- `Skeleton`, `FadeInItem`, `AnimatedNumber`, `PressableScale`.
- `useToast().show({ message, action: { label, onPress }, tone })` : le `ToastProvider` est monté.
  L'agent motion anime ces composants pendant que tu travailles, leurs props ne changent pas.
- `AccountSection` (`@/features/auth/AccountSection`) : bloc Compte à placer en tête des Réglages.
  Il ne rend rien sans backend configuré.
- Réglages `tipsEnabled` et `tipsSeen` (`useSettings()`), pour les aides contextuelles.

## À livrer (tâches 5 à 13, 18 et 19 de PROGRESS.md, détail dans UX_AUDIT.md)
1. **Accueil** :
   - Action principale « Démarrer » dans la zone du pouce (bas de l'écran, au-dessus des onglets).
   - Le circuit choisi est expliqué en clair : « Circuit : détection auto » avec un sélecteur en
     feuille.
   - État GPS et KartBox lisible en une ligne.
   - Salutation avec le prénom (`settings.profile.firstName`) si présent.
   - Premier lancement, quand il n'y a aucune session : carte « Essaie le simulateur » bien visible.
   - Dernière session et record du circuit.
   - **2 taps maximum** pour démarrer, explication de permission comprise. Écris un test qui le
     vérifie.
2. **Squelettes** au lieu de `loading ? null` : Sessions, Détail de session, Fin de session,
   Circuits, Détail de circuit.
3. **Suppressions avec toast « Annuler »** pour les sessions, circuits et karts. Supprimer
   immédiatement de l'UI et ne supprimer réellement qu'à l'expiration du toast, ou bien restaurer :
   choisis et note la décision. « Tout effacer » garde sa confirmation (irréversible et global).
4. **Fin de session** :
   - Résumé en haut avec des chiffres qui défilent (`AnimatedNumber`).
   - Une sortie principale « Voir l'analyse » et une secondaire « Terminé ».
   - Réglages de session repliés (« Ajouter des réglages ») et enregistrés automatiquement.
   - Corrige le débordement horizontal des métriques sur 360 pt.
5. **Détail de session** :
   - Actions principales (Partager, Exporter, Renommer) en haut, dans un menu ou une barre.
   - **Glisser entre les tours** : un geste horizontal sur la zone graphique et carte change le tour
     sélectionné, avec Gesture Handler.
   - La suppression passe par le toast « Annuler ».
6. **États vides avec action** :
   - Circuits : « Créer un circuit » ou « Rouler un tour pour le créer ».
   - Sessions : « Lancer ma première session » (démarre vraiment) et « Essayer le simulateur ».
7. **Tirer pour rafraîchir** sur Sessions (et Circuits). `Screen` accepte déjà `refreshControl`.
8. **Réglages** :
   - `AccountSection` en premier.
   - Groupes simples d'abord (Apparence, Voix et vibrations, Matériel, Données).
   - Puis un groupe « Avancé » replié (tour minimum, précision maximale, delta contre, source,
     tuiles).
   - Une ligne « Revoir la présentation » qui ouvre `router.push('/onboarding?replay=1')`
     (l'agent onboarding implémente la route).
   - Une ligne « Aides contextuelles » (bascule `tipsEnabled` + « Réafficher les aides », qui vide
     `tipsSeen`).
   - Une ligne « Profil pilote » qui édite `settings.profile` (prénom, niveau, type de kart,
     catégorie).
9. **Aides contextuelles** : un composant `features/common/Tip.tsx`.
   - Bulle discrète qui pointe l'élément, affichée **une seule fois** par id (`tipsSeen[id]`),
     fermable, désactivable globalement, annoncée au lecteur d'écran.
   - À placer sur : Démarrer (accueil), choix du tour (détail), poser la ligne (éditeur de circuit),
     filtres de circuits (Sessions).
   - Pour l'arrêt Live par appui long, fournis le composant et le texte ; motion l'intègre dans
     LiveScreen (dis-le dans « Demandes »).
10. **KartBox** : jargon (DFU, masque GNSS, IMU) replié sous « Avancé », libellés concrets.
11. Textes : relis tous les libellés FR et EN de ton périmètre. Ils doivent être courts, concrets et
    utiliser le vocabulaire du pilote. Les erreurs donnent la cause et la solution.
12. Tests Jest de chaque écran modifié : états vide, chargement et erreur, toast « Annuler »,
    2 taps, aide affichée une seule fois.

## Critères de fin
Tâches 5 à 13, 18 et 19 faites. Les flows Maestro existants restent cohérents : si tu changes un
testID utilisé dans `app/.maestro`, mets à jour le flow dans le même commit et liste-le. Qualité
verte. Liste les écrans touchés pour les captures « après ».
