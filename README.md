# ascii-seasons

Three standalone character-cell animations — autumn leaves, sakura petals and
paper lanterns — plus a small demo page with a season dock, background swatches
and an ASCII clock. Vanilla JS, no build step, no dependencies, no network
requests.

## Files

| File | Purpose |
|---|---|
| `index.html` | Demo page with season dock, colour rail and ASCII clock |
| `autumn.js` | `createAutumnLeaves(target, options)` — leaves + gust on click |
| `spring.js` | `createSpring(target, options)` — smaller sakura petals, same gust |
| `summer.js` | `createSummer(target, options)` — lanterns; click ignites the nearest one |
| `themes.js` | `SEASON_THEMES` — five background swatches used by the page |

## Embed

```html
<div id="scene" style="position:fixed;inset:0"></div>
<script src="autumn.js"></script>
<script>
  const scene = createAutumnLeaves(document.getElementById('scene'), {
    density: 1,
    background: '#080706'
  });
  // scene.pause(); scene.resume(); scene.destroy();
</script>
```

Swap in `createSpring` or `createSummer` the same way. All three return
`{ pause(), resume(), destroy() }`.

### Options

- `density` — particle count multiplier (also `?density=0.8` in the URL).
- `background` — CSS colour for the canvas clear; pale backgrounds
  automatically switch the glyph ink to a dark variant.

### Background swatches

`SEASON_THEMES` in `themes.js`: **White**, **Black**, **Blush**, **Mint**,
**Lavender**. Black is the default on the demo page.

## Controls

- Bottom dock: Autumn / Spring / Summer.
- Left rail: five background swatches.
- Left click on the scene itself: gust (autumn/spring) or lantern ignition
  (summer). Right click and keyboard do nothing.

## License

MIT — see `LICENSE`.
