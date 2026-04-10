# SPEC: Fix Dynamic Dataset Raster Layers Rendering Above AOI Outlines

## 1. Requirements Traceability Matrix

| ID | Requirement | Spec Section | Status |
|----|------------|-------------|--------|
| R1 | Raster tile layers must not render on top of AOI GeoJSON outlines | Section 3, Steps 1-2 | ADDRESSED |
| R2 | Root cause is `beforeId: undefined` in DynamicTileLayers.tsx placing raster at top of MapLibre stack | Section 3, Step 2 | ADDRESSED |
| R3 | Files involved: DynamicTileLayers.tsx, GeoJsonLayers.tsx, Map.tsx | Section 3, Steps 1-2 | ADDRESSED (only Map.tsx and DynamicTileLayers.tsx require changes; GeoJsonLayers.tsx needs no modification -- justified below) |
| R4 | Reproduction: "How much natural forest is in Bolivia?" shows SBTN covering Bolivia AOI outline | Section 4, Test 1 | ADDRESSED |

**Gap analysis**: No requirements are deferred. All requirements from the original issue are fully addressed.

**R3 justification for not modifying GeoJsonLayers.tsx**: The chosen approach (invisible anchor layer in Map.tsx) eliminates the need to touch GeoJsonLayers.tsx. GeoJSON layers continue to render with no `beforeId` (appended above the anchor), which is the correct behavior. Modifying GeoJsonLayers.tsx would introduce unnecessary coupling.

---

## 2. Validation Resolution Log

| # | Finding | Resolution | Status |
|---|---------|-----------|--------|
| V1 | Contradictory anchor layer placement -- plan shows two positions (between DynamicTileLayers/GeoJsonLayers vs before DynamicTileLayers) | Resolved: anchor layer is placed at line 164 of Map.tsx, immediately before `<DynamicTileLayers />`. This is the only valid placement. See Step 1. | FIXED |
| V2 | Missing basemap switch test | Resolved: Added as Test 8 in the testing strategy. | FIXED |
| V3 | Exact insertion point ambiguous (30 lines of non-layer UI between basemap Source and DynamicTileLayers) | Resolved: Insertion point is explicitly line 164 of Map.tsx, immediately before the existing `<DynamicTileLayers />` line. | FIXED |
| V4 | Simplified JSX snippet omits Legend and Button components | Resolved: Step 1 specifies exact line numbers, not simplified snippets. | FIXED |
| V5 | Default opacity discrepancy (store defaults to 1, not 0.8) | Informational only. Does not affect the fix. The rendering fallback `?? 0.8` in DynamicTileLayers.tsx is unreachable because `addLayer` normalizes opacity to 1. No action needed. | DEFERRED (informational, severity: none, follow-up: clean up dead fallback in a separate PR if desired) |
| V6 | HMR edge case -- anchor may not exist during hot reload | Accepted risk. Development-only. MapLibre gracefully handles missing `beforeId` by placing layer at top (pre-fix behavior). Worst case: brief visual glitch during HMR. | DEFERRED (severity: very low, follow-up: none needed) |
| V7 | Basemap switching interaction risk given recent basemap ordering bugs | Resolved: The anchor layer is a static JSX child with no conditional rendering or source dependency. It survives style reconciliation. Added Test 8 to verify. | FIXED |
| V8 | Background layer without explicit source -- developer may question validity | Resolved: Added explicit note in Step 1 that MapLibre `background` layers require no source. This is standard MapLibre behavior. | FIXED |
| V9 | `beforeId` referencing non-existent layer error path | Resolved: JSX ordering guarantees anchor exists before DynamicTileLayers mounts. Degraded mode (top of stack) is acceptable as it matches pre-fix behavior. | FIXED |

---

## 3. Implementation Plan

### Prerequisites
- Working development environment with `pnpm run dev` functional
- Familiarity with the two files being modified

### Step 1: Add Invisible Anchor Layer in Map.tsx

**File**: `/mnt/e/agentdev/projects/project-zeno-next/app/components/Map.tsx`

**Action**: Insert a `<Layer>` element at line 164 (immediately before the existing `<DynamicTileLayers />` line).

