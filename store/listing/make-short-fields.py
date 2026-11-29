"""Writes the short store fields and checks every length limit.

Run: python -I store/listing/make-short-fields.py  (from the repo root)
Limits: Play title 30, Play short description 80, iOS name 30, iOS subtitle 30,
iOS keywords 100, iOS promotional text 170, Play release notes 500,
Play full description 4000, iOS description 4000.
"""

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent

SHORT = {
    "fr-FR": {
        "title.txt": "Chrono Karting : chrono GPS",
        "title-ios.txt": "Chrono Karting",
        "short-description.txt": "Chrono karting au GPS : tours, delta en direct, secteurs, analyse. Hors ligne.",
        "subtitle-ios.txt": "Chrono GPS pour le karting",
        "keywords-ios.txt": "kart,chronomètre,lap timer,tour,circuit,GPS,delta,secteur,piste,course,pilote,télémétrie",
        "promotional-text-ios.txt": "Chronomètre tes tours de kart au GPS, avec le delta en direct et l'analyse après la session. Sans compte, sans pub : tout reste sur ton téléphone.",
        "category.txt": "Sports",
    },
    "en-US": {
        "title.txt": "Chrono Karting: GPS lap timer",
        "title-ios.txt": "Chrono Karting",
        "short-description.txt": "GPS karting lap timer: live delta, sectors, lap analysis. Works offline.",
        "subtitle-ios.txt": "GPS lap timer for karting",
        "keywords-ios.txt": "kart,go kart,laptimer,stopwatch,race,track,circuit,GPS,delta,sector,telemetry,driver,motorsport",
        "promotional-text-ios.txt": "Time your karting laps with GPS, see your live delta and analyze every session. No account, no ads: everything stays on your phone.",
        "category.txt": "Sports",
    },
}

LIMITS = {
    "title.txt": 30,
    "title-ios.txt": 30,
    "short-description.txt": 80,
    "subtitle-ios.txt": 30,
    "keywords-ios.txt": 100,
    "promotional-text-ios.txt": 170,
    "release-notes.txt": 500,
    "full-description.txt": 4000,
}


def main() -> int:
    errors = []
    for locale, fields in SHORT.items():
        folder = ROOT / locale
        folder.mkdir(parents=True, exist_ok=True)
        for name, text in fields.items():
            (folder / name).write_text(text + "\n", encoding="utf-8", newline="\n")
        for name, limit in LIMITS.items():
            path = folder / name
            if not path.exists():
                errors.append(f"{locale}/{name}: missing")
                continue
            length = len(path.read_text(encoding="utf-8").rstrip("\n"))
            status = "ok" if length <= limit else "TOO LONG"
            print(f"{locale}/{name}: {length}/{limit} {status}")
            if length > limit:
                errors.append(f"{locale}/{name}: {length} > {limit}")
    for e in errors:
        print("ERROR", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
