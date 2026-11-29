<div align="center">

# 🍂🌸🏮 ascii-seasons

**Three small seasons, drawn one character cell at a time.**

`javascript`  •  `canvas`  •  `ascii-art`  •  `animation`  •  `no-dependencies`

[![License: MIT](https://img.shields.io/badge/License-MIT-f7b731?style=for-the-badge)](LICENSE)
![Vanilla JS](https://img.shields.io/badge/vanilla-JS-f7df1e?style=for-the-badge&logo=javascript&logoColor=black)
![No build step](https://img.shields.io/badge/build-none-8b949e?style=for-the-badge)

### [▶ Live demo](https://masrigaa.github.io/ascii-seasons/)

---

</div>

<img src="media/autumn.png" alt="Autumn scene" width="100%">

<p align="center"><i>Autumn — leaves, gust, and a character-cell clock</i></p>

---

## 📸 Screenshots

<p align="center">
  <img src="media/autumn.png" alt="Autumn" width="49%">
  <img src="media/spring.png" alt="Spring" width="49%">
</p>

<p align="center"><i>Autumn leaves · Spring sakura petals</i></p>

<p align="center">
  <img src="media/summer.png" alt="Summer" width="49%">
  <img src="media/spring-white.png" alt="Spring on white" width="49%">
</p>

<p align="center"><i>Paper lanterns · Spring on a pastel-white background</i></p>

> 💡 **Try it live:** pick a season in the bottom dock, pick a background in the
> left rail, then click the scene itself. No install, no sign-in, no build.

---

## 🌟 Key features

* **🍂 Autumn — leaves + gust**  
  Leaves drift toward the viewer, grow as they approach, settle into litter and
  get swept off-screen by an expanding gust on click. An automatic gust clears
  the floor now and then so the loop keeps moving.
* **🌸 Spring — smaller, many more petals**  
  Same screen-as-floor POV and same gust, but the leaves are tiny pale sakura
  petals — two silhouettes (single petal and blossom), pink/white/lavender.
* **🏮 Summer — lanterns that catch fire**  
  Big paper lanterns rise in the dark. Click anywhere and the nearest one
  ignites, flares, tumbles down with sparks and smoke, then burns out.
* **🕰️ Character-cell clock**  
  Hours, minutes + smaller seconds, weekday and date — rasterised into tiles and
  density-ramp glyphs. The caption follows the active season accent.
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
├── media/              README screenshots
├── LICENSE
└── README.md
```

`index.html` stays at the root so GitHub Pages serves it directly.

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

<table align="center">
  <tr><th>Option</th><th>What it does</th></tr>
  <tr><td><code>density</code></td><td>Particle-count multiplier. Also accepts <code>?density=0.8</code>.</td></tr>
  <tr><td><code>background</code></td><td>Canvas clear colour; pale values switch to dark glyph ink.</td></tr>
  <tr><td><code>target</code></td><td>Element or selector. Defaults to <code>document.body</code>.</td></tr>
</table>

`SEASON_THEMES` in `js/themes.js` holds the five swatches:
**White**, **Black**, **Blush**, **Mint**, **Lavender**. Black is the default.

---

## 🎛 Controls

<table align="center">
  <tr><th>Control</th><th>Action</th></tr>
  <tr><td>Bottom dock</td><td>Autumn / Spring / Summer</td></tr>
  <tr><td>Left rail</td><td>Background colour</td></tr>
  <tr><td>Left click on the scene</td><td>Gust (autumn, spring) or lantern ignition (summer)</td></tr>
  <tr><td>Right click / keyboard</td><td>Nothing</td></tr>
</table>

---

## 📏 Conventions

* HTML classes / ids: `kebab-case`. JS variables: `camelCase`.
* CSS variables: `--kebab-case`, defined in `:root` or `body[data-season]`.
* One file = one scene. No framework, no package manager.

---

## ⚖️ License

MIT — see [LICENSE](LICENSE). Free to use, modify and embed.

---

<div align="center">

Crafted by **Asla** · *November 2026*

</div>
