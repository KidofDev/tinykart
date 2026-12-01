# Tâches — api

- [ ] **A1 — Socle** : `_shared/` (réponses d'erreur, CORS, validation zod, limitation de débit, client admin/utilisateur), `deno.json`, `.env.example`, premiers tests Deno.
- [ ] **A2 — Storage** : migration buckets `traces` (privé, `<user_id>/<session_id>.<ext>`, taille max, types MIME) et `avatars` (lecture publique, écriture propriétaire, taille max ; redimensionnement côté app car pas de transformation d'images sur Free) + politiques sur `storage.objects` + tests pgTAP.
- [ ] **A3 — `delete-account`** : suppression définitive et vérifiable (lignes, objets Storage des deux buckets, utilisateur Auth), réponse avec un récapitulatif ; idempotente.
- [ ] **A4 — `export-data`** : export complet (JSON de toutes les tables de l'utilisateur + liens signés courts vers ses traces, ou archive), limité en débit.
- [ ] **A5 — `verify-lap`** : recalcule les tours d'une session depuis sa trace avec `packages/timing-core`, compare aux tours envoyés (tolérance documentée), marque `verified` ; jamais de confiance au client.
- [ ] **A6 — Page web de suppression de compte** : `docs/delete-account/` (existe déjà : mets-la à jour pour le vrai flux, FR/EN, sans secret, hébergeable sur GitHub Pages).
- [ ] **A7 — Cron** : purge des tombstones > 30 jours, fichiers orphelins de `traces`, recalcul des classements (quand `db` aura livré B6).
- [ ] **A8 — Realtime mode stand** (après B6) : politiques sur `realtime.messages` (seuls le pilote et les invités d'une session en direct), format des messages légers (tours, « BOX », « +2 tours », « pousse »), tests.
