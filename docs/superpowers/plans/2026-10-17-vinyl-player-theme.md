# Vinyl Player Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the approved black vinyl lyric theme with a background source control in the workbench and consistent PNG/MP4 output.

**Architecture:** Store a selected background mode, sampled video color palette and optional imported background image in the project JSON. Draw the vinyl layout in the browser canvas and Pillow renderer; overlay the original video through the circular record label for both server export paths. Background controls are HTML outside the canvas and therefore absent from every exported frame.

**Tech Stack:** Vanilla JavaScript/Canvas 2D, CSS, Python/Pillow, FFmpeg/libass, local JSON project storage.

---

### Task 1: Project state and workbench controls

**Files:** `index.html`, `app.js`, `styles.css`, `vinyl-theme.js`

- [ ] Add `theme-vinyl` to the theme selector and a workbench-only section with `vinyl-bg-video`, `vinyl-bg-image`, `vinyl-bg-input`, `vinyl-bg-remove`, and a status line.
- [ ] Add project fields `vinylBackgroundMode: 'video-color'`, `vinylBackgroundColors: ['#102553','#183d79','#5b71bd']`, and `vinylBackgroundData: ''` to `blankProject`; validate these when importing JSON or restoring local draft.
- [ ] Add background image loading using an offscreen 1920×1080 canvas to fit the upload and save it as a JPEG data URL; keep it independent of the existing cover upload.
- [ ] Add a color sampler that seeks a separate video element to the midpoint, downsamples to 32×18, samples usable pixels, derives three dark/mid/light gradient colors, and restores the existing playback position by never seeking the visible video element.
- [ ] Show background settings only while the vinyl theme is active; update `aria-pressed`, status and disabled states as data changes.
- [ ] Check JSON export/import and local draft refresh with both modes, including missing/old fields.
- [ ] Commit state, control and CSS changes after checking `git status`.

### Task 2: Browser canvas renderer

**Files:** `app.js`, `vinyl-theme.js`

- [ ] Add the approved 1920×1080 layout coordinates: record centered near `(560, 510)` with radius about `250`, circular center art near `(560, 510)` with radius about `145`, title and lyric column starting near `1110`, and progress/play controls along the bottom.
- [ ] Draw either a smooth three-stop color gradient or the uploaded background image before all foreground content. Do not draw any HTML settings controls on the canvas.
- [ ] Draw record grooves, tonearm and circular center art. Crop the selected video frame or existing custom cover into the center circle; use abstract art only when no visual source is available.
- [ ] Render title, artist, two existing lyric modes, progress and only previous/play-next controls. Keep current line bright, neighboring lines dimmed.
- [ ] Make existing drag/zoom hit testing use the center art circle for this theme; preserve the existing transform values.
- [ ] Inspect the canvas at start, line transition and end for video, cover and no-media cases.
- [ ] Commit canvas changes.

### Task 3: Pillow base and 30 fps export

**Files:** `renderer.py`, `server.py`

- [ ] Add `vinyl-player` palette and background image/gradient base construction to `FrameRenderer`.
- [ ] Draw record, tonearm, metadata and static player controls; leave the center art circle transparent when `use_video=True`, otherwise draw the selected cover or fallback art inside it.
- [ ] Draw timed lyrics, progress bar and clock in `render(seconds)` using the same positions and text sizes as the browser canvas.
- [ ] Add a `vinyl-player` branch to `compose_command` that crops the source video using existing placement, scales it to the center-label bounding square, places it under the transparent circular base, then overlays dynamic frames.
- [ ] Validate a short audio-only and video-based 30 fps export at 1920×1080.

### Task 4: 60 fps direct export

**Files:** `direct_video.py`, `renderer.py`

- [ ] Add vinyl-specific ASS events for right-column timed lyrics and bottom progress/time readout. Keep the current scroll transition timing.
- [ ] Add a `vinyl-player` FFmpeg graph branch: crop/scale the original video to the circular label's bounding square; place it below the one static transparent base and timed ASS overlay; output H.264 at 60 fps.
- [ ] Confirm the workbench background choice is embedded in `static.png`, with no UI controls in output.
- [ ] Export a short video and inspect start, transition and end frames plus video/audio stream metadata.
- [ ] Commit backend changes.

### Task 5: Documentation, package and final review

**Files:** `使用说明.md`, `产品介绍与使用说明.md`, `docs/superpowers/specs/2026-10-17-vinyl-player-theme-design.md`, package ZIP in the parent `outputs` directory.

- [ ] Document the fourth theme, video color sampling, custom background upload and the location of workbench-only settings.
- [ ] Inspect PNG, 30 fps, 60 fps and realtime recording outputs to confirm the background mode and absence of background controls; check that the original three themes still render.
- [ ] Rebuild the downloadable package with updated source and docs; verify it contains the new JavaScript module.
- [ ] Commit final docs/package metadata and inspect the final Git diff.
