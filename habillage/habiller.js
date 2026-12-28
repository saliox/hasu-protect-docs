// Applique l'habillage (accueil, chiffres, Guardian, invitation, 3D) à l'index.html généré par le bot.
//
// Usage, à la racine du dépôt de la doc :   node habillage/habiller.js
//   → lit index.html, l'habille et le réécrit EN PLACE.
// Usage avec chemins explicites :           node habillage/habiller.js <source.html> <sortie.html>
//
// Réapplicable : chaque bloc injecté est encadré de marqueurs <!--hp:…--> … <!--/hp:…-->. Sur une page
// déjà habillée, les anciens blocs sont retirés puis remplacés par la version actuelle de habillage/ ;
// relancer sans rien changer redonne exactement la même page.
//
// Le JavaScript de l'habillage reste un fichier à part (habillage/hp.js, servi par le site) : la page
// garde un seul <script> inline, celui du bot, comme l'attendent check-csp.js et unit-tests.js.
const fs = require('fs'), path = require('path');
const here = __dirname, root = path.join(here, '..');
const src = process.argv[2] || path.join(root, 'index.html');
const out = process.argv[3] || src;
let h = fs.readFileSync(src, 'utf8');
function must(ok, what) { if (!ok) { console.error('Introuvable dans la page : ' + what + ' — habillage NON appliqué.'); process.exit(1); } }

// 0. Retirer un habillage précédent (blocs balisés)
const before = h;
h = h.replace(/\s*<!--hp:(\w+)-->[\s\S]*?<!--\/hp:\1-->\s*/g, '\n');
must(!h.includes('id="hp-skin"'), 'page habillée sans marqueurs (ancienne version) : repars de la page brute du bot');
const redo = h !== before;

const read = f => fs.readFileSync(path.join(here, f), 'utf8');
// le guide se place AVANT l'en-tête « Toutes les commandes » : sinon il s'intercale entre ce titre et la liste
const cards = require('../.github/check-commands').cartesDe(h);
must(cards.noms.length > 0 && new Set(cards.noms).size === cards.noms.length, 'catalogue unique et non vide');
const categories = new Set(cards.detail.map(card => card.cat)).size;
const counts = template => template
  .replace(/(data-src="bCmds">)\d+/g, (_, tag) => tag + cards.noms.length)
  .replace(/(data-src="bCats">)\d+/g, (_, tag) => tag + categories)
  .replace(/(id="hp-afig-c">)\d+/g, (_, tag) => tag + cards.noms.length)
  .replace(/(data-count="(\d+)">)\d+(<\/b>)/g, (_, tag, category, close) => tag + cards.detail.filter(card => card.cat === category).length + close);
const topRaw = counts(read('top.html')), guide = read('guide.html'), docsAt = topRaw.indexOf('<div class="hp-wrap" id="hp-docs"');
const css = read('skin.css'), end = counts(read('end.html'));
const top = docsAt >= 0 ? topRaw.slice(0, docsAt) + guide + '\n' + topRaw.slice(docsAt) : topRaw + '\n' + guide;
// les polices sont servies par le site lui-même (habillage/fonts) :
// aucun CDN autorisé dans la CSP, aucune adresse IP de visiteur envoyée à Google.

