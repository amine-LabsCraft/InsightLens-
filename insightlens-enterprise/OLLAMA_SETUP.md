# Guide d'installation Ollama — InsightLens Enterprise v2.0

## Prérequis

- Windows 10/11 64-bit, macOS 12+, ou Linux (Ubuntu 20.04+)
- 8 Go de RAM minimum (16 Go recommandé pour llama3.2:3b)
- 10 Go d'espace disque libre
- Connexion internet pour le téléchargement initial uniquement

---

## Installation rapide (5 minutes)

### Étape 1 — Télécharger Ollama

Rendez-vous sur : **https://ollama.com/download**

| Système | Fichier |
|---------|---------|
| Windows | `OllamaSetup.exe` |
| macOS   | `Ollama-darwin.zip` |
| Linux   | Script curl |

### Étape 2 — Installer un modèle

Ouvrez un terminal (PowerShell, CMD ou Terminal) et exécutez :

```bash
# Modèle recommandé pour InsightLens (léger, rapide, français)
ollama pull llama3.2:3b

# Alternative plus performante (nécessite 8 Go de RAM)
ollama pull llama3.1:8b

# Modèle multilingue avancé (nécessite 16 Go de RAM)
ollama pull mistral:7b
```

### Étape 3 — Démarrer le serveur Ollama

```bash
ollama serve
```

Le serveur écoute par défaut sur `http://localhost:11434`.

### Étape 4 — Ouvrir InsightLens

Double-cliquez sur `index.html` dans le dossier InsightLens.
Le point vert dans l'en-tête indique la connexion réussie.

---

## Configuration réseau (serveur intranet)

Si Ollama tourne sur un serveur dédié (ex: `192.168.1.100`) :

1. Sur le serveur, démarrer Ollama avec :
   ```bash
   OLLAMA_HOST=0.0.0.0:11434 ollama serve
   ```

2. Dans InsightLens, aller dans **Paramètres** (icône engrenage) et changer l'URL :
   ```
   http://192.168.1.100:11434
   ```

3. Cliquer sur **Appliquer**

> **Note sécurité** : Si le serveur est exposé sur le réseau, configurez un reverse proxy (nginx) avec authentification.

---

## Modèles recommandés

| Modèle | RAM nécessaire | Vitesse | Qualité française | Usage |
|--------|---------------|---------|------------------|-------|
| `llama3.2:1b` | 2 Go | Très rapide | Moyenne | Tests rapides |
| `llama3.2:3b` | 4 Go | Rapide | Bonne | **Recommandé** |
| `llama3.1:8b` | 8 Go | Moyen | Très bonne | Production |
| `mistral:7b` | 8 Go | Moyen | Excellente | Analyse avancée |
| `qwen2.5:7b` | 8 Go | Moyen | Très bonne | Données complexes |

---

## Dépannage

### Le statut reste "Ollama hors ligne"

1. Vérifiez qu'Ollama est démarré : `ollama list`
2. Testez l'API : `curl http://localhost:11434/api/version`
3. Vérifiez le pare-feu Windows : autoriser le port 11434

### Erreur "model not found"

```bash
# Lister les modèles installés
ollama list

# Réinstaller le modèle
ollama pull llama3.2:3b
```

### La génération est lente

- Fermez les applications gourmandes en RAM
- Utilisez un modèle plus léger (`llama3.2:1b`)
- Vérifiez que le GPU est utilisé : `ollama ps`

### CORS / Erreur de connexion depuis le navigateur

Si InsightLens est servi depuis un serveur web (pas file://), définissez :
```bash
OLLAMA_ORIGINS=* ollama serve
```

---

## Commandes utiles

```bash
# Lister les modèles installés
ollama list

# Voir les modèles en cours d'exécution
ollama ps

# Supprimer un modèle
ollama rm llama3.2:3b

# Tester un modèle en ligne de commande
ollama run llama3.2:3b "Bonjour, comment vas-tu ?"

# Voir les logs
ollama logs
```

---

## Ressources

- Documentation Ollama : https://ollama.com/docs
- Bibliothèque de modèles : https://ollama.com/library
- GitHub Ollama : https://github.com/ollama/ollama