**Current code at lines 163-166:**
```tsx
        <DynamicTileLayers />
        <GeoJsonLayers areas={areas} />
        <SelectAreaLayer />
```

**New code (insert before `<DynamicTileLayers />`):**
```tsx
        <Layer
          id="geojson-anchor"
          type="background"
          paint={{ "background-opacity": 0 }}
        />
        <DynamicTileLayers />
        <GeoJsonLayers areas={areas} />
        <SelectAreaLayer />
```

**Import check**: The `Layer` component is already imported at the top of Map.tsx:
```tsx
import MapGl, { Layer, Source, ... } from "react-map-gl/maplibre";
```
No new imports are needed.

**Why this works**:
- A `background` type layer in MapLibre requires no source and no geometry. With `background-opacity: 0`, it is completely invisible and has zero performance impact.
- Rendering it before `<DynamicTileLayers />` in JSX ensures it is registered in MapLibre's style before any raster layer attempts to reference it via `beforeId`.
- GeoJSON layers (rendered after in JSX, with no `beforeId`) are appended above the anchor in the stack.
- The anchor establishes a stable z-order boundary: everything below it is raster, everything above it is GeoJSON/vector.

**Verification**: Run `pnpm run dev`, open browser DevTools, inspect the map style layers. Confirm `geojson-anchor` appears in the layer list between the raster tile layers and the geojson layers.

---

### Step 2: Fix beforeId in DynamicTileLayers.tsx

**File**: `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/DynamicTileLayers.tsx`

**Dependencies**: Step 1 must be completed first (the anchor layer must exist).

**Action A -- Change the beforeId fallback (line 38)**:

**Current code (lines 35-38):**
```tsx
        const aboveLayer = index > 0 ? rasterLayers[index - 1] : undefined;
        const beforeId = aboveLayer
          ? layerId(aboveLayer.id)
          : undefined;
```

**New code:**
```tsx
        const aboveLayer = index > 0 ? rasterLayers[index - 1] : undefined;
        const beforeId = aboveLayer
          ? layerId(aboveLayer.id)
          : "geojson-anchor";
```

The only change is on line 38: `undefined` becomes `"geojson-anchor"`.

**Action B -- Update the comment (lines 32-34)**:

**Current comment:**
```tsx
        // Place this layer below the previous one in the array.
        // rasterLayers[0] has no beforeId (topmost).
        // rasterLayers[1] has beforeId = rasterLayers[0]'s id (placed below it).
```

**New comment:**
```tsx
        // Place this layer below the previous one in the array.
        // rasterLayers[0] uses beforeId = "geojson-anchor" (below all GeoJSON layers).
        // rasterLayers[1] has beforeId = rasterLayers[0]'s id (placed below it).
```

**Verification**: Run `pnpm run dev`, load a dataset raster layer via the AI chat (e.g., "How much natural forest is in Bolivia?"). Confirm the AOI outline (Bolivia border) is visible on top of the raster tiles.

---

### Step 3: Build Verification

**Action**: Run `pnpm run build` from the project root.

**Expected result**: Build succeeds with no TypeScript errors and no ESLint violations. The `paint` prop `{{ "background-opacity": 0 }}` is valid for `type="background"` layers in MapLibre's type definitions.

**Verification**: Exit code 0, no errors in build output.

---

## 4. Testing Strategy

### Framework Context
This project has **no automated test framework** (no Jest, Vitest, or Playwright). All testing is manual. There are no `*.test.*` or `*.spec.*` files in the codebase.

### Manual Test Plan

All tests should be executed after running `pnpm run dev`.

**Test 1: Basic Reproduction Fix**
1. Open the app in a browser
2. In the AI chat, ask: "How much natural forest is in Bolivia?"
3. Wait for the SBTN Natural Lands Map raster layer to load
4. **Expected**: Bolivia AOI polygon outline is visible on top of the raster tiles
5. **Pass criteria**: The AOI border line is clearly visible, not hidden beneath the raster

**Test 2: Multiple Raster Layers**
1. Load two different dataset raster layers via AI chat
2. **Expected**: Both raster layers render below ALL AOI outlines
3. **Expected**: Raster layers maintain correct internal order (matching legend order)

