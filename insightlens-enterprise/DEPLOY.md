# Guide de déploiement — InsightLens Enterprise v2.0

## Option 1 — Ouverture directe (développement / test)

Ouvrir `index.html` directement dans le navigateur.

> **Important** : Chrome peut bloquer les modules ES6 en `file://`.
> Utilisez Firefox, ou servez via un serveur local.

```bash
# Via Python (si installé)
cd insightlens-enterprise
python -m http.server 8080
# Ouvrir : http://localhost:8080

# Via Node.js (npx serve)
npx serve .
# Ouvrir : http://localhost:3000
```

---

## Option 2 — Serveur local (recommandé)

### Windows — IIS
1. Activer IIS dans "Fonctionnalités Windows"
2. Copier le dossier dans `C:\inetpub\wwwroot\insightlens`
3. Accéder à `http://localhost/insightlens`

### Windows — nginx (portable)
```bash
# Télécharger nginx pour Windows depuis nginx.org
# Copier le dossier dans nginx/html/insightlens
# Démarrer : nginx.exe
```

### Linux / macOS — nginx
```nginx
server {
    listen 80;
    server_name insightlens.local;
    root /var/www/insightlens-enterprise;
    index index.html;

    # Autoriser les modules ES6
    location ~* \.js$ {
        add_header Content-Type application/javascript;
    }

    # CORS pour Ollama (si Ollama est sur un autre serveur)
    location /api/ {
        proxy_pass http://localhost:11434;
        add_header Access-Control-Allow-Origin *;
    }
}
```

---

## Option 3 — Déploiement intranet entreprise

### Architecture recommandée

```
[Poste utilisateur]
      |
      | HTTP (intranet)
      v
[Serveur web intranet]
  insightlens-enterprise/
      |
      | HTTP localhost
      v
[Serveur Ollama]
  llama3.2:3b
```

### Configuration multi-utilisateurs

Si plusieurs utilisateurs partagent le même serveur Ollama :

1. Démarrer Ollama sur le serveur dédié :
   ```bash
   OLLAMA_HOST=0.0.0.0:11434 ollama serve
   ```

2. Chaque utilisateur configure l'URL dans les paramètres InsightLens :
   ```
   http://192.168.1.100:11434
   ```

3. Les données restent sur le poste de chaque utilisateur (LocalStorage).

---

## Option 4 — Electron (application desktop)

Pour empaqueter InsightLens comme application native Windows :

```bash
npm install -g electron
npm install -g electron-packager

# Créer package.json minimal
echo '{"name":"insightlens","version":"2.0.0","main":"main.js"}' > package.json

# Créer main.js
cat > main.js << 'EOF'
const { app, BrowserWindow } = require('electron')
const path = require('path')
function createWindow() {
  const win = new BrowserWindow({ width: 1400, height: 900 })
  win.loadFile('index.html')
}
app.whenReady().then(createWindow)
EOF

# Packager
electron-packager . InsightLens --platform=win32 --arch=x64
```

---

## Checklist déploiement production

- [ ] Ollama démarré et accessible
- [ ] Modèle `llama3.2:3b` (ou autre) installé
- [ ] Serveur web configuré avec types MIME corrects
- [ ] En-têtes CORS configurés si Ollama est sur un autre hôte
- [ ] HTTPS activé si accès depuis internet
- [ ] Sauvegarde des sessions `.insight` en place
- [ ] Sensibilisation utilisateurs : données confidentielles restent locales

---

## Variables d'environnement Ollama

| Variable | Valeur | Description |
|----------|--------|-------------|
| `OLLAMA_HOST` | `0.0.0.0:11434` | Écouter sur toutes les interfaces |
| `OLLAMA_ORIGINS` | `*` | Autoriser tous les CORS |
| `OLLAMA_MODELS` | `/data/models` | Dossier des modèles |
| `OLLAMA_NUM_PARALLEL` | `4` | Requêtes parallèles |
| `OLLAMA_MAX_LOADED_MODELS` | `2` | Modèles en mémoire |

---

## Support navigateurs

| Navigateur | Statut |
|------------|--------|
| Chrome 100+ | Supporté (recommandé) |
| Firefox 100+ | Supporté |
| Edge 100+ | Supporté |
| Safari 16+ | Supporté |
| IE 11 | Non supporté |
