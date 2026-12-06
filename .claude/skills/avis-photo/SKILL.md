---
name: avis-photo
description: Donner un avis précis sur une photo de recette d'Anne et ses Délices et dire exactement quoi améliorer (lumière, fond, cadrage, décor, signature, recadrages Facebook, première image de Reel, couverture du site). À utiliser dès qu'on demande un avis, une critique ou un choix sur une photo de gâteau ou de plat ("tu en penses quoi de cette photo ?", "elle est bien pour Facebook ?", "laquelle je publie ?"), même sans le mot "avis".
---

# Avis sur une photo de recette

But : que la personne sache quoi faire, tout de suite, avec un smartphone. « Améliorer la lumière » n'aide pas ; « mettre la fenêtre à gauche du plat et un carton blanc à droite » aide.

Répondre en français, en vouvoyant.

## 1. Voir la photo

Il faut l'image : jointe au message ou chemin de fichier. Sinon, la demander. Une vidéo ne se juge pas ici : demander une capture de la première image (et de la dernière).

Pour un fichier, produire les vues telles que le public les verra, puis les ouvrir toutes avec Read :

```bash
sh .claude/skills/avis-photo/vues.sh <photo> <dossier temporaire>
```

- `entiere.jpg` : la photo complète, à juger en premier.
- `carre.jpg` : recadrage carré central, comme la vignette de la grille Facebook.
- `portrait.jpg` : recadrage central 4:5, format conseillé pour une publication.

Le chemin du script part de la racine du dépôt. Ne rien écrire dans `assets/` et ne pas modifier l'original. Une image jointe sans fichier : estimer les recadrages à l'œil et le dire.

Usage visé : publication Facebook par défaut. Le demander seulement si l'avis en dépend vraiment.

## 2. Examiner

Dans cet ordre, qui est à peu près celui de l'importance :

| Point | Défaut fréquent chez Anne | Remède |
|---|---|---|
| Lumière | soleil direct : ombres dures, blancs brûlés | ombre claire ou voilage |
| | intérieur terne ou jaunâtre | de jour près d'une fenêtre, plafonnier éteint, sans flash |
| | relief et croûte plats | lumière de côté ou trois quarts arrière, carton blanc en face |
| Netteté | flou, mise au point sur le décor | essuyer l'objectif, toucher le gâteau à l'écran, téléphone posé |
| Fond | gâteau doré sur bois clair ou carton doré | ardoise, bois foncé, lin de couleur ; fond clair pour le chocolat |
| | herbe, trèfle, gravier, qui attirent l'œil | fond uni ou arrière-plan plus flou |
| Cadrage | gâteau rogné, ou petit au milieu du vide | marge autour du sujet, qui remplit l'image ; zoom 2x pour un détail |
| | objets coupés à moitié | entiers ou franchement hors champ |
| | angle peu flatteur | 45° gâteaux et moelleux ; dessus tartes, biscuits, couronnes ; face étages et coupes |
| | horizon de travers | grille activée |
| Décor | lapins en céramique, fleurs en sucre qui volent la vedette | deux accessoires au plus, liés au goût : fruits, amandes, zestes |
| | traces sur le plat, miettes non voulues | essuyer |
| Gourmandise | on ne voit pas l'intérieur | part coupée, gâteau ouvert, cuillère de crème (aussi en deuxième photo) |
| Signature | coupée dans la vignette carrée, trop grosse, collée au bord | dans le carré central, plus petite, toujours au même endroit |
| Retouche | filtre, HDR, netteté poussée | luminosité, blancs neutres, une pointe de chaleur |

Selon l'usage :

- **Première image de Reel** : gâteau fini en gros plan, vertical plein écran sans bandes noires, 1080 × 1920 ; titre et signature dans la zone centrale, car Facebook couvre le bas avec le nom et la légende.
- **Couverture du site** (`cover`) : réduite à 1200 px et affichée en fond de page, avec le bas qui s'estompe et le titre par-dessus en haut. Le gâteau doit être au centre et se lire sans la signature.

Ce qui fait déjà la force de ses photos, à ne pas perdre : le doré, les reliefs des moules, les gâteaux entamés, les couronnes de fruits vues de dessus.

## 3. Répondre

Court, et seulement sur ce qui se voit dans cette photo. Le tableau sert à chercher, pas à tout réciter.

```
**Verdict :** publiable telle quelle / à retoucher / à refaire — une phrase.

**Ce qui marche :** un ou deux points précis.

**À corriger, par ordre d'effet :**
1. **<défaut>** : ce qu'on voit et où. → le geste exact. (retouche | nouvelle photo)
2. …

**Si vous ne changez qu'une chose :** …
```

- Trois corrections au maximum ; moins si la photo est bonne. Ne pas inventer un défaut pour remplir le gabarit.
- Un geste concret se rapporte à l'image : direction (gauche, droite), distance ou proportion approximative (« reculer d'un tiers », « remonter la signature vers le centre »), objet à retirer.
- Distinguer ce qui se rattrape en retouche de ce qui demande de refaire la photo. Si le gâteau n'est plus là, proposer le meilleur recadrage de l'existant.
- La lumière et l'heure se déduisent des ombres : en cas de doute, le dire.
- Signaler un recadrage seulement s'il abîme réellement le carré ou le 4:5.
- Plusieurs photos : désigner la meilleure et pourquoi, puis les corrections de celle-là.
