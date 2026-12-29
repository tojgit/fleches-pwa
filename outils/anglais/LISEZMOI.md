# La version anglaise (Darts Scorer)

Il n'y a qu'un seul code : `index.html`, en français. La version anglaise est fabriquée à partir de lui.

    node outils/anglais/construire.js     # écrit la version anglaise dans dist-en/ (non enregistré dans le dépôt)

## Quand un texte change en français

Le test « chaque texte a sa traduction » échoue et donne le texte concerné. L'ajouter dans `textes.json` :

- `textes` : le français, puis l'anglais. `{0}`, `{1}` sont les morceaux que l'appli insère. L'anglais peut changer leur ordre ou les laisser de côté.
  `{0|dart|darts}` choisit le singulier ou le pluriel d'après `{0}`. `"match|matches"` donne un pluriel irrégulier à `plural()`.
  Une traduction peut dépendre de la fonction : `{ "*": "Dartboard", "settingsView": "Board" }`.
- `mots` : les mots seuls en minuscules, rangés par fonction. Le traducteur ne les voit pas tout seul, car `'partie'` peut aussi être un identifiant. Un mot collé à une espace ou à une valeur (`'contre '+nom`) est signalé : le traduire, ou l’ajouter à `ignores` si c’est du code.
- `ignores` : ce qui ressemble à un texte sans en être un.

`page.json` contient l'en-tête, la présentation pour les moteurs de recherche et le manifeste.
`confidentialite.html` est écrite à la main : quand la page française change, reporter le changement et la date du commentaire en haut.

## Ce qui dépend de la langue dans le code

La constante `EN` : dates et nombres (`LOCALE`), pluriels, voix des annonces, compréhension du score à la voix (`nombresEn`, `VOIX`), liens vers le site français.
Les identifiants, les données enregistrées et les parties à distance sont communs aux deux langues.
