---
name: College Chances Interactive Dashboard
description: Calm, high-density undergraduate field chances and backup verification workbench
colors:
  canvas-alabaster: "#f6f5f0"
  surface-pure: "#ffffff"
  rail-mineral: "#efede6"
  border-hairline: "#dedad0"
  border-strong: "#c6c0b3"
  ink-primary: "#141c24"
  ink-secondary: "#4b5563"
  ink-tertiary: "#616b78"
  verdigris-primary: "#0f4c5c"
  verdigris-deep: "#0a3642"
  verdigris-tint: "#e7f1f4"
  backup-emerald: "#157347"
  backup-surface: "#e8f6ee"
  target-cobalt: "#1d4ed8"
  target-surface: "#ebf1ff"
  caution-ochre: "#a15c07"
  caution-surface: "#fef5e7"
  reach-crimson: "#b42318"
  reach-surface: "#fdecec"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  compact:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
  metric:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
    fontFeature: "'tnum' 1"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.verdigris-primary}"
    textColor: "{colors.surface-pure}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.verdigris-deep}"
  chip-neutral:
    backgroundColor: "{colors.rail-mineral}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.pill}"
    padding: "3px 10px"
  panel-surface:
    backgroundColor: "{colors.surface-pure}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "16px 20px"
---

# Design System: College Chances Interactive Dashboard

## Overview
**Creative North Star: "The Counselor's Quantitative Workbench"**

This Operate-mode dashboard replaces stacked walls of form boxes and verbose cards with a calm, high-precision analytical workbench built for sustained daylight comparison. A mineral-tinted profile control rail sits beside a clean data canvas where a live 80%-interval field landscape plot and single-view segmented table respond immediately to every profile edit.

Deep factor math, Common Data Set citations, and nearest peer outcomes stay one click away inside a hardware-accelerated slide-over inspection drawer rather than repeating across 50 stacked cards.

**Key Characteristics:**
- Guided 7-step intake wizard (`Residency, Round, Aid & Hooks`, `Undergraduate Field / Undecided / From N Fields`, `Academics & Testing`, `Subject Prerequisites`, `Standout Distinctions (Up to 3)`, unseeded `Holistic Portfolio` with paragraph auto-sensor or checkbox-dropdown units, `Define Top 20`) with inline wizard sample profiles, collapsing into a calm 7-row read-only summary rail once results appear.
- Signature interactive SVG Field Chance vs. Composite Score scatter-whisker plot with zero-delay subsequent hover tooltips and live synced 4-pillar Top-20 weight sliders.
- Segmented view switching (`Top 20`, `Qualified Backups`, `Targets & Traps`, `Similar Peers` with heuristic match percentage pills, forensic credibility breakdowns, and pre-deletion Arctic Shift archive snapshots) plus a per-row `What It Takes` counterfactual simulator.
- Single-elevation discipline: hairline structural borders on flat surfaces, offset ambient shadows reserved strictly for floating popovers and the inspection drawer.

## Colors
Warm mineral neutrals reduce glare during long school-list sessions while deep verdigris and four semantic outcome tints carry state meaning paired with explicit text labels.

### Primary
- **Verdigris Slate** (`#0f4c5c`): Active controls, primary buttons, selected tabs, and focal data markers.
- **Deep Verdigris** (`#0a3642`): Hover and active emphasis for primary interactive triggers.
- **Verdigris Wash** (`#e7f1f4`): Subtle selection highlight on active table rows and focused chips.

### Semantic State Roles
- **Backup Emerald** (`#157347` on `#e8f6ee`): Qualified realistic field backups (`>=52%` point chance and `>=18%` effective base rate).
- **Target Cobalt** (`#1d4ed8` on `#ebf1ff`): Target and match programs (`38%-51%` range or conditional supplements).
- **Caution Ochre** (`#a15c07` on `#fef5e7`): High-target reaches and selective subject-preparation warnings.
- **Reach Crimson** (`#b42318` on `#fdecec`): Single-digit lottery reaches, trap disqualifications, and mandatory prerequisite deficits.

### Neutral
- **Canvas Alabaster** (`#f6f5f0`): Main viewport background.
- **Rail Mineral** (`#efede6`): Secondary neutral layer for segmented tracks, table headers, and inactive chips.
- **Surface Pure** (`#ffffff`): Primary data table, chart plane, and slide-over inspection drawer.
- **Ink Primary / Secondary / Tertiary** (`#141c24`, `#4b5563`, `#6b7280`): Strictly contrast-checked hierarchy (`>4.6:1` on body and labels).

