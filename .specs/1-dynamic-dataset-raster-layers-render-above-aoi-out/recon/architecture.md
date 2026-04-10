# Architecture Reconnaissance

## Project Overview

**Project name:** project-zeno-next  
**Type:** Next.js 15 web application  
**Root:** `/mnt/e/agentdev/projects/project-zeno-next/`

---

## Tech Stack

- **Framework:** Next.js 15.3.8 (App Router)
- **Language:** TypeScript 5
- **React:** 19.0.0
- **Map Library:** MapLibre GL via `react-map-gl` 8.0.4 (maplibre adapter)
- **State Management:** Zustand 5.0.5
- **UI:** Chakra UI 3.31.0, Tailwind CSS 4, Framer Motion 12
- **Geospatial:** Turf.js (@turf/area, @turf/bbox, @turf/center, @turf/union, @turf/helpers), terra-draw
- **Icons:** @phosphor-icons/react
- **Data Fetching:** @tanstack/react-query 5
- **Build:** Turbopack (pnpm run build --turbopack)
- **Package Manager:** pnpm 10.14.0
- **Deployment:** AWS Amplify (amplify.yml in root)

---

## Directory Layout

```
/mnt/e/agentdev/projects/project-zeno-next/
├── amplify.yml                         # AWS Amplify deployment config
├── next.config.ts                      # Next.js config (Turbopack, image remotePatterns)
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── middleware.ts
├── app/                                # Next.js App Router root
│   ├── layout.tsx                      # Root layout
│   ├── app/                            # Nested app directory (route groups)
│   │   ├── (chat)/                     # Chat route group
│   │   │   ├── layout.tsx              # Main app layout: Sidebar + ChatPanel + Map
│   │   │   ├── page.tsx
│   │   │   └── threads/
│   │   └── classic/
│   ├── ChatPanel.tsx
│   ├── ChatPanelHeader.tsx
│   ├── sidebar.tsx
│   ├── actions/                        # Server actions
│   ├── api/                            # API routes
│   │   ├── auth/
│   │   ├── chat/
│   │   ├── log-map-error/
│   │   ├── proxy/
│   │   ├── shared/
│   │   ├── test-error/
│   │   └── threads/
│   ├── components/
│   │   ├── Map.tsx                     # Main map component (KEY FILE)
│   │   ├── map/
│   │   │   ├── BasemapSelector.tsx
│   │   │   └── layers/
│   │   │       ├── DynamicTileLayers.tsx   # KEY FILE - raster tile layers
│   │   │       ├── GeoJsonLayers.tsx       # KEY FILE - AOI GeoJSON layers
│   │   │       └── select-area-layer/
│   │   │           ├── index.tsx
│   │   │           ├── VectorAreasLayer.tsx
│   │   │           ├── CustomAreasLayer.tsx
│   │   │           └── mapStyles.ts
│   │   ├── legend/
│   │   │   ├── Legend.tsx
│   │   │   ├── LayerEntry.tsx
│   │   │   ├── useLegendHook.tsx       # Layer management, reorder, visibility, opacity
│   │   │   ├── types.ts
│   │   │   └── ...
│   │   ├── DatasetCard.tsx
│   │   └── ...
│   ├── store/
│   │   ├── mapStore.ts                 # Main Zustand store (composed from slices)
│   │   ├── layerManagerSlice.ts        # Layer state: layers[], geoJsonRegistry
│   │   ├── contextStore.ts             # Chat context items (area, layer, date)
│   │   ├── chatStore.ts
│   │   ├── drawAreaSlice.ts
│   │   ├── uploadAreaSlice.ts
│   │   ├── authStore.ts
│   │   ├── promptStore.ts
│   │   ├── sidebarStore.ts
│   │   └── chat-tools/
│   │       ├── pickDataset.ts          # Handles AI pick_dataset tool → adds raster layer
│   │       ├── pickAoi.ts
│   │       ├── pullData.ts
│   │       └── generateInsights.ts
│   ├── types/
│   │   ├── chat.ts
│   │   └── map.ts                      # LayerId type, selectLayerOptions
│   ├── constants/
│   │   ├── datasets.ts                 # DATASET_CARDS with legend definitions
│   │   └── custom-areas.ts
│   ├── hooks/
│   ├── schemas/
│   ├── config/
│   ├── theme/
│   └── utils/
└── public/
```

---

## Key Entry Points

### Main App Layout
`/mnt/e/agentdev/projects/project-zeno-next/app/app/(chat)/layout.tsx`

This is the primary desktop layout:
```
<Grid templateColumns="auto min-content 1fr" templateAreas="'sidebar chat map'">
  <Sidebar />
  <ChatPanel />
  <Map />
</Grid>
```

### Map Component
`/mnt/e/agentdev/projects/project-zeno-next/app/components/Map.tsx`

Renders the MapLibre GL map using `react-map-gl/maplibre`. Layer render order inside `<MapGl>`:

1. `<Source id="background" ...>` with `<Layer id="background-tiles" type="raster" />` — basemap
2. `<DynamicTileLayers />` — AI-loaded raster dataset layers
3. `<GeoJsonLayers areas={areas} />` — AOI polygon outlines
4. `<SelectAreaLayer />` — area selection UI layer

---

## Map Layer Architecture

### Layer Ordering in MapLibre

MapLibre GL JS maintains a **flat ordered stack** of layers. Layers added later appear on top. The `beforeId` prop on `<Layer>` places a new layer *before* (below) the specified layer ID.

