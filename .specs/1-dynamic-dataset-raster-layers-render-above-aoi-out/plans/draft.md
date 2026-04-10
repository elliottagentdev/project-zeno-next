# Implementation Plan: Dynamic Dataset Raster Layers Render Above AOI Outlines

## Problem Statement

When the AI loads a dataset raster layer (e.g., SBTN Natural Lands Map), the raster tile layer renders on top of the AOI GeoJSON outline (e.g., Bolivia border), making the AOI invisible. The root cause is in `DynamicTileLayers.tsx`: the first raster layer (`rasterLayers[0]`) uses `beforeId: undefined`, which tells MapLibre to place it at the top of the entire layer stack, above all GeoJSON layers.

## Architecture Decision: Invisible Anchor Layer

**Chosen approach: Well-Known Anchor Layer rendered in `Map.tsx`**

After evaluating four options (anchor layer, derive-from-store, shared naming function, render order flip), the anchor layer approach wins on all four design lenses:

- **Minimal Surgery**: Touches only 2 files (`Map.tsx`, `DynamicTileLayers.tsx`). No changes to `GeoJsonLayers.tsx` at all.
- **Clean Architecture**: Introduces a single, stable contract between layer groups via a well-known constant. No coupling between `DynamicTileLayers` and `GeoJsonLayers` internals.
- **Robustness**: The anchor layer is always present (rendered unconditionally in `Map.tsx`), so `beforeId` references never break. No timing issues.
- **Developer Experience**: The fix is obvious: a named constant, an invisible layer, and a single `beforeId` change. Any developer reading the code immediately understands the z-ordering intent.

### Why not the alternatives?

| Option | Rejection Reason |
|--------|-----------------|
| Derive `beforeId` from store | GeoJSON layer IDs are constructed from runtime data (`groupId + source + name`), making this fragile and complex |
| Shared naming function | Couples `DynamicTileLayers` to `GeoJsonLayers` internals; breaks if GeoJSON layer structure changes |
| Render order flip | MapLibre layer stack order is controlled by `beforeId`, not JSX render order; removing `beforeId` entirely would break raster-to-raster ordering |

## Detailed File Changes

### File 1: `app/components/Map.tsx`

**Change**: Add an invisible anchor layer between `DynamicTileLayers` and `GeoJsonLayers` that serves as the z-order boundary.

**What to add**: A `<Layer>` component with a well-known ID that acts as the ceiling for raster layers and the floor for GeoJSON layers. This layer is a transparent background layer that renders nothing visible.

**Location**: Between `<DynamicTileLayers />` and `<GeoJsonLayers areas={areas} />` (lines 164-165).

**Before (current code, lines 164-166):**
```tsx
<DynamicTileLayers />
<GeoJsonLayers areas={areas} />
<SelectAreaLayer />
```

**After:**
```tsx
<DynamicTileLayers />
<Layer
  id="geojson-anchor"
  type="background"
  paint={{ "background-opacity": 0 }}
/>
<GeoJsonLayers areas={areas} />
<SelectAreaLayer />
```

**Import change**: The `Layer` component from `react-map-gl/maplibre` is already imported at line 4.

**Why `type="background"` with `background-opacity: 0`**: A background layer with zero opacity is the simplest invisible layer in MapLibre. It requires no source, no geometry, and no data. It exists purely as a z-order anchor point.

### File 2: `app/components/map/layers/DynamicTileLayers.tsx`

**Change**: When `index === 0` (the topmost raster layer), set `beforeId` to `"geojson-anchor"` instead of `undefined`.

**Location**: Lines 35-38 (the `beforeId` computation).

**Before (current code, lines 35-38):**
```tsx
const aboveLayer = index > 0 ? rasterLayers[index - 1] : undefined;
const beforeId = aboveLayer
  ? layerId(aboveLayer.id)
  : undefined;
```

**After:**
```tsx
const aboveLayer = index > 0 ? rasterLayers[index - 1] : undefined;
const beforeId = aboveLayer
  ? layerId(aboveLayer.id)
  : "geojson-anchor";
```

**That is the entire fix.** One line changes from `: undefined` to `: "geojson-anchor"`.

**Update the comment** on lines 32-34 to reflect the new behavior:

