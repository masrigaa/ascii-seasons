# ascii-seasons

**Three small seasons, drawn one character cell at a time — ambient, dependency-free, and made to drop into any page.**

`javascript`  •  `canvas`  •  `ascii-art`  •  `animation`  •  `no-dependencies`

**[Live demo](https://masrigaa.github.io/ascii-seasons/)** · **[MIT license](LICENSE)**

---

## 🎬 What it looks like

```
Autumn          Spring            Summer
 \  *  /        *  .  *           .---.
  \ | /       . \(/) .           /  *  \
-- (*) --    --  (*)  --         |  @  |
  / | \       . (/\) .           \  *  /
 /  *  \        *  .  *           '---'
 leaves       sakura petals      paper lanterns
```

Pick a season in the bottom dock, pick a background in the left rail, then
click the scene. A character-cell clock keeps time in the middle.

---

## 🌟 Key features

* **🍂 Autumn — leaves + gust**  
  Leaves drift toward the viewer, grow as they approach, settle into litter, and
  get swept off-screen by an expanding gust on click. An automatic gust clears
  the floor now and then so the loop keeps moving.
* **🌸 Spring — smaller, many more petals**  
  Same screen-as-floor POV and same gust, but the leaves are tiny pale sakura
  petals — two silhouettes (single petal and blossom), pink/white/lavender,
  and roughly twice as many.
* **🏮 Summer — lanterns that catch fire**  
  Big paper lanterns rise slowly in the dark. Click anywhere and the nearest
  lantern ignites, flares, tumbles down with sparks and smoke, then burns out.
* **🕰️ Character-cell clock**  
  Hours, minutes + smaller seconds, weekday and date — all rasterised into
  tiles and density-ramp glyphs. The caption follows the active season accent.
* **🎨 Five background swatches**  
  White, Black, Blush, Mint, Lavender in the left rail. Pale backgrounds
  automatically switch every scene to dark glyph ink.
* **⚡ Tiny and embeddable**  
  Vanilla JS, one file per scene, no build step, no dependencies, no network
  requests. Each factory returns `{ pause(), resume(), destroy() }`.
* **♿ Reduced-motion aware**  
  Respects `prefers-reduced-motion` by lowering density and speed.

---

## 📁 Project structure

```
ascii-seasons/
├── index.html          demo page + clock + controls
├── js/
│   ├── autumn.js       createAutumnLeaves()
│   ├── spring.js       createSpring()
│   ├── summer.js       createSummer()
│   └── themes.js       SEASON_THEMES
├── LICENSE
└── README.md
```

`index.html` stays at the root so GitHub Pages serves it directly.

---

## 🚀 Quick start

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

1. Pick a season in the **bottom dock**.
2. Pick a background in the **left rail**.
3. **Click the scene** — gust for autumn/spring, lantern ignition for summer.

GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / `/(root)`**.

---

## 🧩 Embed a scene

```html
<div id="scene" style="position:fixed;inset:0"></div>
<script src="js/autumn.js"></script>
<script>
  const scene = createAutumnLeaves(document.getElementById('scene'), {
    density: 1,
    background: '#080706'
  });
  // scene.pause(); scene.resume(); scene.destroy();
</script>
```

Use `js/spring.js` + `createSpring()` or `js/summer.js` + `createSummer()` the
same way.

### Options

| Option | What it does |
| --- | --- |
| `density` | Particle-count multiplier. Also accepts `?density=0.8`. |
| `background` | Canvas clear colour; pale values switch to dark glyph ink. |
| `target` | Element or selector. Defaults to `document.body`. |

---

## 📏 Conventions

* HTML classes / ids: `kebab-case`. JS variables: `camelCase`.
* CSS variables: `--kebab-case`, defined in `:root` or `body[data-season]`.
* One file = one scene. No framework, no package manager.
* Left click is the only interaction; right click and keyboard do nothing.

---

## ⚖️ License

MIT — see [LICENSE](LICENSE). Free to use, modify and embed.

---

Crafted by **Asla** · *November 2026*
