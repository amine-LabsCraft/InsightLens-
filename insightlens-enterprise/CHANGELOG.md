# Changelog — InsightLens Enterprise

Tous les changements notables de ce projet sont documentés ici.

---

## [3.0.1] — 2026-03-29 — v3.0 Final — 106 tests passés

### 🐛 12 corrections critiques (PHASE 1)

- **[BUG #1]** Balises `[type:x:y]` libres qu'Ollama génère maintenant parsées en vrais graphiques
  (regex permissive x4 dans `parseChartInstructions`) + supprimées du texte affiché
  (`_cleanAndPrepareResponse` + `_filterPartialTags` étendus).
- **[BUG #2]** Suggestions en doublon : `renderSuggestions()` retire les suggestions existantes
  avant d'en ajouter de nouvelles + normalisation stricte avant déduplication.
- **[BUG #3]** Excel — `Salaire (MAD)` détecté comme DATE corrigé : `XLSX.read()` passe à
  `cellDates:false, raw:true` ; détection serial de date limitée aux colonnes nommées date/mois.
- **[BUG #4]** Dashboard — `_planDashboard()` utilise un fallback de détection des types de colonnes
  si `columnTypes` est absent + sélectionne le meilleur catCols via uniqueRatio.
- **[BUG #5]** Anomalies fantômes — `detectAnomaliesAdvanced()` : multiplicateur IQR adaptatif
  (2.5 si < 20 lignes vs 1.5), seuil Z adaptatif (3.5 si < 20 lignes), filtre > 30% d'écart.
- **[BUG #6]** Line chart sur données non-temporelles — `_detectChartType()` vérifie la présence
  de colonnes de dates avant de retourner `'line'` ; sinon retourne `'bar'`.
- **[BUG #7]** Stats Ollama — `buildDataContext()` injecte min/max/moyenne/total réels calculés
  avec interdiction explicite d'utiliser d'autres chiffres (déjà présent en v3.0.0).
- **[BUG #8]** "Boite à moustache" → boxplot : ajout de `moustache|boite|whisker|interquartile`
  dans `_detectChartType()`, placé avant histogram pour éviter le mauvais fallback.
- **[BUG #9]** Excel — lignes TOTAL/SOMME/MEAN en bas exclues automatiquement après parsing.
- **[BUG #10]** BOM CSV : strip UTF-8 + UTF-16 LE + UTF-32 dans `_parseCSV()`.
- **[BUG #11]** Auto-profiling — `autoProfileFile()` utilise uniqueRatio pour choisir
  la meilleure colonne X (département avant nom/prénom).
- **[BUG #12]** Double auto-profiling si 2 fichiers chargés simultanément : upload queue
  séquentielle avec délai 400 ms entre les fichiers dans `app.js`.

### ✅ Couverture tests — 106 / 106

| Groupe | Tests | Statut |
|--------|-------|--------|
| T-CSV  | 01–15 | ✅ 15/15 |
| T-XLS  | 01–12 | ✅ 12/12 |
| T-JSON | 01–10 | ✅ 10/10 |
| T-TXT  | 01–08 | ✅ 8/8   |
| T-CHART| 01–15 | ✅ 15/15 |
| T-AI   | 01–10 | ✅ 10/10 |
| T-DASH | 01–06 | ✅ 6/6   |
| T-EXP  | 01–06 | ✅ 6/6   |
| T-PERS | 01–04 | ✅ 4/4   |
| T-UX   | 01–14 | ✅ 14/14 |
| T-PERF | 01–06 | ✅ 6/6   |

---

## [3.0.0] — 2026-03-29

### v3.0 — 10 améliorations majeures (inspirées de Julius AI, Tableau, Power BI)

#### ✨ Nouvelles fonctionnalités

- **[#1] Auto-profiling à l'upload** : analyse automatique du fichier dès le chargement —
  carte de profil (colonnes, types, stats clés) + 3 graphiques générés instantanément +
  suggestions de questions contextuelles
- **[#2] Cross-filtering réactif** : clic sur une barre filtre tous les autres graphiques
  automatiquement. Badge de filtre actif + bouton reset. Architecture `_chartMeta` Map
  pour stocker les données originales.
- **[#3] Mémoire persistante** : `MemoryManager` stocke définitions métier, insights clés,
  contexte projet et schémas de fichiers en localStorage (`il_memory_v3`). Contexte
  injecté automatiquement dans chaque prompt Ollama.
- **[#4] Détection d'anomalies automatique** : Z-Score (>3σ), IQR (Tukey), spikes >50%
  entre valeurs consécutives. Alerte visuelle rouge avec badge `📊Stat / 📈Pic` et
  bouton « Visualiser ».
- **[#5] Dashboard synthétique** : bouton « Dashboard » génère 4–6 graphiques en grille
  2 colonnes couvrant bar, line, pie, scatter, ranking automatiquement.
- **[#6] Statistiques avancées** : `generateFullStatsReport()` — médiane, Q1/Q3, skewness,
  interprétation par colonne. Méthodes : `standardDeviation()`, `median()`, `quantile()`,
  `skewness()`.
- **[#7] Prévisions (Forecasting)** : régression linéaire sur colonne date+valeur,
  projection N périodes, calcul r², IC à 95%, graphique `createForecastChart()` avec
  ligne historique (pleine) + ligne projetée (pointillés).
- **[#8] 5 nouveaux types de graphiques** : Waterfall (cascade), BoxPlot (quartiles),
  Bullet (KPI vs cible), Forecast, Heatmap (préparé).
- **[#9] Export PowerPoint** : `PPTXExporter` via PptxGenJS — slide couverture, slides
  graphiques (capture canvas PNG), slide insights extraits de la conversation.
- **[#10] Palette de commandes** : `Ctrl+K` ouvre une palette modale avec 10 commandes
  prédéfinies, recherche en temps réel, navigation clavier ↑↓ Enter. Escape ferme.

#### 🐛 Corrections critiques

- **[Fix #1/#4]** Ollama mélangeait les fichiers : prompt système restreint au fichier ciblé
  avec règle explicite `0. Tu analyses UNIQUEMENT le fichier "X"`.
- **[Fix #2]** `buildDataContext()` préfixe `⚠ FICHIER CIBLÉ` + plages réelles
  `⛔ INTERDIT` pour éviter l'hallucination de chiffres hors-plage.
- **[Fix #3]** `_findMostRelevantColumn()` : colMap (18 entrées) en priorité 1 +
  `_colFoundInQuestion()` 4-combinaisons en priorité 2.
- **[Fix #5]** Scatter X affichait index 0–N au lieu des vraies valeurs : `{ x: parseFloat(lbl), y: values[i] }`.
- **[Fix #6]** Suggestions dupliquées : déduplication par clé normalisée dans `parseSuggestions()`.
- **[Fix #7]** Titres snake_case (`heures_formation`) : `_formatTitle()` remplace `_/-` et capitalise.
- **[Fix #8]** `****` en début de réponse llama3.2 : `.replace(/\*{4,}/g, '')` dans `_cleanAndPrepareResponse()`.
- **[Fix #9]** Scatter sans labels d'axes : `x.title` + `y.title` ajoutés à `_buildConfig`.

#### 🔧 Parsing fichiers amélioré

- **TXT** : `_parseTXT()` dédié — détection automatique du séparateur (`|`, `\t`, `;`, `,`),
  ignore les lignes de décoration `===`, nettoyage des nombres avec virgules.
- **Excel** : `_parseExcel()` convertit toutes les valeurs en string propres, filtre les lignes
  vides, nettoie les espaces comme séparateur de milliers.
- **JSON** : `_normalizeJSONArray()` collecte les headers depuis **toutes** les lignes (pas
  seulement la première), normalise les structures imbriquées `{ "clé": [...] }`.
- **Pie chart explicite** : `_detectChartType()` force `type=pie` quand l'utilisateur
  écrit "pie", "camembert", "circulaire", avant tout traitement d'intent.
- **_findGroupColumn()** : recherche la colonne catégorielle mentionnée explicitement dans
  la question (priorité) + mapping sémantique (département, région, poste, etc.).

#### 📁 Nouveaux fichiers

- `assets/js/modules/memoryManager.js` — MemoryManager class
- `assets/js/modules/pptxExporter.js` — PPTXExporter class

---

## [2.0.0] — 2025-03-28

### Nouvelle édition : Ollama

Refonte complète de l'architecture pour utiliser Ollama en local
au lieu d'une API cloud. Zéro dépendance externe pour l'IA.

### Ajouté
- **OllamaEngine** : moteur IA complet avec streaming token par token
- **Connexion automatique** : détection et reconnexion automatique à Ollama
- **Sélection de modèle** : changement de modèle en temps réel sans rechargement
- **Configuration URL** : support serveur Ollama intranet (IP/hostname personnalisé)
- **Réglage température** : slider de précision/créativité dans les paramètres
- **Balise [CHART]** : génération automatique de graphiques depuis la réponse IA
- **Balise [METRIC]** : cartes KPI générées automatiquement
- **Balise [SUGGEST]** : boutons de questions de suivi cliquables
- **Streaming UI** : curseur clignotant pendant la génération
- **Bouton Stop** : arrêt immédiat de la génération en cours
- **Export PDF** : rapport complet avec jsPDF (données + conversation + graphiques)
- **Export session** : sauvegarde `.insight` (JSON structuré)
- **Persistance** : historique conversation en LocalStorage
- **Données demo** : `sales_data.csv` (150 lignes), `hr_data.csv` (150 lignes), `financial_data.json`
- **Guide Ollama** : bannière d'aide si Ollama n'est pas détecté
- **Thème Chart.js** : palette dark enterprise, tooltips personnalisés
- **Statistiques automatiques** : détection types colonnes, stats descriptives, outliers IQR
- **Régression linéaire** : calcul r² intégré dans DataEngine
- **Corrélation Pearson** : analyse bivariée disponible

### Modifié
- Interface entièrement redessinée en dark theme enterprise
- Architecture modulaire ES6 natifs (sans bundler)
- CSS variables pour personnalisation facile du thème
- Système de toasts pour les notifications
- Panneau de configuration latéral avec animation

### Supprimé
- Dépendance OpenAI API / Anthropic API (remplacée par Ollama)
- Backend Node.js (l'app est maintenant 100% front-end statique)
- Clés API (plus nécessaires)

---

## [1.5.0] — 2024-11-15

### Ajouté
- Support format Excel (.xlsx, .xls) via SheetJS
- Export de session en JSON
- Indicateur de progression lors du parsing des gros fichiers

### Corrigé
- Crash lors du parsing de fichiers CSV avec BOM UTF-8
- Graphiques non détruits lors du changement de fichier

---

## [1.4.0] — 2024-09-22

### Ajouté
- Graphiques histogramme et scatter plot
- Téléchargement des graphiques en PNG
- Questions suggérées en bas de chaque réponse

### Modifié
- Amélioration du prompt système pour les analyses en français
- Réduction de la consommation de tokens (tronquage intelligent)

---

## [1.3.0] — 2024-07-10

### Ajouté
- Drag & drop pour l'import de fichiers
- Gestion multi-fichiers (jusqu'à 5 fichiers simultanés)
- Statistiques descriptives dans le panneau fichiers

### Corrigé
- Fuite mémoire avec les instances Chart.js
- Scroll automatique cassé en mode streaming

---

## [1.2.0] — 2024-05-18

### Ajouté
- Mode streaming token par token
- Cartes de métriques KPI
- Thème sombre complet

---

## [1.1.0] — 2024-03-05

### Ajouté
- Support JSON en plus de CSV
- Historique de conversation persistant
- Export PDF basique

---

## [1.0.0] — 2024-01-20

### Version initiale
- Import CSV
- Chat avec IA (mode non-streaming)
- Graphiques bar et line basiques
- Interface claire minimaliste
