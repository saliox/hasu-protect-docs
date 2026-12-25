# RER A vérifié

Affiche les prochains passages du RER A et signale les annonces qui ne tiennent pas debout.
Projet indépendant de Hasu Protect, simplement rangé dans ce dépôt pour l'instant.

## Pourquoi

« 0 min, à quai », et personne. Les données ouvertes viennent des exploitants eux-mêmes : le site ne peut pas
être plus juste qu'elles, mais il compare les relevés successifs et repère les contradictions.

| Avis | Ce qui le déclenche |
|---|---|
| Douteux | bloqué à 0 min depuis 2 min, encore attendu à la gare d'avant, attente qui ne baisse plus depuis 3 min, heure qui saute de 2 min 30, relevé vieux de plus de 3 min |
| Fantôme | effacé des annonces alors qu'il devait encore rouler |
| Théorique | aucune heure en direct |
| À vérifier | suivi depuis moins de 2 min |
| Fiable | rien de tout cela. **Cohérent, pas garanti.** |

Un trou est signalé à partir de 10 min et de 2,5 fois le rythme habituel de la gare.
Les seuils sont regroupés dans `public/coeur/suivi.js` (`SEUILS`) et restent à régler sur le terrain.

## Lancer

Node 20 ou plus, aucune dépendance.

    npm run arrets                      # une fois : liste des arrêts IDFM -> data/arrets.json
    PRIM_API_KEY=ta_cle npm start       # http://localhost:3000
    npm test

Démo sans clé : `http://localhost:3000/?demo` (trains inventés, pannes volontaires).

- `PRIM_API_KEY` : clé gratuite créée sur prim.iledefrance-mobilites.fr. Jamais dans le code.
- `PRIM_QUOTA` : appels par jour autorisés par ta clé (1000 par défaut, à vérifier sur ton compte).
- `PORT` : 3000 par défaut.

PRIM est interrogé toutes les 30 s au mieux, tous visiteurs confondus, et seulement si quelqu'un regarde.
Le rythme ralentit tout seul quand le quota du jour s'épuise.
Le mode direct a besoin de ce serveur : GitHub Pages ne suffit pas, il exposerait la clé.

## Choix et suite

Écarté : tout calculer dans le navigateur (clé publique, quota mangé par chaque visiteur) et la 3D d'abord
(jolie, mais elle n'aide pas à savoir si le train existe).

Ensuite : signalements des voyageurs, historique de fiabilité, bus, autres lignes, vue 3D.
