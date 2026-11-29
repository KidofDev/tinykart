# Fiches des stores

Un dossier par langue : `fr-FR/` (langue principale) et `en-US/`. À copier dans Play Console et App Store Connect (voir `docs/PUBLISHING.md`, §§ 8 et 9).

| Fichier                    | Store                         | Limite         |
| -------------------------- | ----------------------------- | -------------- |
| `title.txt`                | Play : titre                  | 30 caractères  |
| `title-ios.txt`            | App Store : nom               | 30             |
| `short-description.txt`    | Play : description courte     | 80             |
| `subtitle-ios.txt`         | App Store : sous-titre        | 30             |
| `full-description.txt`     | Play et App Store : description | 4000         |
| `promotional-text-ios.txt` | App Store : texte promotionnel (modifiable sans nouvelle version) | 170 |
| `keywords-ios.txt`         | App Store : mots-clés, séparés par des virgules sans espace inutile | 100 |
| `release-notes.txt`        | Play : notes de version ; App Store : nouveautés | 500 (Play) |
| `category.txt`             | Les deux : catégorie          |                |
| `review-notes.txt`         | App Store : notes pour la vérification ; Play : instructions d'accès | |
| `background-location.md`   | Play : déclaration de localisation en arrière-plan | |
| `data-safety.md`           | Play : Sécurité des données ; App Store : confidentialité de l'app | |

Les champs courts sont générés et vérifiés par un script (les longueurs sont contrôlées pour tous les fichiers) :

```bash
python -I store/listing/make-short-fields.py
```

Modifie les textes courts dans le script, pas dans les `.txt`, puis relance-le.

## Règles de rédaction

- Pas de nom de marque concurrente, pas de « meilleur », « n° 1 », pas d'emoji dans le titre (règles Play et Apple).
- Pas de promesse de précision chiffrée non mesurée sur le terrain : le boîtier n'a pas encore été testé sur un vrai circuit.
- Garder la mention « ne remplace pas un chronométrage officiel ».
