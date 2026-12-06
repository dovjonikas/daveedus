# Share codes

A program or a single workout travels as one line of text: `DVD1.` followed by
base64url-encoded JSON (no padding). The **Enter code** button on the Programs tab takes it. Every
field is checked on import; anything the app does not understand is dropped, never
trusted. Weights are always in kilograms, whatever unit the person uses.

## A program

```json
{ "t": "folder", "name": "Prime v8", "tpls": [ <workout>, ... ] }
```

`"free": 1` marks a free-pick program (no rotation, no deloads).

## A workout

```json
{ "t": "tpl", "name": "Upper A", "ex": [ <slot>, ... ] }
```

Inside a program the workouts drop `t`: `{ "name": "Upper A", "ex": [ ... ] }`.

## A slot (one exercise in a workout)

| Field | Meaning |
|---|---|
| `k` | Exercise id from `js/exercises.js`, e.g. `bench-press`, `deadlift` |
| `n` | Exercise name; used when the id is unknown (it then becomes a custom exercise) |
| `s` | Sets, 1 to 12. With back-offs this counts the top set too: `4` = 1 top + 3 back-offs |
| `r` | Reps (or seconds for timed holds): `"5"` or a range `"6-8"` |
| `ss` | `1` = superset with the next slot |
| `alts` | Alternative exercise ids, e.g. `["smith-bench-press"]` |
| `pnote` | Coaching note shown on the card |
| `rt` | Rest target in seconds (15 to 1800) |
| `dp` | Double-progression step in kg (offers + step once every set hits the top of the range) |
| `x2` | `1` = dumbbell pair, weights typed per hand |
| `base` | Machine starting weight in kg (machines only) |
| `bo` | Top set + back-off sets: the back-off share, 0.5 to 0.99. `0.9` = set 1 is the top set, the other sets follow it at 90 % with the same reps |
| `wave` | A wave on this slot, see below. It always starts at week 1 |
| `lvls`, `lvl` | A level ladder for bodyweight work: `[{ "k", "s", "r", "n" }, ...]` and the current rung |

### `wave`

```json
{ "form": "5431", "base": 100, "step": 2.5, "inc": 2.5 }
```

| Field | Meaning |
|---|---|
| `form` | `"5431"`: top set ×5, ×4, ×3, then a single, one `step` heavier each week. After the single the app asks whether it was RPE 9 or easier: yes and the next round starts `inc` heavier, no and the round repeats. `"5436"`: the classic wave, ×5, ×4, ×3, then base ×6, ending itself on a new best or after 3 flat rounds |
| `base` | Week-1 weight in kg (the top set ×5) |
| `step` | kg added each week, up to 10. Kept exactly as written: `7.5` stays 7.5 |
| `inc` | kg the next round starts heavier after an RPE 9 or easier single, up to 10 (`5431` only; defaults to `step`) |

## Example

Bench in Upper A as a top set with three back-offs at 90 % on a 5-4-3-1 wave,
deadlift in Lower A the same way:

```json
{ "t": "folder", "name": "Prime v8", "tpls": [
  { "name": "Upper A", "ex": [
    { "k": "bench-press", "s": 4, "r": "5", "rt": 240, "bo": 0.9,
      "wave": { "form": "5431", "base": 100, "step": 2.5, "inc": 2.5 } } ] },
  { "name": "Lower A", "ex": [
    { "k": "deadlift", "s": 4, "r": "5", "rt": 240, "bo": 0.9,
      "wave": { "form": "5431", "base": 140, "step": 5, "inc": 2.5 } } ] }
] }
```
