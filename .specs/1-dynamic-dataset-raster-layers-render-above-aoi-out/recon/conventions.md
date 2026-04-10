# Conventions & Constraints

## Project Overview

Next.js 15 app (App Router) with TypeScript strict mode, React 19, Chakra UI v3, MapLibre GL via react-map-gl, and Zustand for state management. Package manager is pnpm@10.14.0.

---

## 1. Coding Style & Naming Conventions

### TypeScript
- `strict: true` in `/mnt/e/agentdev/projects/project-zeno-next/tsconfig.json`
- Path alias: `@/*` maps to project root (`./`)
- All component files use `.tsx`, utility/hook files use `.ts`
- Type imports use `import type { ... }` syntax (e.g., `import type { Layer as ManagedLayer } from "@/app/store/layerManagerSlice"`)
- Named exports for hooks and utilities; default exports for React components (consistent throughout)

### File Naming
- React components: PascalCase `.tsx` (e.g., `DynamicTileLayers.tsx`, `GeoJsonLayers.tsx`, `Map.tsx`)
- Hooks: camelCase prefixed `use` (e.g., `useLegendHook.tsx`, `useErrorHandler.ts`, `useHoverState` as internal function)
- Store slices: camelCase with `Slice` suffix (e.g., `layerManagerSlice.ts`, `drawAreaSlice.ts`)
- Store creators: camelCase with `create` prefix (e.g., `createLayerManagerSlice`, `createDrawAreaSlice`)
- Types files: camelCase (e.g., `chat.ts`, `map.ts`)
- Utility files: camelCase describing function (e.g., `areaHelpers.ts`, `formatArea.ts`)

### Component Naming
- Internal helper functions in component files use camelCase (e.g., `layerId()`, `createBboxPolygon()`, `computeCombinedBbox()`)
- Props interfaces named with component name + `Props` suffix: `GeoJsonLayerGroupProps`, `GeoJsonLayersProps`, `SourceLayerProps`
- State interface named with domain + `Slice`: `MapSlice`, `LayerManagerSlice`, `DrawAreaSlice`

### MapLibre Layer/Source ID Patterns
From `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/DynamicTileLayers.tsx`:
- Raster source: `tile-source-${layerId}`
- Raster layer: `tile-layer-${layerId}` (via `layerId()` helper)

From `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/GeoJsonLayers.tsx`:
- GeoJSON source: `geojson-source-${groupId}-${entry.ref.source}-${entry.ref.name}`
- Fill layer: `geojson-fill-${groupId}-${entry.ref.source}-${entry.ref.name}`
- Line layer: `geojson-line-${groupId}-${entry.ref.source}-${entry.ref.name}-solid`
- BBox source: `bbox-source-${groupId}`
- BBox line layers: `bbox-line-${groupId}-dashed`, `bbox-line-${groupId}-solid`

From `/mnt/e/agentdev/projects/project-zeno-next/app/components/map/layers/select-area-layer/VectorAreasLayer.tsx`:
- Vector source: `select-layer-source-${id}`
- Fill layer: `select-layer-fill-${id}`
- Line layer: `select-layer-line-${id}`

From `/mnt/e/agentdev/projects/project-zeno-next/app/components/Map.tsx`:
- Basemap source: `background`
- Basemap layer: `background-tiles`

### Import Order Convention (observed)
1. React/framework imports
2. Third-party library imports (react-map-gl, chakra-ui, etc.)
3. Store imports (`@/app/store/...`)
4. Type imports (`@/app/types/...`)
5. Relative imports for local utilities/components

---

## 2. Error Handling Patterns

### Console-based Logging
- `console.warn(...)` for non-fatal issues (e.g., map ref not available, bbox calculation failures)
- `console.error(...)` for operational errors (e.g., fetch failures, fly-to errors)
- Pattern in `/mnt/e/agentdev/projects/project-zeno-next/app/store/mapStore.ts`:
  ```ts
  try {
    // operation
  } catch (error) {
    console.error("Error flying to GeoJSON bounds:", error);
    showError("Unable to navigate...", { title: "Map Navigation Error", duration: 5000 });
  }
  ```

