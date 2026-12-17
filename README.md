# Cyber Pulse

A fast-paced, responsive 2D HTML5 Canvas arcade game built with pure HTML5, CSS3, and Vanilla JavaScript—zero build steps or external dependencies.

Control a glowing cyber core orbiting a circular track, reverse direction with a single click, tap, or `Space`, collect golden orbs to build combo multipliers, and dodge incoming red hazards as the speed escalates every 100 points.

---

## Features

- **One-Button Orbital Gameplay** — Tap anywhere, click, or press `Space` to reverse direction instantly.
- **Combo & Progression System** — Collect golden orbs (`+10` base) to build combo multipliers up to `×5`. Hazard and orbit speeds escalate every 100 points.
- **Arcade Game Juice** — Screen shake, additive particle bursts, smooth motion trails, expanding shockwave rings, hitstop impact frames, and floating score popups.
- **Procedural Web Audio SFX** — Built-in Web Audio API synth effects for direction switches, orb pickups, speed-ups, and game over, paired with optional looping background music (`./assets/bgm.mp3`) and a mute toggle (`M`).
- **Smart Asset Fallback** — Automatically loads custom sprites and background art from `./assets/` (`player.png`, `enemy.png`, `bg.png`), falling back to layered procedural neon canvas graphics if any file is missing.
- **Mobile-Ready & Persistent** — Full touch support, safe-area inset handling, DPR canvas scaling, auto-pause on tab switch (`P` / `Esc`), and `localStorage` best score tracking.

---

## Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| **Reverse Direction** | `Space` or Left Click | Tap anywhere |
| **Pause / Resume** | `P` or `Esc` | Pause button (top-right) |
| **Mute / Unmute** | `M` | Audio button (top-right) |

---

## Project Structure

```text
cyber-pulse/
├── index.html          # Game shell, live HUD, and Start/Pause/Game Over overlays
├── style.css           # Neon arcade styling, viewport lock, and responsive layout
├── game.js             # Canvas 2D engine, physics, audio synth, and rendering
├── .nojekyll           # Bypasses Jekyll processing on GitHub Pages
└── assets/
    ├── bg.png          # Arena background image (optional)
    ├── player.png      # Player sprite (optional)
    ├── enemy.png       # Hazard sprite (optional)
    └── bgm.mp3         # Looping background music (optional)
```

---

## Local Development

If you are using `type="module"` in `index.html`, run the game over a local HTTP server (browsers block ES modules on `file://` due to CORS):

```bash
# Python 3
python3 -m http.server 8080

# or Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.

> **Tip:** If you want to open `index.html` directly by double-clicking it without a server, change `<script type="module" src="./game.js"></script>` to `<script defer src="./game.js"></script>`.

---

## Deployment

### GitHub Pages
1. Push all files (including `.nojekyll`) to your repository root or `docs/` folder.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch** and choose your branch/folder.

### cPanel / Static Hosting
1. Upload the contents of `cyber-pulse/` into `public_html/` (or a subfolder).
2. All asset and script paths are relative (`./`), so it works out of the box from any domain or subpath.

---

## Customizing Assets

Drop your own files into `./assets/` using the exact names below:
- `player.png` — Player cyber core sprite
- `enemy.png` — Incoming hazard sprite (recommended nose facing **right**)
- `bg.png` — Arena background (cover-fit automatically)
- `bgm.mp3` — Looping background audio track

---

## License

MIT License — feel free to use, modify, and share.