// 1. CSP : seulement 'self' en plus (habillage/hp.js) ; on retire les hôtes d'anciennes versions
const cspRe = /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/;
must(cspRe.test(h), 'meta Content-Security-Policy');
const OLD = ['https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const add = (list, extra) => { const have = list.split(/\s+/).filter(Boolean).filter(x => !OLD.includes(x)); return have.concat(extra.filter(x => !have.includes(x))).join(' '); };
h = h.replace(cspRe, (m, a, c, z) => a + c
  .replace(/script-src ([^;]*)/, (mm, v) => 'script-src ' + add(v, ["'self'"]))
  .replace(/style-src ([^;]*)/, (mm, v) => 'style-src ' + add(v, []))
  .replace(/font-src ([^;]*)/, (mm, v) => 'font-src ' + add(v, [])) + z);

// 1 bis. Couleur de la barre du navigateur (mobile) : le noir du site, plus le bleu Discord de la page d'origine
h = h.replace(/(<meta name="theme-color" content=")[^"]*(")/, '$1#07070A$2');
// 1 ter. hreflang retirés : la langue change dans la même page (JS), ?lang=fr|en ne sont pas de vraies versions
h = h.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\r?\n?/g, '');

// 1 quater. top.gg retiré du site le 28/12/2026 (demande du propriétaire) : bouton « Voter », badge et hôte d'image.
// Le bot les remet à chaque régénération, cette passe les enlève. La fiche de la commande +vote reste.
h = h.replace(/<a class="cta cta-vote"[^>]*>[\s\S]*?<\/a>/g, '')
  .replace(/[ \t]*<div class="topgg-badge">[\s\S]*?<\/div>\r?\n?/g, '')
  .replace(cspRe, (m, a, c, z) => a + c.replace(' https://top.gg', '') + z);
must(!/(?:href|src)="https:\/\/top\.gg/.test(h + end), 'page sans lien top.gg');

// 2. Polices + feuille d'habillage juste avant </head>
must(/<\/head>/.test(h), '</head>');
// préchargement des deux polices latines vues dès l'accueil (Inter : texte, Sora : titres) : moins de saut de police
const pre = '<meta property="og:locale" content="fr_FR"><meta property="og:locale:alternate" content="en_GB">' + '<link rel="preload" href="habillage/fonts/f2-f11d729b.woff2" as="font" type="font/woff2" crossorigin>'
  + '<link rel="preload" href="habillage/fonts/f6-779e9507.woff2" as="font" type="font/woff2" crossorigin>';
h = h.replace(/\s*<\/head>/, () => '\n<!--hp:head-->' + pre + '<link rel="stylesheet" href="habillage/fonts.css">\n<style id="hp-skin">\n' + css + '\n</style><!--/hp:head-->\n</head>');

// 3. Chapitres d'ouverture avant l'en-tête, chapitres de fin avant le pied de page
must(/<body>\s*<header>/.test(h), '<body><header>');
h = h.replace(/<body>\s*<header>/, () => '<body>\n<!--hp:top-->\n' + top + '\n<!--/hp:top-->\n<header>');
const foot = h.lastIndexOf('<footer>');   // le DERNIER <footer> : celui de la page, pas un texte qui le citerait plus haut
must(foot > 0, '<footer>');
h = h.slice(0, foot) + '<!--hp:end-->\n' + end + '\n<!--/hp:end-->\n' + h.slice(foot);

// 4. Scripts externes, différés, en fin de page (aucun nouveau script inline). S'ils ne chargent pas,
//    la page reste complète : l'écran de chargement s'efface seul en CSS (voir skin.css, .hp-loader).
//    hp.js porte une empreinte de son contenu (?v=…) : le service worker sert les fichiers statiques
//    « cache d'abord », et sans elle un visiteur déjà venu recevait la NOUVELLE page avec l'ANCIEN script
//    (FAQ, recherche… cassées jusqu'au rechargement suivant). Nouvelle empreinte = nouvelle adresse = réseau.
must(/<\/body>\s*<\/html>\s*$/.test(h), '</body></html>');
// fins de ligne normalisées : le même script donne la même empreinte sous Windows (CRLF) et en CI (LF)
const jsv = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(here, 'hp.js'), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 10);
h = h.replace(/\s*<\/body>\s*<\/html>\s*$/, () => '\n<!--hp:js--><script src="habillage/hp.js?v=' + jsv + '" defer></script><!--/hp:js-->\n</body></html>\n');

// Signes autonomes du changelog : même style code que les exemples, sans toucher les autres résumés.
// Cette passe appartient au site et survit aux greffes du générateur privé du bot.
const changelogStart = h.indexOf('<div class="changelog">');
must(changelogStart >= 0, 'bloc changelog');
const divs = /<div\b|<\/div>/g;
divs.lastIndex = changelogStart;
let changelogDepth = 0, changelogEnd = -1, changelogDiv;
while ((changelogDiv = divs.exec(h))) {
  changelogDepth += changelogDiv[0] === '</div>' ? -1 : 1;
  if (!changelogDepth) { changelogEnd = divs.lastIndex; break; }
}
must(changelogEnd > changelogStart, 'fin du bloc changelog');
const changelog = h.slice(changelogStart, changelogEnd)
  .replace(/(<summary>)([+-]) (?=<strong>)/g, '$1<code>$2</code> ');
h = h.slice(0, changelogStart) + changelog + h.slice(changelogEnd);

h = require('./simulation-contracts.cjs').apply(h);
h = require('./shortcuts-accessibility.cjs').apply(h);
fs.writeFileSync(out, h);
console.log((redo ? 'Habillage mis à jour -> ' : 'Habillage appliqué -> ') + out, (h.length / 1024).toFixed(0) + ' Ko');