### User-facing Error Notifications
- `showError()` from `/mnt/e/agentdev/projects/project-zeno-next/app/hooks/useErrorHandler.ts`
- `showApiError()` for API-specific errors
- `showServiceUnavailableError()` for service availability issues
- All use `toaster.create()` from Chakra UI's toast system
- Default duration: 6000ms; closable by default

### Try/Catch in async operations
Pattern from `VectorAreasLayer.tsx`:
```ts
try {
  const response = await fetch(API_CONFIG.ENDPOINTS.METADATA);
  const data = await response.json();
  setMetadata(data);
} catch (error) {
  console.error("Failed to fetch metadata:", error);
}
```

### Swallowed errors with console.warn
In `GeoJsonLayers.tsx`, bbox failures are silently swallowed with a console.warn:
```ts
try {
  const b = bbox(f.data) as [number, number, number, number];
  // ...
} catch {
  console.warn(`Failed to calculate bbox for feature ${f.id}`);
}
```

### MapLibre Error Handler in Map.tsx
```ts
onError={(e) => {
  const msg = e.error?.message ?? String(e);
  console.error("[MapLibre error]", msg);
  fetch("/api/log-map-error", { method: "POST", ... });
}}
```
Errors are logged to a server-side endpoint `/api/log-map-error`.

---

## 3. Test Framework & Testing Patterns

**No project-level test files exist.** Searching `/mnt/e/agentdev/projects/project-zeno-next/app` for `*.test.*` and `*.spec.*` returns zero results. No test framework (Jest, Vitest, Playwright) is listed in `package.json` devDependencies. There is no `test` script in `package.json`.

This project currently has **no automated test suite**. The only test-adjacent artifact is `/app/api/test-error/` (an API route for triggering error scenarios manually).

---

## 4. CI/CD Configuration & Quality Gates

### CI/CD: AWS Amplify
File: `/mnt/e/agentdev/projects/project-zeno-next/amplify.yml`

```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - corepack enable
        - corepack prepare pnpm@latest --activate
        - pnpm install --frozen-lockfile
    build:
      commands:
        - pnpm run build
  artifacts:
    baseDirectory: .next
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
      - .next/cache/**/*
```

Quality gates:
- `pnpm run build` (Next.js build with `--turbopack`) — TypeScript compilation errors and ESLint violations fail the build
- `pnpm install --frozen-lockfile` — ensures lockfile integrity

### ESLint Configuration
File: `/mnt/e/agentdev/projects/project-zeno-next/eslint.config.mjs`
- Extends `next/core-web-vitals` and `next/typescript`
- Standard Next.js ESLint rules; no additional custom rules
- Run via `pnpm run lint`

### No pre-commit hooks observed
No `.husky/`, `.lefthook.yml`, or similar hook configurations found at project root.

---

## 5. Dependency Management

- Package manager: **pnpm@10.14.0** (specified in `package.json` `packageManager` field)
- Lockfile: `pnpm-lock.yaml` — committed and used with `--frozen-lockfile` in CI
- Runtime version management: `mise.toml` present at root (mise = formerly rtx, manages Node/pnpm versions)
- No monorepo; single `package.json` at root

Key runtime dependencies relevant to the feature:
- `maplibre-gl: ^5.5.0` — map rendering engine
- `react-map-gl: ^8.0.4` — React bindings for MapLibre (provides `Layer`, `Source`, `useMap`)
- `zustand: ^5.0.5` — state management
- `next: 15.3.8` — framework (App Router)
- `react: ^19.0.0`

---

## 6. Existing Abstractions & Utilities to Reuse

### State Management Pattern (Zustand slices)
The store uses a composited slice pattern. Each slice is a `StateCreator`:
```ts
// layerManagerSlice.ts
export const createLayerManagerSlice: StateCreator<MapState, [], [], LayerManagerSlice>
  = (set, get) => ({ ... });

// mapStore.ts — composes all slices
const useMapStore = create<MapState>()((...a) => ({
  ...createMapSlice(...a),
  ...createDrawAreaSlice(...a),
  ...createUploadAreaSlice(...a),
  ...createLayerManagerSlice(...a),
}));
```