In `Map.tsx`, `<DynamicTileLayers />` is rendered **before** `<GeoJsonLayers />` in JSX. However, because `DynamicTileLayers` uses `beforeId: undefined` for the first raster layer, MapLibre places it at the **top** of the current stack at the time of addition — which is above the GeoJSON layers added after it.

### DynamicTileLayers.tsx
`/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/DynamicTileLayers.tsx`

- Reads `allLayers` from `useMapStore`, filters to `type === "raster"` with a `tileUrl`.
- Maps each raster layer to a `<Source>` + `<Layer>` pair.
- Uses `beforeId` to stack raster layers relative to each other:
  - `rasterLayers[0]` (topmost in legend) → `beforeId: undefined` (placed at top of MapLibre stack)
  - `rasterLayers[1]` → `beforeId = layerId(rasterLayers[0].id)` (placed below rasterLayers[0])
- **Bug:** `rasterLayers[0]` having `beforeId: undefined` places the raster above ALL layers, including GeoJSON AOI outlines.

### GeoJsonLayers.tsx
`/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/GeoJsonLayers.tsx`

- Reads `layers` from `useMapStore`, filters to `type === "geojson"`.
- For each geojson layer, resolves feature refs from `geoJsonRegistry`.
- Renders `<GeoJsonLayerGroup>` which produces:
  - `geojson-fill-*` (fill layer, opacity 0)
  - `geojson-line-*-solid` (line layer for polygon outlines)
  - `bbox-line-*-dashed` and `bbox-line-*-solid` (bounding box)
  - `<Marker>` for label

GeoJSON layers use **no `beforeId`** prop, so they are appended to the current top of the MapLibre layer stack at the time they are rendered/re-rendered.

### SelectAreaLayer
`/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/select-area-layer/index.tsx`

- Conditionally renders `VectorAreasLayer` or `CustomAreasLayer` based on `selectAreaLayer` state.

---

## State Management

### mapStore.ts
`/mnt/e/agentdev/projects/project-zeno-next/app/store/mapStore.ts`

Zustand store composed from slices:
- `MapSlice` — mapRef, selectAreaLayer, flyTo methods, selectionMode
- `DrawAreaSlice` — terra-draw integration
- `UploadAreaSlice` — file upload for custom areas
- `LayerManagerSlice` — unified layer list + GeoJSON registry

### layerManagerSlice.ts
`/mnt/e/agentdev/projects/project-zeno-next/app/store/layerManagerSlice.ts`

Key types:
```typescript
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

`layers` is a single flat array holding both `raster` and `geojson` typed layers.

### contextStore.ts
`/mnt/e/agentdev/projects/project-zeno-next/app/store/contextStore.ts`

Manages chat context items. When a `layer` contextType is added with a `datasetId` and `tileUrl`, it calls `useMapStore.getState().addLayer(...)` to add the raster layer to the map:

```typescript
useMapStore.getState().addLayer({
  id: `dataset-${item.datasetId}`,
  name: item.layerName || String(item.datasetId),
  type: "raster",
  visible: true,
  tileUrl: item.tileUrl,
  datasetId: item.datasetId,
});
```

### chat-tools/pickDataset.ts
`/mnt/e/agentdev/projects/project-zeno-next/app/store/chat-tools/pickDataset.ts`

When the AI streaming response emits a `pick_dataset` tool, this calls `upsertContextByType` with `contextType: "layer"`, which triggers the `contextStore` → `mapStore.addLayer()` flow.

---

## Data Flow: AI Dataset Raster Layer Addition

1. User asks a question (e.g., "How much natural forest is in Bolivia?")
2. AI streams a `pick_dataset` tool call with `dataset.tile_url` and `dataset.dataset_id`
3. `pickDatasetTool()` in `chat-tools/pickDataset.ts` calls `upsertContextByType({ contextType: "layer", ... })`
4. `contextStore.addContext()` detects `contextType === "layer"` and calls `mapStore.addLayer({ type: "raster", tileUrl, ... })`
5. `DynamicTileLayers` component re-renders, now showing the new raster layer
6. Because `rasterLayers[0].beforeId = undefined`, MapLibre places it above all existing layers including AOI GeoJSON outlines

---

## Build and Deployment

- **Dev:** `pnpm run dev` → `next dev`
- **Build:** `pnpm run build` → `next build --turbopack`
- **Deploy:** AWS Amplify (`amplify.yml`) — pnpm install + pnpm build, artifacts from `.next/`
- **Lint:** `pnpm run lint` → `next lint`
- **No test framework found** in devDependencies (no jest, vitest, playwright, etc.)

---

## Images Directory

No images found in `/mnt/e/agentdev/projects/project-zeno-next/.specs/1-dynamic-dataset-raster-layers-render-above-aoi-out/images/` (directory empty or absent).

---

## Summary of Bug Context

The bug lives in the interaction between:
1. **`DynamicTileLayers.tsx`** — `rasterLayers[0]` gets `beforeId: undefined`, placing it at the TOP of MapLibre's layer stack.
2. **`GeoJsonLayers.tsx`** — AOI outline layers have no `beforeId`, so they go below newly-added raster layers.
3. **`Map.tsx`** — Render order in JSX (`DynamicTileLayers` before `GeoJsonLayers`) does not control MapLibre layer Z-order; only `beforeId` does.

The fix requires `DynamicTileLayers` to use a `beforeId` that references the first GeoJSON layer ID, ensuring all raster layers stay below AOI outlines. However, GeoJSON layer IDs are dynamic (generated from layer.id in `GeoJsonLayers.tsx`), so a stable anchor layer ID or a coordination mechanism is needed.
