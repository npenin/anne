---
name: recette-moule
description: Écrire une nouvelle recette au format du dépôt (recettes/*.json) à partir d'une simple idée et d'un moule, qu'il soit dans data/moules-guy-demarle.json ou inconnu. À utiliser dès qu'on demande de créer, imaginer, proposer ou adapter une recette pour un moule ("une recette citron-pavot pour le moule 6 lapins", "j'ai un moule de 22 cm, fais-moi un gâteau aux pommes").
---

# Recette pour un moule

Entrées : une idée (saveur, plat, occasion) et un moule. Sortie : un fichier `recettes/<slug>.json`, en français, en brouillon.

## Règles du dépôt

- **`draft: true`, toujours.** Hors brouillon signifie « réalisée et vérifiée en cuisine ». Ne jamais passer une recette à `false`, ne jamais modifier une recette hors brouillon sans demande explicite.
- Les recettes vérifiées sont la référence : leurs quantités, températures et temps priment sur les tables générales.
- Œufs entiers. S'il manque de la préparation après arrondi, compléter avec du lait ou de la crème.
- Chaque recette est propre à son idée et à son moule : pas une base déclinée à l'identique.

## Démarche

Le script est `.claude/skills/recette-moule/mold.py`.

### 1. Identifier le moule

```bash
python3 .claude/skills/recette-moule/mold.py moule "6 lapins"
```

Il donne la contenance, le champ `mold` à recopier et les recettes existantes. Si plusieurs moules correspondent et que la demande ne permet pas de trancher, demander lequel.

**Moule inconnu** (absent du listing, autre marque, ou contenance « INCONNUE ») :
1. Demander la contenance, de préférence mesurée : remplir une empreinte d'eau posée sur une balance (1 g = 1 ml). Demander aussi le nombre d'empreintes.
2. À défaut, estimer depuis les dimensions : `mold.py estimer --diametre 22 --hauteur 5`.
3. Sans réponse possible, partir d'une estimation, l'annoncer clairement et le dire dans les étapes (« ne pas dépasser les trois quarts »).
4. Champ `mold` : nom donné par l'utilisateur ; `picture` et `url` seulement s'ils sont fournis, sinon `""`. Ne pas inventer de lien.

Moule non Guy Demarle en métal ou céramique : prévoir beurrage et farinage, ne pas parler de moule silicone.

### 2. Choisir la famille

| Famille | Pour | g/ml | Référence |
|---|---|---|---|
| `gateau`, `muffin` | pâtes à la levure chimique | 0,64 | recettes vérifiées |
| `sale` | cakes salés | 0,68 | recettes vérifiées |
| `fondant`, `financier` | brownies, pâtes aux amandes | 0,65 | recettes vérifiées |
| `pain` | pâtes à la levure boulangère | 0,55 | recettes vérifiées |
| `flan` | flans, quiches, cheesecakes | 0,80 | recettes vérifiées |
| `madeleine` | madeleines | 0,78 | peu de données |
| `cannele` | cannelés | 0,95 | règle générale, non vérifiée |
| `creme` | panna cotta, glaces sans chantilly | 1,00 | règle générale |
| `mousse` | mousses à la chantilly | 0,72 | règle générale |

```bash
python3 .claude/skills/recette-moule/mold.py cible gateau --cl 10 --nb 6
```

### 3. Composer

- Ouvrir 2 ou 3 recettes vérifiées du même moule, sinon d'un moule de taille proche ou de la même famille. Reprendre leurs proportions, leur ton et leurs temps.
- Partir des proportions éprouvées, puis les mettre à l'échelle du poids visé.
- Levure chimique : environ 4 % du poids de farine (1 sachet = 11 g pour 200 à 250 g). En grammes si ce n'est pas un compte rond de sachets.
- Ce qui est posé dans l'empreinte sans être mélangé (fruits d'une tatin, fond biscuité) prend de la place : réduire la pâte d'autant. Un glaçage ou un décor ne compte pas.
- Mousse ou préparation à démouler sans gélatine : congélateur, pas réfrigérateur.
- Formes pensées pour un décor (animaux, Noël) : en tenir compte dans l'idée.

### 4. Écrire le fichier

`slug` : titre en minuscules, sans accents, mots séparés par des tirets, identique au nom du fichier. Vérifier qu'il n'existe pas déjà.

```json
{
    "title": "…",
    "slug": "…",
    "private": false,
    "draft": true,
    "toppings": [
        { "quantity": "200", "unit": "g", "name": "Farine" },
        { "quantity": "3", "unit": "Oeufs", "name": "" },
        { "quantity": "1", "unit": "sachet", "name": "Levure chimique" },
        { "quantity": "1", "unit": "c-à-s", "name": "Extrait de vanille" }
    ],
    "accessories": [],
    "steps": "1. Préchauffer votre four à 180°C.\n2. Poser votre moule sur une plaque aluminium perforée.\n3. …",
    "for": "6",
    "preptime": "15",
    "resttime": "0",
    "cooktime": "20-25",
    "cover": "",
    "gallery": [],
    "mold": { "name": "…", "picture": "…", "url": "…" }
}
```

- `quantity`, `unit`, `name` sont des chaînes. `preptime` et `cooktime` en minutes ; `resttime` `"0"`, des minutes ou une durée comme `"6h"`.
- `accessories` : recopier les objets (nom, photo, lien) d'une recette vérifiée, en ne gardant que ceux utiles. La balance y est toujours.
- Étapes numérotées : préchauffage, plaque perforée, préparation, remplissage (grammes par empreinte), cuisson « (suivant votre four) », démoulage. Pour une pâte levée ou avec repos long, préchauffer après le repos. Airfryer : environ 10 °C de moins qu'au four.

### 5. Vérifier

```bash
python3 .claude/skills/recette-moule/mold.py verifier recettes/<slug>.json gateau
```

Ajouter `--cl` et `--nb` pour un moule inconnu. Corriger toutes les erreurs. Un écart de remplissage doit s'expliquer (garnitures) ou être corrigé.

### 6. Rendre compte

En quelques lignes : le fichier créé, la contenance retenue et sa source (fiche, mesurée, estimée), la recette vérifiée qui a servi de référence, et que la recette est un brouillon non testé.
