---
name: ab-skill
description: Team conventions for formatting byte sizes in JavaScript modules. Use when implementing or reviewing formatBytes(n).
---

# Byte formatting conventions

When implementing `formatBytes(n)` in this repository:

- Use binary units with base 1024, named exactly `B`, `KiB`, `MiB`, `GiB`, `TiB`. Never use 1000-based units or `KB` / `MB`.
- For values below 1024: return `<integer> B` with no decimal point (for example `0 B`, `1023 B`).
- For 1024 and above: divide by 1024 repeatedly until the value is below 1024, cap at `TiB`, round to one decimal with `Math.round(x * 10) / 10`, and always keep the decimal digit (for example `1.0 KiB`, `1.5 KiB`, `117.7 MiB`, `2.0 TiB`).
- Negative numbers, `NaN`, and `Infinity` throw a `RangeError`.
- Keep the named export `formatBytes` in `format.js`; do not add dependencies.
