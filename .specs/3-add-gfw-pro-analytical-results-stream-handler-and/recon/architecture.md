# Architecture Reconnaissance: project-zeno-next

## Project Overview

**project-zeno-next** is a Next.js 15 frontend application named "Global Nature Watch". It provides an AI-powered chat interface for land cover change, forest loss, and biodiversity risk monitoring, backed by data from Global Forest Watch and Land & Carbon Lab.

## Directory Layout

```
/mnt/e/agentdev/projects/project-zeno-next/
├── app/                          # Next.js App Router root
│   ├── (home)/                   # Home route group
│   ├── app/                      # Nested app routes
│   │   ├── (chat)/               # Chat route group
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx
│   │   │   └── threads/
│   │   └── classic/              # Classic view
│   │       ├── layout.tsx
│   │       └── page.tsx
│   ├── actions/                  # Server actions
│   ├── api/                      # Next.js API routes
│   │   ├── auth/
│   │   ├── chat/
│   │   │   └── route.ts          # POST /api/chat — main chat endpoint
│   │   ├── log-map-error/
│   │   ├── proxy/
│   │   ├── shared/
│   │   │   ├── parse-stream-message.ts
│   │   │   ├── read-data-stream.ts
│   │   │   └── utils.ts
│   │   ├── test-error/
│   │   └── threads/
│   │       ├── route.ts
│   │       └── [id]/
│   │           └── route.ts      # GET /api/threads/:id
│   ├── auth/
│   ├── chart-debug/
│   ├── components/               # Shared UI components
│   │   ├── WidgetMessage.tsx     # Widget renderer (table, chart, dataset-card)
│   │   ├── ChatMessages.tsx
│   │   ├── ChatInput.tsx
│   │   ├── MessageBubble.tsx
│   │   ├── Reasoning.tsx
│   │   ├── widgets/
│   │   │   ├── TableWidget.tsx
│   │   │   ├── ChartWidget.tsx
│   │   │   ├── DatasetCardWidget.tsx
│   │   │   ├── ScrollableTableWrapper.tsx
│   │   │   └── WidgetErrorBoundary.tsx
│   │   └── ...
│   ├── config/
│   ├── constants/
│   ├── dashboard/
│   ├── hooks/
│   ├── onboarding/
│   ├── schemas/
│   │   └── api/
│   ├── sidebar.tsx
│   ├── store/                    # Zustand state management
│   │   ├── authStore.ts
│   │   ├── chatStore.ts          # Main chat store + stream message processor
│   │   ├── contextStore.ts
│   │   ├── drawAreaSlice.ts
│   │   ├── layerManagerSlice.ts
│   │   ├── mapStore.ts
│   │   ├── promptStore.ts
│   │   ├── sidebarStore.ts
│   │   ├── uploadAreaSlice.ts
│   │   └── chat-tools/           # Individual tool handlers
│   │       ├── generateInsights.ts
│   │       ├── pickAoi.ts
│   │       ├── pickDataset.ts
│   │       └── pullData.ts
│   ├── theme/
│   ├── types/
│   │   ├── chat.ts               # Core chat types including StreamMessage, ChatMessage, InsightWidget
│   │   └── map.ts
│   └── utils/
├── components/
│   └── ui/                       # Shared UI primitives (Chakra UI based)
├── middleware.ts
├── next.config.ts
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── amplify.yml                   # AWS Amplify deployment config
```

## Tech Stack

- **Framework**: Next.js 15.3.8 (App Router, Turbopack build)
- **Language**: TypeScript 5
- **UI Library**: Chakra UI v3 + Ark UI v5
- **State Management**: Zustand v5
- **Map**: MapLibre GL v5 + react-map-gl v8 + terra-draw v1
- **Icons**: Phosphor Icons
- **Charts**: Recharts v3 + Chakra Charts
- **Geospatial**: Turf.js (area, bbox, center, helpers, union)
- **HTTP/Streaming**: Native fetch + custom `readDataStream` utility
- **Auth**: JWT Decode + cookie-based session
- **Other**: date-fns, framer-motion, uuid, zod, react-query, react-markdown, jszip, json5
- **Package Manager**: pnpm v10.14.0

## Build & Deployment

- **Dev**: `next dev` (Turbopack)
- **Build**: `next build --turbopack`
- **Deployment**: AWS Amplify (`amplify.yml` present at project root)
- **Linting**: ESLint 9 with `eslint-config-next`

## Key Entry Points & Main Modules

### Chat Flow Architecture

The chat UI uses a streaming data pipeline:

1. **User sends message** → `useChatStore.sendMessage()` in `/mnt/e/agentdev/projects/project-zeno-next/app/store/chatStore.ts`
2. **Frontend → Next.js API** → `POST /api/chat` in `/mnt/e/agentdev/projects/project-zeno-next/app/api/chat/route.ts`
3. **Next.js API → Backend** → Proxies to external Zeno API (config in `/mnt/e/agentdev/projects/project-zeno-next/app/config/api.ts`)
4. **Backend streams LangChain updates** → Next.js parses via `parseStreamMessage()` in `/mnt/e/agentdev/projects/project-zeno-next/app/api/shared/parse-stream-message.ts`
5. **Simplified StreamMessage emitted** → Read by `readDataStream()` utility
6. **`processStreamMessage()`** in `chatStore.ts` (lines 79–179) dispatches each message type
7. **Tool handlers** in `app/store/chat-tools/` handle specific tool responses
8. **`addMessage()`** appends to chat state → rendered by `ChatMessages.tsx`

### Stream Message Processing (chatStore.ts lines 141–178)

