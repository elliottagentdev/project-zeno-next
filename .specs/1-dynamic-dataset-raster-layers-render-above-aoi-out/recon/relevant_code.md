# Relevant Code: Dynamic Dataset Raster Layers Render Above AOI Outline

## Summary

The bug is in `DynamicTileLayers.tsx`: the first raster layer (index 0) has `beforeId: undefined`, which causes MapLibre to place it at the top of the entire layer stack — above all GeoJSON outline layers rendered by `GeoJsonLayers.tsx`.

---

## Files Directly Involved

### 1. `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/DynamicTileLayers.tsx`

**Full file (66 lines):**

```tsx
import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";
import useMapStore from "@/app/store/mapStore";
import type { Layer as ManagedLayer } from "@/app/store/layerManagerSlice";

function layerId(id: string) {
  return `tile-layer-${id}`;
}

/**
 * Renders raster layers from the unified layer manager with z-ordering
 * that matches the legend.
 *
 * rasterLayers[0] = top of legend = top of map.
 * Each layer uses `beforeId` to position itself below the previous layer,
 * so that react-map-gl calls `map.moveLayer()` on reorder.
 */
function DynamicTileLayers() {
  const allLayers = useMapStore((s) => s.layers);
  const rasterLayers = useMemo(
    () => allLayers.filter(
      (l): l is ManagedLayer & { tileUrl: string } => l.type === "raster" && !!l.tileUrl
    ),
    [allLayers]
  );

  return (
    <>
      {rasterLayers.map((rasterLayer, index) => {
        const id = layerId(rasterLayer.id);

        // Place this layer below the previous one in the array.
        // rasterLayers[0] has no beforeId (topmost).
        // rasterLayers[1] has beforeId = rasterLayers[0]'s id (placed below it).
        const aboveLayer = index > 0 ? rasterLayers[index - 1] : undefined;
        const beforeId = aboveLayer
          ? layerId(aboveLayer.id)
          : undefined;

        return (
          <Source
            key={rasterLayer.id}
            id={`tile-source-${rasterLayer.id}`}
            type="raster"
            tiles={[rasterLayer.tileUrl]}
            tileSize={512}
          >
            <Layer
              id={id}
              type="raster"
              beforeId={beforeId}
              paint={{
                "raster-opacity": rasterLayer.visible
                  ? rasterLayer.opacity ?? 0.8
                  : 0,
              }}
            />
          </Source>
        );
      })}
    </>
  );
}

export default DynamicTileLayers;
```

**The bug:** When `index === 0`, `beforeId` is `undefined`. MapLibre interprets `undefined`/no `beforeId` as "place at top of all layers." This puts the first raster layer above all GeoJSON outline layers.

**The fix:** For `index === 0`, `beforeId` should be set to the ID of the first GeoJSON layer (the bottom-most GeoJSON layer rendered by `GeoJsonLayers`), so all raster layers are placed below the GeoJSON outlines.

---

### 2. `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/GeoJsonLayers.tsx`

**Key layer ID construction (lines 177-179):**

```tsx
const sourceId = `geojson-source-${groupId}-${entry.ref.source}-${entry.ref.name}`;
const fillLayerId = `geojson-fill-${groupId}-${entry.ref.source}-${entry.ref.name}`;
const lineLayerId = `geojson-line-${groupId}-${entry.ref.source}-${entry.ref.name}-solid`;
```

Where `groupId = layer.id.replace(/\s+/g, "-").toLowerCase()` (line 172).

GeoJSON layer IDs are dynamically constructed from `layer.id`, `entry.ref.source`, and `entry.ref.name`. This means they cannot easily be used as a static `beforeId` anchor in `DynamicTileLayers`.

**GeoJsonLayers component signature (line 105):**

```tsx
export default function GeoJsonLayers({ areas }: GeoJsonLayersProps) {
```

It reads `layers` and `geoJsonRegistry` from `useMapStore`.

---

### 3. `/mnt/e/agentdev/projects/project-zeno-next/app/components/Map.tsx` (lines 164-166)

The render order in the JSX tree:

```tsx
<DynamicTileLayers />
<GeoJsonLayers areas={areas} />
<SelectAreaLayer />
```

`DynamicTileLayers` is rendered first in JSX, then `GeoJsonLayers`. In MapLibre, layers added later go on top unless `beforeId` is used. So the GeoJSON layers are naturally rendered on top — but `DynamicTileLayers` uses `beforeId` to reorder itself, and when `beforeId` is `undefined`, it inserts the raster layer at the very top of the stack.

---

## Data Model

### `/mnt/e/agentdev/projects/project-zeno-next/app/store/layerManagerSlice.ts`

**Layer type (lines 20-32):**

