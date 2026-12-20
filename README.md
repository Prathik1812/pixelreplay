# PixelReplay

16×16 DOM-grid pixel studio (pure HTML/CSS/JS). Open `index.html`.

Optional features: Fill (flood fill) tool and Export PNG are included.

## Screenshots

**Drawing with palette and tools**

![Drawing with palette and tools](screenshots/1-drawing.png)

**Time-lapse replay in progress (REC)**

![Time-lapse replay in progress (REC)](screenshots/2-replay-in-progress.png)

**After undo**

![After undo](screenshots/3-after-undo.png)

**Fill tool and PNG export**

![Fill tool and PNG export](screenshots/4-fill-and-export.png)

Live site: https://pixelreplay-one.vercel.app/

## Data structures
- `grid`: 256 entries, a hex color or `null`.
- `undoStack` / `redoStack`: arrays of strokes. A stroke is `[{ i, from, to }, ...]`, one entry per changed cell.
- Replay flattens a snapshot of `undoStack` into steps and replays them in order.
- A new commit (`commit()`) empties `redoStack`. Everything is saved to localStorage after each change.

## Q1: dragging across 5 cells
`pointerdown` creates `stroke = []` and `visited = new Set()`. Each cell entered pushes `{ i, from: grid[i], to }` via `apply()`. On release, `endStroke()` pushes the whole stroke as ONE entry: `undoStack.push([{i,from,to} × 5])`. If the pointer re-enters a cell, `visited.has(i)` returns early, so the first-recorded `from` is never overwritten. Release outside the grid is handled by `setPointerCapture` plus `pointerup`/`pointercancel`/`lostpointercapture`.

## Q2: replay
Replay reads a snapshot of `undoStack`, not a separate log. Undone strokes are not replayed, so it always rebuilds exactly what is on screen. `startReplay()` blanks the board and runs a `setTimeout` chain guarded by a `token`.
- Changing speed: `speed` is re-read on every `tick()`, so it applies from the next step.
- Clear Board mid-replay: `token++` and `clearTimeout(timer)` cancel the chain (`my !== token` returns at once), the board and stacks are emptied, and `replaying` is set to false.
- Stop (the Replay button while running): `stopReplay(true)` cancels the chain and restores `finalGrid`.
- Edits, undo and redo are blocked while `replaying` is true.