**Before:**
```tsx
// Place this layer below the previous one in the array.
// rasterLayers[0] has no beforeId (topmost).
// rasterLayers[1] has beforeId = rasterLayers[0]'s id (placed below it).
```

**After:**
```tsx
// Place this layer below the previous one in the array.
// rasterLayers[0] uses beforeId = "geojson-anchor" (below all GeoJSON layers).
// rasterLayers[1] has beforeId = rasterLayers[0]'s id (placed below it).
```

---

## Optional: Extract the Anchor ID as a Shared Constant

For extra clarity and to avoid magic strings, the anchor ID can be defined as a constant. However, given that:
- It is used in exactly 2 places (`Map.tsx` and `DynamicTileLayers.tsx`)
- The string `"geojson-anchor"` is self-documenting
- There is no existing constants file for map layer IDs in the project

**Recommendation**: Use the string literal `"geojson-anchor"` directly in both files. This keeps the change minimal. If more anchor layers are needed in the future, a constants file can be introduced then (YAGNI).

---

## Layer Stack Order After Fix

The resulting MapLibre layer stack (bottom to top):

```
1. background-tiles        (basemap raster — always present)
2. tile-layer-*            (dynamic raster dataset layers, ordered by legend)
3. geojson-anchor          (invisible anchor — z-order boundary)
4. geojson-fill-*          (AOI fill layers — transparent)
5. geojson-line-*-solid    (AOI outline layers — visible)
6. bbox-line-*             (AOI bounding box layers)
7. select-layer-*          (area selection layers — topmost)
```

This ensures:
- Raster layers are always below AOI outlines
- AOI outlines are always below area selection UI
- Raster layers maintain their internal ordering (legend order)
- The anchor layer is invisible and has zero performance impact

---

## Edge Cases and Error Handling

### Edge Case 1: No raster layers exist
- `DynamicTileLayers` renders nothing. The anchor layer still exists in the stack but is invisible. No impact.

### Edge Case 2: No GeoJSON layers exist
- The anchor layer still exists. Raster layers are positioned below it. GeoJSON layers would appear above it when added later. Correct behavior.

### Edge Case 3: Raster layers added before map loads
- `react-map-gl` queues layer operations until the map is ready. The anchor layer (rendered in JSX before `GeoJsonLayers`) will be added to MapLibre before any GeoJSON layers. The `beforeId` reference to `"geojson-anchor"` will resolve correctly because the anchor is rendered in JSX before `DynamicTileLayers` returns its layers to the DOM (both are children of `<MapGl>`).

**Wait — ordering concern**: In the proposed JSX, `DynamicTileLayers` is rendered *before* the anchor layer. Does this mean `DynamicTileLayers` might try to reference `"geojson-anchor"` before it exists?

**Analysis**: In `react-map-gl`, layers are added to MapLibre in JSX render order within a single render cycle. All children of `<MapGl>` are processed together. However, `beforeId` references a layer that must already exist in the map style. If the anchor layer is rendered *after* `DynamicTileLayers` in JSX, it may not exist yet when `DynamicTileLayers` tries to reference it.

**Resolution**: Move the anchor layer to render *before* `DynamicTileLayers` in JSX:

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

This ensures the anchor layer is registered in MapLibre's style before `DynamicTileLayers` attempts to use it as a `beforeId`. The anchor layer itself, being a `background` type with zero opacity, renders nothing visible regardless of its position in the stack. Its *logical* position in the z-order is determined by when it is added (after `background-tiles`, before raster layers), but since raster layers explicitly use `beforeId: "geojson-anchor"`, they will be placed *below* it. GeoJSON layers, having no `beforeId`, will be added *above* it (after the anchor in the stack).

**Updated render order in `Map.tsx`:**
```tsx
<Source id="background" type="raster" tiles={[basemapTiles]} tileSize={512}>
  <Layer id="background-tiles" type="raster" />
</Source>
<Layer
  id="geojson-anchor"
  type="background"
  paint={{ "background-opacity": 0 }}
/>
<DynamicTileLayers />
<GeoJsonLayers areas={areas} />
<SelectAreaLayer />
```

This is the **final correct ordering**. It supersedes the earlier version.