The `processStreamMessage()` function handles:
- `type === "other" && name === "trace"`: attaches trace ID to assistant message
- `type === "error"`: shows error message
- `type === "text"`: adds assistant message
- `type === "tool"`: dispatches to specific tool handler:
  - `name === "generate_insights"` → `generateInsightsTool()`
  - `name === "pick_aoi"` → `pickAoiTool()`
  - `name === "pick_dataset"` → `pickDatasetTool()`
  - `name === "pull_data"` → `pullDataTool()`

All tool dispatches are **non-blocking** (`void Promise.resolve().then(...)`).

## Core Types (app/types/chat.ts)

### StreamMessage
```typescript
export interface StreamMessage {
  type: "text" | "tool" | "other" | "error" | "human";
  text?: string;
  tool?: Record<string, unknown>;
  name?: string;
  content?: string;
  dataset?: object;
  aoi?: object;
  aoi_selection?: AOISelection;
  insights?: object[];
  charts_data?: object[];
  codeact_parts?: CodeActPart[];
  source_urls?: string[];
  insight_count?: number;
  timestamp: string;
  start_date?: string;
  end_date?: string;
  trace_id?: string;
}
```

Note: `StreamMessage` does NOT currently include a `gfw_pro_csv` field. This must be added for the new feature.

### ChatMessage
```typescript
export interface ChatMessage {
  id: string;
  type: "user" | "assistant" | "system" | "widget" | "error";
  message: string;
  timestamp: string;
  widgets?: InsightWidget[];
  context?: ContextItem[];
  traceId?: string;
  toolSteps?: ToolStepData[];
  reasoningDuration?: number;
}
```

### InsightWidget
```typescript
export interface InsightWidget {
  type: "line" | "bar" | "table" | "dataset-card" | "pie" | "stacked-bar" | "grouped-bar" | "area" | "scatter";
  title: string;
  description: string;
  data: unknown;
  xAxis: string;
  yAxis: string;
  datasetName?: string;
  generation?: InsightGeneration;
}
```

## Widget Rendering Architecture

`/mnt/e/agentdev/projects/project-zeno-next/app/components/WidgetMessage.tsx` is the central widget renderer for `type === "widget"` messages.

- **Table widget** (`widget.type === "table"`): Renders `TableWidget` component (lines 185–196)
- **Download CSV** (`handleDownloadCsv`, lines 52–80): Converts `widget.data` (array of row objects) to CSV. Filename derived from `widget.title` (replaces non-alphanumeric chars with `_`)
- **WidgetErrorBoundary**: Wraps all widget renders
- **ScrollableTableWrapper**: Wraps table widgets

`TableWidget` in `/mnt/e/agentdev/projects/project-zeno-next/app/components/widgets/TableWidget.tsx`:
- Accepts `data: Record<string, string | number | boolean>[]`
- Derives column headers from `Object.keys(data[0])`
- Supports sorting and pagination (PAGE_SIZE = 10)

## Data Layer / State Management

All state is in Zustand stores in `/mnt/e/agentdev/projects/project-zeno-next/app/store/`:
- **chatStore.ts**: Messages, loading state, thread management, stream processing
- **contextStore.ts**: AOI, date range, dataset context items
- **mapStore.ts**: Map instance, layers, fly-to
- **authStore.ts**: Auth tokens and usage tracking
- **sidebarStore.ts**: Thread list
- **layerManagerSlice.ts**: GeoJSON layer registry
- **drawAreaSlice.ts**: Drawing tool state
- **uploadAreaSlice.ts**: File upload state

No database — this is a pure frontend application; backend state is held on the server (Zeno API).

## Chat Tool Handler Pattern

Each tool handler in `app/store/chat-tools/` follows this signature:
```typescript
export async function toolNameTool(
  streamMessage: StreamMessage,
  addMessage: (message: Omit<ChatMessage, "id">) => void,
  // Optional additional args
): Promise<void>
```

The `generateInsights.ts` tool is the closest analog to the proposed `gfwProAnalysis.ts`:
- Receives `streamMessage` with tool data
- Creates `InsightWidget[]`
- Calls `addMessage({ type: "widget", message: "...", widgets, timestamp })`

## API Proxy Layer

`/mnt/e/agentdev/projects/project-zeno-next/app/api/chat/route.ts`:
- Receives frontend POST
- Proxies to external Zeno backend
- Parses raw LangChain stream messages via `parseStreamMessage()`
- Re-emits simplified `StreamMessage` objects as newline-delimited JSON

The `parseStreamMessage()` function in `app/api/shared/parse-stream-message.ts` maps:
- `tool` type messages → `{ type: "tool", name, content, dataset, insights, charts_data, ... }`
- Currently does NOT forward `gfw_pro_csv` — this field must be added to `LangChainUpdate` and the tool message parsing branch.

## Stream Message Contract Gap

The backend `gfw_pro_analysis` tool sends:
```typescript
{
  type: "tool",
  name: "gfw_pro_analysis",
  gfw_pro_csv: string
}
```

This `gfw_pro_csv` field is not in the current `StreamMessage` interface (`app/types/chat.ts`) nor forwarded in `parse-stream-message.ts`. Both need updating to propagate this field from backend to the frontend tool handler.

## Context Access for AOI Name

The AOI name for widget title construction is available via `useContextStore.getState()`:
- `contextStore.context` contains `ContextItem[]`
- Area context has `contextType === "area"`, `aoiSelection?.name` or `aoiData?.name`
- The `sendMessage()` in `chatStore.ts` constructs `ui_context.aoi_selected.aoi_name` from `areaContext.aoiSelection?.name ?? aoi.name`

Alternatively, the backend `gfw_pro_analysis` stream message may include the AOI name directly within the tool payload. The PROMPT.md spec notes "aoi name available via existing state/context."
