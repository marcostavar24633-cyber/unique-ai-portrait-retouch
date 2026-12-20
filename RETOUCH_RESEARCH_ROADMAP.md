# Research-driven retouch roadmap
Sources (ideas only, no copied implementation):
- https://github.com/crispin81/RapidRetouch/blob/master/RETOUCH_APP_BRIEF.md
- https://github.com/crispin81/RapidRetouch
- https://github.com/aayodejii/elsa
- https://github.com/vbraye-pop/ai-prepress
- https://jetthuangai.github.io/ComfyUI-JH-PixelPro/
- https://github.com/qzfcoder/photo-retouch-pro
- https://www.on1.com/products/portrait-ai/features/
- https://github.com/manger-creator/photoshop-mcp-local

## Developer instruction
Diagnose first, propose a bounded local edit plan, show the mask, process original pixels, audit and export. Never regenerate, reshape, crop or resize the source. Never upload photos. Reject ambiguous instructions. Preserve protected details and alpha. Keep preview separate from full-resolution export. Do not copy third-party code without license review.

## Packages
1. Exposure/clipping and sharpness diagnostics (initial exposure diagnostics in 0.1.71).
2. Landmark polygons and skin segmentation; fail closed for automatic edits.
3. RGB frequency separation with exact reconstruction at zero strength.
4. Edge-aware tone smoothing and local chroma correction.
5. Clean-patch healing with texture matching and user review.
6. Independent face selection and per-face masks.
7. Worker-based preview with cancellation and full-resolution export.
8. Masked luminance/chroma metrics and exact RGBA outside-mask tests.
9. Batch presets with per-image analysis and no uploads.
10. Browser/device regression tests, offline cold-start, memory benchmarks.
Acceptance: zero RGBA differences outside allowed mask and protected regions; unchanged dimensions; deterministic output; no personal images in repository; verify on Android before claiming readiness.
