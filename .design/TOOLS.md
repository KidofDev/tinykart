# Outils MCP disponibles (vérifiés le 2026-11-30 avec `claude mcp list` et les appels whoami)

| Serveur | État | Limites | Usage dans la refonte |
|---|---|---|---|
| Mobbin | connecté mais **refusé** : « Mobbin MCP requires a paid plan » | — | non utilisé |
| Muzli | connecté, plan Free (@quentin-kidof) | 1 design / semaine, séance de 2 h | recherche : `get_references`, `search_designs`, `get_collection`, `find_by_color`, `get_trending`, `check_palette` |
| Figma | connecté, @kidof, plan Starter, siège Full | 20 lectures / mois ; écritures exemptes ; Code Connect impossible | `create_new_file`, `use_figma` (skill `figma-use`), `generate_figma_design`/`html_to_figma`, rares `get_screenshot` |
| chrome-devtools | connecté (port 9222) | — | captures de la preview web |
| wmux | CLI 2.60 (pas de serveur MCP) | — | panes, navigateur visible par l'utilisateur |

Skills Figma servis : figma-use, figma-generate-library, figma-generate-design, figma-design-to-code, figma-code-connect.