```ts
export type LayerType = "raster" | "geojson";

export interface Layer {
  id: string;
  name: string;
  type: LayerType;
  visible: boolean;
  opacity?: number;
  tileUrl?: string;
  featureRefs?: FeatureRef[];
  selectionName?: string;
  aoiSelection?: AOISelection;
  datasetId?: number;
}
```

**LayerManagerSlice interface (lines 34-45):**

```ts
export interface LayerManagerSlice {
  layers: Layer[];
  geoJsonRegistry: GeoJsonEntry[];

  addLayer: (layer: Layer) => void;
  removeLayer: (id: string) => void;
  setLayerVisibility: (id: string, visible: boolean) => void;
  setLayerOpacity: (id: string, opacity: number) => void;
  reorderLayers: (ids: string[]) => void;
  addToRegistry: (entry: GeoJsonEntry) => void;
  removeFromRegistry: (ref: FeatureRef) => void;
}
```

All layers (raster and geojson) are stored in a single `layers: Layer[]` array in the unified store.

---

## Fix Approach Options

### Option A: Well-Known Anchor Layer ID (Recommended)

Define a constant sentinel/anchor layer ID (e.g., `"geojson-layers-anchor"`) that `GeoJsonLayers.tsx` renders as an invisible layer at the bottom of its stack, and `DynamicTileLayers.tsx` uses that ID as `beforeId` for its topmost raster layer.

This approach requires:
- Adding one `<MapLayer id="geojson-layers-anchor" ... />` invisible layer in `GeoJsonLayers.tsx` (or rendering it always when geojson layers exist, or as a permanent empty layer).
- In `DynamicTileLayers.tsx`, setting `beforeId` for `index === 0` to `"geojson-layers-anchor"` instead of `undefined`.

**Challenge:** The anchor layer must exist in the map before raster layers try to use it as `beforeId`. MapLibre will throw if the referenced layer doesn't exist yet.

### Option B: Derive beforeId from Store

In `DynamicTileLayers.tsx`, read the `layers` (geojson layers) from the store, compute the first GeoJSON layer's expected layer ID, and use it as `beforeId`.

**Challenge:** The GeoJSON layer IDs are dynamically constructed from `layer.id + entry.ref.source + entry.ref.name` — and `entry` is resolved from `geoJsonRegistry`. This is complex and fragile.

### Option C: Stable Well-Known Prefix

Export a naming function `firstGeoJsonLayerId(layer: Layer): string` from `GeoJsonLayers.tsx` and import it in `DynamicTileLayers.tsx`.

### Option D: Render Order Flip (No beforeId needed)

Swap the JSX render order in `Map.tsx` so `GeoJsonLayers` renders before `DynamicTileLayers`, and remove `beforeId` logic entirely. But this won't work since MapLibre layer stack order != JSX order when `beforeId` is used for explicit positioning.

---

## Related Context

### Render Order in Map.tsx

The full render order (lines 164-166):

```tsx
<DynamicTileLayers />
<GeoJsonLayers areas={areas} />
<SelectAreaLayer />
```

`SelectAreaLayer` (for interactive area selection) comes last (topmost), which is correct — it renders vector tiles for area selection and should be on top.

### GeoJsonLayers Layer IDs

The pattern of all rendered MapLibre layers in `GeoJsonLayers.tsx`:

- Fill layers: `geojson-fill-{groupId}-{source}-{name}` (line 182)
- Solid line layers: `geojson-line-{groupId}-{source}-{name}-solid` (line 186)
- Bbox dashed: `bbox-line-{groupId}-dashed` (line 203)
- Bbox solid: `bbox-line-{groupId}-solid` (line 207)

All depend on runtime data — no stable static IDs.

### MapStore

`/mnt/e/agentdev/projects/project-zeno-next/app/store/mapStore.ts`

- `layers: Layer[]` — unified array of both raster and geojson layers
- `geoJsonRegistry: GeoJsonEntry[]` — GeoJSON feature data registry
- MapState = MapSlice & DrawAreaSlice & UploadAreaSlice & LayerManagerSlice

---

## Files That Need Modification

1. **`app/components/map/layers/DynamicTileLayers.tsx`** — primary fix: change `beforeId` for `index === 0` from `undefined` to a sentinel/anchor layer ID.
2. **`app/components/map/layers/GeoJsonLayers.tsx`** — if anchor layer approach: add an invisible anchor `<MapLayer>` that can be referenced by `DynamicTileLayers`.
3. **`app/components/Map.tsx`** — possibly no change needed if anchor approach; may need adjustments if render order approach.

---

## No External APIs or Services Involved

This is a pure frontend rendering fix within the MapLibre layer stack ordering system. No backend, no API changes, no data model changes needed.