### Layer Manager (key abstraction)
`/mnt/e/agentdev/projects/project-zeno-next/app/store/layerManagerSlice.ts`

The `Layer` type:
```ts
export interface Layer {
  id: string;
  name: string;
  type: LayerType;  // "raster" | "geojson"
  visible: boolean;
  opacity?: number;
  tileUrl?: string;
  featureRefs?: FeatureRef[];
  selectionName?: string;
  aoiSelection?: AOISelection;
  datasetId?: number;
}
```

Available actions: `addLayer`, `removeLayer`, `setLayerVisibility`, `setLayerOpacity`, `reorderLayers`, `addToRegistry`, `removeFromRegistry`.

### Layer ID Convention Helper
In `DynamicTileLayers.tsx`, the `layerId()` helper function converts a layer store ID to a MapLibre layer ID:
```ts
function layerId(id: string) {
  return `tile-layer-${id}`;
}
```
This should be reused or respected when referencing raster layer IDs elsewhere.

### Error Display Utility
`/mnt/e/agentdev/projects/project-zeno-next/app/hooks/useErrorHandler.ts` — `showError()` is imported directly (not via hook) in `mapStore.ts`:
```ts
import { showError } from "@/app/hooks/useErrorHandler";
```
Both hook-based and direct import patterns are used.

### GeoJSON Layer First-Layer ID Pattern
In `GeoJsonLayers.tsx`, each group renders multiple layers. The first layer rendered per group is the fill layer (`geojson-fill-*`). These are potential candidates for `beforeId` anchoring of raster layers.

### Map Render Order in Map.tsx
The JSX render order in `Map.tsx` determines initial layer registration order:
```tsx
<Source id="background" ...>
  <Layer id="background-tiles" ... />   // Basemap — bottom
</Source>
<DynamicTileLayers />                   // Raster dataset layers
<GeoJsonLayers areas={areas} />         // AOI outlines
<SelectAreaLayer />                     // Area selection overlays
```

The GeoJSON layers (`GeoJsonLayers`) are rendered after `DynamicTileLayers` in JSX, meaning they are added to the map after raster layers. The `beforeId` prop on MapLibre `Layer` controls actual render order regardless of React render order.

---

## 7. Contributing Guidelines / CLAUDE.md / AGENTS.md

**No CLAUDE.md, AGENTS.md, or CONTRIBUTING.md found** in the project root or any subdirectory.

---

## 8. Patterns Specific to the Bug Fix

### The `beforeId` Prop Pattern
`beforeId` in react-map-gl/MapLibre places a layer *below* the referenced layer ID in the draw order. When `beforeId` is `undefined`, the layer is placed at the top of the stack (above all existing layers).

Current behavior in `DynamicTileLayers.tsx`:
- `rasterLayers[0]` (topmost in legend) gets `beforeId: undefined` → placed at **top of entire layer stack**, including above GeoJSON AOI layers
- Subsequent raster layers use `beforeId = tile-layer-${previousRasterId}` to stack below each other

Required fix: `rasterLayers[0]` needs a `beforeId` that references the first GeoJSON layer ID, so all raster layers render below GeoJSON layers.

### GeoJSON Layer IDs Available as Anchors
The first layer rendered in each `GeoJsonLayerGroup` is a fill layer with ID pattern:
`geojson-fill-${groupId}-${entry.ref.source}-${entry.ref.name}`

However, these IDs are dynamic and depend on runtime data. An alternative approach is to use a stable sentinel layer ID.

### Stable Layer IDs in the Map
- `background-tiles` — the basemap raster layer (always present, bottom of stack)
- GeoJSON layer IDs are dynamic
- SelectAreaLayer IDs: `select-layer-fill-${id}`, `select-layer-line-${id}` — dynamic

### React Map GL Layer Ordering Note
react-map-gl calls `map.moveLayer(id, beforeId)` when `beforeId` changes on an existing layer. The initial placement (when the layer is first added) uses `map.addLayer(layerSpec, beforeId)`.
