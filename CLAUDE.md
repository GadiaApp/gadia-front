# Gadia, application web

Les règles communes sont dans le `CLAUDE.md` du dossier parent.

## Composants : Aether d'abord

Aether (`@gadia/aether-ui`, dépôt `aether-ui`) est la bibliothèque d'interface de Gadia.

- **Un composant qui peut être générique se fait dans Aether, pas ici**, même si une seule page en a besoin aujourd'hui.
- Avant d'en créer un, chercher dans la démonstration d'Aether (`bun start` dans `aether-ui`), puis dans `aether-ui/projects/aether-ui/src/lib`.
- Restent ici : les pages, les appels à l'API, les règles de l'école et les textes qui dépendent des données.
- Un composant d'ici qui n'appelle pas l'API et ne connaît aucune règle de l'école doit passer dans Aether.