### Named Rules
**The Single-Elevation Rule.** Flat panels use a `1px` hairline border (`#dedad0`) with zero drop shadow; only floating popovers and the slide-over inspection drawer cast an offset shadow.
**The Paired-Cue Rule.** Semantic emerald, cobalt, ochre, and crimson states always appear alongside a word badge (`Backup`, `Target`, `Reach`, `Missing Prereq`) and distinct chart marker geometry.

## Typography
**UI & Data Sans:** System UI sans stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif`) across all headings, controls, prose, and tabular numbers for native legibility and zero webfont layout shift.

### Hierarchy
- **Headline** (`700`, `1.25rem`, line-height `1.25`, tracking `-0.02em`): Top bar title and slide-over drawer university header.
- **Metric** (`700`, `1.375rem`, line-height `1.15`, `tabular-nums`): KPI strip figures and drawer probability callouts.
- **Title** (`600`, `0.9375rem`, line-height `1.35`, tracking `-0.01em`): Panel headers, accordion section titles, and table university names.
- **Body** (`400`, `0.875rem`, line-height `1.5`, max `70ch` on prose): Explanations, methodology notes, and peer excerpts.
- **Label** (`600`, `0.75rem`, line-height `1.3`): Form labels, table column headers, and semantic status pills.

## Layout
Guided intake opens on a centered `680px` single-question wizard card. Upon completing the wizard (or loading a sample or importing a post), the layout transitions into a two-zone desktop workbench (`296px` sticky 7-row summary rail + `1fr` fluid analytical canvas inside a `1380px` max-width container with `20px` gutters, opening directly on the Field Landscape chart without a top KPI banner). Below `980px`, the results layout collapses structurally to a single column with a compact profile summary bar that toggles the 7-row rail without horizontal overflow at `390px`. Spacing follows a 4-unit rhythm (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`).

## Elevation & Depth
Flat surface planes rely on tonal separation between Canvas Alabaster (`#f6f5f0`), Rail Mineral (`#efede6`), and Surface Pure (`#ffffff`) bounded by `1px solid #dedad0`.
- **Popover Shadow:** `0 12px 28px -6px rgba(20, 28, 36, 0.14), 0 4px 10px -3px rgba(20, 28, 36, 0.07)` on origin-anchored dropdowns.
- **Drawer Shadow:** `-16px 0 40px -12px rgba(20, 28, 36, 0.18)` on the right slide-over school audit sheet.

## Shapes
- **Panels & Chart Frame:** `14px` corner radius (`{rounded.lg}`), never nesting bordered boxes inside bordered boxes.
- **Inputs & Buttons:** `6px` to `10px` radius for crisp alignment.
- **Pills & Subject Toggle Chips:** Full `999px` capsule radius.

## Components
- **Buttons & Segmented Controls:** Crisp `140ms cubic-bezier(0.23, 1, 0.32, 1)` press feedback (`transform: scale(0.97)` on `:active`), visible `2px` verdigris `:focus-visible` offset ring.
- **Progressive Rail Accordions:** Single clean divider rows displaying a live summary pill when collapsed so 35+ inputs stay organized into four calm drawers.
- **Subject Toggle Chips:** Tactile pill toggles replacing raw checkbox grids for Physics, Chemistry, Biology, Computer Science, Writing, and Hooks.
- **Signature Field Landscape Chart:** Interactive SVG scatter-and-whisker plot mapping Field Score/Rank against 80% admission probability bands with instant subsequent-hover tooltips (`[data-instant="true"]`).
- **Interactive Program Table & Audit Drawer:** High-scanability rows with inline 80%-interval range bars; clicking any row slides open the right-hand Audit Drawer (`280ms cubic-bezier(0.32, 0.72, 0, 1)`) showing factor log-odds math, Common Data Set notes, and school-specific graded peers.

## Do's and Don'ts
### Do:
- **Do** enforce `font-variant-numeric: tabular-nums` on every probability, interval, SAT band, rank, and dollar column.
- **Do** use `transform` and `opacity` with `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) under `250ms` for controls and `--ease-drawer` (`cubic-bezier(0.32, 0.72, 0, 1)`) for the inspection drawer.
- **Do** gate hover transforms behind `@media (hover: hover) and (pointer: fine)` and honor `@media (prefers-reduced-motion: reduce)`.

### Don't:
- **Don't** place eyebrow/kicker labels above headings, numbered prefixes on navigation tabs, or colored left-border stripes down rounded boxes.
- **Don't** nest bordered cards inside outer cards or dump all 40 form controls and 50 school cards onto one unsegmented scroll.
- **Don't** use `transition: all`, `ease-in`, `scale(0)` entrances, or Unicode arrow characters in place of crisp stroke SVGs.
