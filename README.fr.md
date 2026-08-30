# MCPHub — Application de Bureau

[English](README.md) | Français | [中文版](README.zh.md)

MCPHub est une application de bureau qui agrège plusieurs serveurs MCP (Model Context Protocol) derrière un hub unique et facile à gérer. Elle combine une coquille Electron, un backend Node.js/Express et un tableau de bord React — installez-la, ajoutez vos serveurs MCP et exposez-les aux clients IA (Claude Desktop, Cursor, etc.) via de simples points de terminaison HTTP/SSE.

![Aperçu du tableau de bord](assets/dashboard.fr.png)

## ✨ Fonctionnalités

- **Gestion centralisée** - Surveillez et contrôlez tous les serveurs MCP depuis un tableau de bord unifié
- **Routage flexible** - Accédez à tous les serveurs, groupes spécifiques ou serveurs individuels via HTTP/SSE
- **Visibilité granulaire par groupe** - Contrôlez indépendamment la visibilité des Tools, Prompts et Resources de chaque serveur dans un groupe
- **Partage par serveur** - Gardez un serveur privé, partagez-le avec certains utilisateurs ou rendez-le public
- **Routage intelligent** - Découverte d'outils propulsée par IA utilisant la recherche sémantique vectorielle
- **Proxy MCP Apps** - Transmettez de manière transparente les MCP Apps interactives sur les routes mono-serveur
- **Compression des résultats d'outils** - Réduisez les grands résultats texte avant qu'ils n'atteignent les clients
- **Configuration à chaud** - Ajoutez, supprimez ou mettez à jour les serveurs sans temps d'arrêt
- **Support OAuth 2.0** - Modes client et serveur pour une authentification sécurisée
- **Icône de la barre des tâches** - Accès rapide au tableau de bord, aux journaux et à la sortie depuis l'icône système

## 📦 Téléchargement et installation

Téléchargez le dernier installeur Windows depuis la [page Releases](https://github.com/GW19ddd/MCPHub-desktop/releases) :

- `MCPHub-<version>-setup.exe` — installeur NSIS (recommandé)

Étapes d'installation :

1. Lancez l'installeur et suivez l'assistant (vous pouvez choisir le dossier d'installation).
2. Lancez **MCPHub** depuis le raccourci du bureau ou du menu Démarrer.
3. L'application démarre le serveur intégré sur le port `3000` et ouvre le tableau de bord.

> Si votre logiciel de sécurité signale l'installeur, ajoutez-le à la liste blanche — l'application n'est pas signée (pas de certificat de signature de code).

## 🚀 Démarrage rapide

1. Connectez-vous avec les identifiants par défaut : `admin` / `admin123`.
2. Dans la page **Servers**, ajoutez vos serveurs MCP (par ex. `npx -y time-mcp`, `uvx mcp-server-fetch`), ou modifiez `mcp_settings.json` dans le dossier de données de l'application.
3. Connectez vos clients IA :

```
http://localhost:3000/mcp           # Tous les serveurs
http://localhost:3000/mcp/{group}   # Groupe spécifique
http://localhost:3000/mcp/{server}  # Serveur spécifique
http://localhost:3000/mcp/$smart    # Routage intelligent
```

> **Note de sécurité** : Les points de terminaison MCP nécessitent une authentification par défaut. Pour autoriser l'accès sans authentification, désactivez **Activer l'authentification Bearer** dans la section Clés. À utiliser uniquement dans des environnements de confiance.

## 📚 Documentation

- [Documentation (dossier docs/)](https://github.com/GW19ddd/MCPHub-desktop/tree/main/docs)
- [Signaler un bug / Demander une fonctionnalité](https://github.com/GW19ddd/MCPHub-desktop/issues)

## 🧑‍💻 Développement local

```bash
git clone https://github.com/GW19ddd/MCPHub-desktop.git
cd MCPHub-desktop
pnpm install
pnpm dev
```

Le développement local utilise `admin` / `admin123` et stocke sa copie de configuration modifiable dans `data/mcp_settings.dev.json`.

> Pour les utilisateurs Windows, démarrez le backend et le frontend séparément : `pnpm backend:dev`, `pnpm frontend:dev`.

Construire l'application de bureau :

```bash
cd electron
pnpm install
pnpm build        # compile le processus principal Electron
cd ..
npx electron-builder --config electron/electron-builder.yml
```

L'installeur est écrit dans `release/MCPHub-<version>-setup.exe`.

## 🔍 Stack technique

- **Coquille de bureau** : Electron
- **Backend** : Node.js, Express, TypeScript (ESM)
- **Frontend** : React, Vite, Tailwind CSS
- **Stockage** : `mcp_settings.json` (par défaut) ; PostgreSQL via TypeORM avec pgvector pour le Smart Routing
- **Authentification** : JWT + bcrypt ; bearer keys ; serveur OAuth 2.0 intégré (`@node-oauth/oauth2-server`)
- **Protocole** : Model Context Protocol SDK

## 📄 Licence

Sous licence [Apache 2.0 License](LICENSE).