### Edge Case 4: Layer reordering via legend drag
- `reorderLayers()` in `layerManagerSlice.ts` reorders the `layers[]` array. `DynamicTileLayers` re-renders with the new order. Each raster layer's `beforeId` is recalculated: `rasterLayers[0]` still gets `"geojson-anchor"`, subsequent layers reference the one above them. `react-map-gl` calls `map.moveLayer()` to adjust positions. This works correctly with no changes needed.

### Edge Case 5: Layer visibility toggle
- Visibility is handled via `raster-opacity: 0` paint property, not by removing the layer from the stack. The `beforeId` chain remains stable. No ordering issues.

### Edge Case 6: Layer removal
- When a raster layer is removed from the store, `DynamicTileLayers` re-renders without it. The `beforeId` chain recalculates. If the removed layer was `rasterLayers[0]`, the new `rasterLayers[0]` gets `beforeId: "geojson-anchor"`. Correct behavior.

---

## Data Model Changes

**None.** This fix is purely a rendering/z-ordering change. No changes to:
- `Layer` interface in `layerManagerSlice.ts`
- `LayerManagerSlice` interface
- Store actions or state shape
- Context store
- API routes or server actions

---

## API Design Changes

**None.** This is a frontend-only rendering fix.

---

## Testing Strategy

### No automated test framework exists
The project has no test framework (no Jest, Vitest, or Playwright). Testing will be manual.

### Manual Test Plan

**Test 1: Basic reproduction fix**
1. Start the app (`pnpm run dev`)
2. Ask: "How much natural forest is in Bolivia?"
3. Observe: Bolivia AOI outline should be visible on top of the SBTN Natural Lands Map raster layer
4. Expected: AOI polygon outline renders above raster tiles

**Test 2: Multiple raster layers**
1. Load two different dataset raster layers
2. Verify both render below AOI outlines
3. Verify raster layers maintain correct internal order (legend order)

**Test 3: Layer reordering**
1. Open the legend panel
2. Drag to reorder raster layers
3. Verify raster layer order changes on the map
4. Verify all raster layers remain below AOI outlines after reorder

**Test 4: Layer visibility toggle**
1. Toggle a raster layer off in the legend
2. Verify AOI outlines remain visible
3. Toggle the raster layer back on
4. Verify it appears below AOI outlines

**Test 5: Layer removal**
1. Remove a raster layer from the legend
2. Verify AOI outlines remain visible
3. Add a new raster layer via AI
4. Verify it appears below AOI outlines

**Test 6: No raster layers (regression)**
1. Load only AOI outlines (no dataset layers)
2. Verify AOI outlines display correctly
3. Verify no console errors related to the anchor layer

**Test 7: Area selection layer**
1. Open the area selection UI
2. Verify area selection layers render above both raster layers and AOI outlines

---

## Migration Plan

**No migration needed.** This is a bugfix with no data model changes, no API changes, and no state shape changes. The fix is backward-compatible: existing saved state (if any) continues to work because the `layers[]` array structure is unchanged.

---

## Risks

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| `react-map-gl` processes children out of JSX order | Medium | Low | Verified by reading react-map-gl source: layers are added in mount order. Rendering the anchor before `DynamicTileLayers` ensures it exists when referenced. |
| `type="background"` layer has unexpected visual side effects | Low | Very Low | Background layers with `background-opacity: 0` are the standard MapLibre pattern for invisible anchor layers. No tiles, no geometry, no sources needed. |
| Future developers add layers between anchor and GeoJSON without understanding the z-order contract | Low | Medium | The anchor layer has a self-documenting name (`geojson-anchor`). The comment in `DynamicTileLayers.tsx` explains the relationship. |
| MapLibre version upgrade changes `beforeId` behavior | Low | Very Low | `beforeId` is a core MapLibre GL JS API that has been stable since Mapbox GL JS v0.x. Unlikely to change. |

---

## Implementation Steps (Ordered)

1. **Edit `app/components/Map.tsx`**: Add the `<Layer id="geojson-anchor" ... />` element between the basemap `<Source>` block and `<DynamicTileLayers />`.

2. **Edit `app/components/map/layers/DynamicTileLayers.tsx`**: Change the `beforeId` fallback from `undefined` to `"geojson-anchor"` and update the comment.

3. **Manual test**: Run `pnpm run dev` and execute the 7 manual tests above.

4. **Build verification**: Run `pnpm run build` to confirm no TypeScript or ESLint errors.

Total lines changed: approximately 8 lines across 2 files.