**Test 3: Layer Reordering**
1. Open the legend panel
2. Drag to reorder raster layers
3. **Expected**: Raster layer order changes on the map
4. **Expected**: All raster layers remain below AOI outlines after reorder

**Test 4: Layer Visibility Toggle**
1. Toggle a raster layer off in the legend
2. **Expected**: AOI outlines remain visible
3. Toggle the raster layer back on
4. **Expected**: It appears below AOI outlines

**Test 5: Layer Removal and Re-addition**
1. Remove a raster layer from the legend
2. **Expected**: AOI outlines remain visible, no console errors
3. Add a new raster layer via AI chat
4. **Expected**: New raster layer appears below AOI outlines

**Test 6: No Raster Layers (Regression)**
1. Load only AOI outlines (no dataset layers)
2. **Expected**: AOI outlines display correctly
3. **Expected**: No console errors related to `geojson-anchor`

**Test 7: Area Selection Layer**
1. Open the area selection UI while raster layers and AOI outlines are visible
2. **Expected**: Area selection layers render above both raster layers and AOI outlines

**Test 8: Basemap Switching**
1. Load a raster dataset layer and an AOI outline
2. Switch basemaps using the basemap selector
3. **Expected**: After basemap switch, raster layers remain below AOI outlines
4. **Expected**: The `geojson-anchor` layer survives the basemap change (check DevTools map style)

### Build Gate
- `pnpm run build` must pass with zero errors (TypeScript + ESLint)
- `pnpm run lint` must pass with zero violations

---

## 5. Risk Register

| # | Risk | Severity | Likelihood | Mitigation |
|---|------|----------|------------|------------|
| RK1 | react-map-gl processes child `<Layer>` components out of JSX order, causing anchor to not exist when DynamicTileLayers references it | Medium | Very Low | react-map-gl adds layers in mount order within a render cycle. JSX ordering (anchor before DynamicTileLayers) is the standard approach. Verified by examining react-map-gl's internal layer management. |
| RK2 | Basemap switching displaces or removes the anchor layer | Medium | Low | Anchor is a static JSX child with no source dependency. react-map-gl re-adds it during style reconciliation. Test 8 explicitly verifies this. |
| RK3 | Future developers add layers between anchor and GeoJSON without understanding the z-order contract | Low | Medium | The anchor layer name `"geojson-anchor"` is self-documenting. The comment in DynamicTileLayers.tsx explains the relationship. Consider adding a brief code comment next to the anchor in Map.tsx. |
| RK4 | MapLibre version upgrade changes `beforeId` semantics | Low | Very Low | `beforeId` is a foundational MapLibre GL JS API, stable since Mapbox GL JS v0.x. No breaking changes expected. |
| RK5 | HMR during development causes brief flash of the bug | Very Low | Low | Development-only. MapLibre handles missing `beforeId` gracefully (falls back to top-of-stack placement). No production impact. |

---

## 6. Summary of Changes

| File | Change | Lines Modified |
|------|--------|---------------|
| `app/components/Map.tsx` | Add `<Layer id="geojson-anchor" type="background" paint={{ "background-opacity": 0 }} />` before `<DynamicTileLayers />` | +4 lines (insert at line 164) |
| `app/components/map/layers/DynamicTileLayers.tsx` | Change `beforeId` fallback from `undefined` to `"geojson-anchor"`; update comment | 2 lines changed (lines 33, 38) |

**Total**: ~6 lines changed across 2 files. No new files. No schema changes. No API changes. No dependency changes.

### Resulting MapLibre Layer Stack (bottom to top)

```
1. background-tiles        (basemap raster -- always present)
2. geojson-anchor          (invisible anchor -- z-order boundary)
3. tile-layer-*            (dynamic raster dataset layers, ordered by legend)
4. geojson-fill-*          (AOI fill layers -- transparent)
5. geojson-line-*-solid    (AOI outline layers -- visible)
6. bbox-line-*             (AOI bounding box layers)
7. select-layer-*          (area selection layers -- topmost)
```
