# ADR-0003: Canonical 5-Muscle Spectrum Order and CIEDE2000 + Customizable Color System

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Trycycle models cognitive and physical energy across five fixed Muscle Groups displayed continuously across the Energy Ribbon, Block Inspector, Task/Slot Preset Cards, and 24-hour donut clock. Initially, `MUSCLE_GROUPS` was ordered alphabetically (`analytical, creative, executive, physical, social`) and CVD-accessible palettes were verified using Euclidean CIE76 Delta-E. In practice, alphabetical ordering scattered day-job fatigue clusters across unrelated positions, while CIE76 passed palettes whose perceptual **CIEDE2000** (`ΔE00`) separation collapsed under red-weak (protanopia/deuteranopia) simulation on Light surfaces.

## Decision

1. **Canonical Spectrum Order (`MUSCLE_GROUPS`):** Lock the canonical array order to `['analytical', 'executive', 'social', 'creative', 'physical']` (`packages/shared/src/models/types.ts`). Structured day-job drain (`Analytical`, `Executive`, `Social`) clusters contiguously on the left three slots, with `Social` bridging execution and `Creative` collaboration, and `Physical` anchoring the embodied right edge.
2. **Palette A Standard Assignments & Clock Neutrals:** Assign Standard hues to progress intuitively along that spectrum (`Sky Blue → Royal Violet → Warm Rose → Spark Gold → Emerald Green`), paired with non-competing **Deep Twilight Indigo** for Rest/Sleep and **Architectural Slate Hatched** for Blocked commitments.
3. **CIEDE2000 CVD Presets + User-Customizable Saved Presets:** Enforce **CIEDE2000 (`ΔE00`)** under Machado (2009) simulation (`>= 20` Dark, `>= 15` Light) and WCAG contrast (`>= 4.5:1` fill, `>= 6.5:1` stroke, `>= 10:1` text) across `#14171D`, `#FAF8F5`, and `#FFFFFF` in `packages/shared/test/palettes.test.ts`. Pair the built-in presets with per-muscle custom hex overrides (`buildCustomSwatch`) and named `SavedCustomPalette` presets persisted in Dexie and optional `BackupPreferences` v1 fields.

## Alternatives Considered

- **Alphabetical or Color-Wheel Ordering:** Easier to guess superficially, but visually separates correlated workday drain (`Analytical` + `Executive` + `Social`) and weakens at-a-glance ribbon scanning.
- **CIE76-Only CVD Verification Without Custom Presets:** Produced false-positive passes on blue/violet pairs under protanopia and forced repeated manual hex tweaks for subjective preferences.

## Consequences

- `MUSCLE_GROUPS` is intentionally non-alphabetical; contributors and agents must not re-alphabetize it, as it governs UI ordering and `getPrimaryMuscle()` tie-breaking.
- Portable JSON backup v1 (`docs/schemas/trycycle-backup-v1.schema.json`) carries optional `customPaletteColors`, `savedCustomPalettes`, and `activeCustomPaletteId` fields while remaining 100% backwards-compatible with older v1 exports.
