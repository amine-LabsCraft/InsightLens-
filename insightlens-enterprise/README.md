# InsightLens Enterprise v2.0 — Ollama Edition

Plateforme d'analyse de données confidentielle, locale et sans cloud, propulsée par Ollama.

## Fonctionnalités

- **Import multi-format** : CSV, Excel (XLSX/XLS), JSON, TXT jusqu'à 50 MB
- **IA locale Ollama** : llama3.2:3b par défaut, compatible tous modèles Ollama
- **Streaming token par token** : réponses en temps réel
- **Graphiques automatiques** : Chart.js dark theme, bar/line/scatter/pie/histogram
- **Métriques clés** : cartes KPI générées automatiquement
- **Questions suggérées** : navigation guidée dans l'analyse
- **Export PDF** : rapport complet avec jsPDF
- **Export session** : sauvegarde `.insight` (JSON)
- **Persistance** : historique conversation en LocalStorage
- **0% cloud** : aucune donnée ne quitte votre poste

## Structure

```
insightlens-enterprise/
├── index.html                      # Application principale
├── assets/
│   ├── css/
│   │   ├── main.css               # Variables, layout, typo
│   │   ├── components.css         # Boutons, toasts, settings
│   │   ├── chat.css               # Messages, streaming
│   │   └── charts.css             # Graphiques
│   └── js/
│       ├── app.js                 # Point d'entrée
│       ├── config/
│       │   ├── constants.js       # Constantes globales
│       │   ├── ollamaConfig.js    # Configuration Ollama
│       │   └── chartDefaults.js   # Thème Chart.js
│       └── modules/
│           ├── storageManager.js  # LocalStorage
│           ├── fileManager.js     # Parsing CSV/Excel/JSON
│           ├── dataEngine.js      # Statistiques et calculs
│           ├── ollamaEngine.js    # API Ollama + prompts
│           ├── chartEngine.js     # Génération graphiques
│           ├── pdfExporter.js     # Export PDF
│           ├── uiController.js    # Interface utilisateur
│           └── chatEngine.js      # Orchestrateur chat
├── templates/
│   └── system-prompt.md          # Documentation prompts
├── demo/
│   ├── sales_data.csv             # 150 lignes ventes
│   ├── hr_data.csv                # 150 lignes RH
│   └── financial_data.json        # 12 mois financiers
├── OLLAMA_SETUP.md               # Guide installation
├── DEPLOY.md                     # Guide déploiement
└── CHANGELOG.md                  # Historique versions
```

## Démarrage rapide

1. Installer Ollama : `ollama.com/download`
2. Installer le modèle : `ollama pull llama3.2:3b`
3. Démarrer Ollama : `ollama serve`
4. Ouvrir `index.html` dans Chrome ou Firefox
5. Charger un fichier demo depuis `demo/`
6. Poser vos questions !

## Architecture technique

### Modules ES6 natifs
L'application utilise des modules JavaScript ES6 natifs (`type="module"`).
Aucun bundler (webpack, vite) n'est nécessaire pour le développement.

### Pile technologique
| Composant | Technologie | Version |
|-----------|------------|---------|
| IA locale | Ollama | ≥ 0.3 |
| Modèle par défaut | llama3.2 | 3b |
| Graphiques | Chart.js | 4.4 |
| CSV parsing | PapaParse | 5.4 |
| Excel parsing | SheetJS | 0.18 |
| PDF export | jsPDF | 2.5 |
| Fonts | IBM Plex | Google CDN |
| Icons | FontAwesome | 6.5 |

### Communication Ollama
L'application communique avec l'API REST Ollama :
- `GET /api/version` — health check
- `GET /api/tags` — liste des modèles
- `POST /api/chat` — génération avec streaming

## Configuration

Modifier `assets/js/config/ollamaConfig.js` pour personnaliser :

```javascript
export const OLLAMA_CONFIG = {
  baseUrl: 'http://localhost:11434',  // URL du serveur Ollama
  model: 'llama3.2:3b',              // Modèle par défaut
  options: {
    temperature: 0.3,                 // Précision vs créativité
    num_ctx: 4096,                    // Fenêtre de contexte
    num_predict: 1024                 // Longueur max de réponse
  }
};
```

## Licence

Usage interne entreprise. Données confidentielles traitées localement.
