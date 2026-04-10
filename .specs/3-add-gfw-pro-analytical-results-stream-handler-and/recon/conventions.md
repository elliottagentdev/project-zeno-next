# Conventions & Constraints

## Project Overview

- **Framework**: Next.js 15.3.8 (App Router)
- **Language**: TypeScript 5 (strict mode)
- **Package Manager**: pnpm 10.14.0 (`pnpm-lock.yaml` present, `--frozen-lockfile` used in CI)
- **Runtime**: React 19

---

## Coding Style & Naming Conventions

### TypeScript
- **Strict mode enabled** (`"strict": true` in `/mnt/e/agentdev/projects/project-zeno-next/tsconfig.json`)
- Target: `ES2017`, module resolution: `bundler`
- Path alias `@/*` maps to project root (e.g., `import { ... } from "@/app/types/chat"`)
- `isolatedModules: true` — no const enums, no namespace imports

### File & Export Naming
- **React components**: PascalCase filenames, default exports (e.g., `WidgetMessage.tsx`, `TableWidget.tsx`, `MessageBubble.tsx`)
- **Stores**: camelCase with `use` prefix + `Store` suffix, default exports (e.g., `chatStore.ts` → `export default useChatStore`, `contextStore.ts` → `export default useContextStore`)
- **Tool handlers**: camelCase filename matching the tool name (e.g., `pickAoi.ts`, `generateInsights.ts`, `pullData.ts`, `pickDataset.ts`)
- **Tool handler functions**: camelCase with `Tool` suffix (e.g., `pickAoiTool`, `generateInsightsTool`, `pullDataTool`, `pickDatasetTool`)
- **Hooks**: camelCase with `use` prefix (e.g., `useErrorHandler.ts`, `useCustomAreasList.ts`)
- **Type files**: camelCase (e.g., `chat.ts` under `app/types/`)

### Function Signatures for Tool Handlers
All chat tool handlers follow this exact signature pattern:
```typescript
export function <toolName>Tool(
  streamMessage: StreamMessage,
  addMessage: (message: Omit<ChatMessage, "id">) => void
) {
```
Some tools are `async` (e.g., `pickAoiTool` because it fetches geometry). Others are synchronous (e.g., `generateInsightsTool`, `pickDatasetTool`). `pullDataTool` is intentionally a no-op.

### Import Order Convention
Imports follow this order (no enforced linter rule, but consistent in practice):
1. External library imports (React, Chakra, etc.)
2. Internal type imports (`@/app/types/...`)
3. Internal store imports (`../mapStore`, `../contextStore`)
4. Internal utility imports (`@/app/utils/...`)

### "use client" Directive
All interactive React components include `"use client";` at the top. Pure utility/store files do NOT have this directive.

---

## Error Handling Patterns

### Tool Handler Pattern
All tool handlers wrap their logic in `try/catch` and call `addMessage` with a typed error message on failure:
```typescript
} catch (error) {
  console.error("Error processing <tool_name>:", error);
  addMessage({
    type: "error",
    message: `<Tool> tool executed but failed to ...: ${
      error instanceof Error ? error.message : JSON.stringify(error)
    }`,
    timestamp: streamMessage.timestamp,
  });
}
```
Reference: `/mnt/e/agentdev/projects/project-zeno-next/app/store/chat-tools/pickAoi.ts` (lines 151–161) and `generateInsights.ts` (lines 47–57).

### Error Messages in Chat
Error messages are added via `addMessage({ type: "error", message: "...", timestamp: ... })`. These render as styled error bubbles with a warning icon in `MessageBubble.tsx`.

### Toast Notifications
For non-chat-inline errors (e.g., network failures, service unavailable), the codebase uses the shared error handler utilities from `/mnt/e/agentdev/projects/project-zeno-next/app/hooks/useErrorHandler.ts`:
- `showApiError(error, options?)` — for API errors
- `showServiceUnavailableError(serviceName?)` — for 5xx/service down
- `showError(error, options?)` — for generic errors

These call `toaster.create(...)` from Chakra UI's `@/app/components/ui/toaster`.

### Partial Failure Pattern (pickAoi)
When fetching multiple items in parallel and some fail, the pattern is:
1. Use `Promise.allSettled(...)` to collect results
2. Proceed with successful items
3. Add a warning `addMessage({ type: "error", ... })` listing failed items
4. Only throw (and add error message) if ALL items failed

Reference: `/mnt/e/agentdev/projects/project-zeno-next/app/store/chat-tools/pickAoi.ts` lines 65–150.

### console.error Usage
`console.error(...)` is used consistently for logging errors before calling `addMessage`. Format: `"Error processing <tool_name>:"` followed by the error object.

---

## Stream Message Processing Pattern

### Non-Blocking Tool Dispatch
In `chatStore.ts` (`processStreamMessage`, lines 141–178), tool handlers are dispatched **non-blocking** using the pattern:
```typescript
void Promise.resolve().then(() => toolHandlerFunction(streamMessage, addMessage));
return;
```
This avoids stalling the stream reader. The new `gfw_pro_analysis` tool should follow this same pattern.

### Switch-Style Dispatch
The `processStreamMessage` function uses `if/else if` chains (not a `switch` statement) to dispatch to tool handlers. Each branch checks `streamMessage.name === "<tool_name>"` and optionally a field presence guard. Example:
```typescript
else if (streamMessage.name === "pick_dataset") {
  void Promise.resolve().then(() => pickDatasetTool(streamMessage, addMessage));
  return;
}
```

---

## Widget/Message Shape

### InsightWidget Type
Defined in `/mnt/e/agentdev/projects/project-zeno-next/app/types/chat.ts`:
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

### Widget Message Shape
To add a widget to the chat, call:
```typescript
addMessage({
  type: "widget",
  message: "Charts generated",  // or empty string "" — not displayed for widget type
  widgets: [widget],
  timestamp: streamMessage.timestamp,
});
```
Reference: `generateInsights.ts` lines 40–46 and `pickDataset.ts` lines 51–56.

### Table Widget Data Shape
`TableWidget` expects `data: Record<string, string | number | boolean>[]` — an array of row objects where keys are column headers. Column headers are derived from `Object.keys(data[0])` (first row). The `toSentenceCase` utility formats them for display.

---

## CSV Download Logic

The `handleDownloadCsv` function in `WidgetMessage.tsx` (lines 52–80) regenerates CSV from `widget.data` (the parsed array of objects). It does NOT use the original CSV string. The download filename is derived from `widget.title` with non-alphanumeric characters replaced by `_`:
```typescript
a.download = `${(widget.title || "data").replace(/[^a-z0-9]/gi, "_")}.csv`;
```
So title `"GFW Pro Analysis — Amazon"` becomes `GFW_Pro_Analysis___Amazon_.csv`.

---

## Test Framework & Testing

### No Project-Level Tests Found
There are **no test files** in the project source (outside of `node_modules`). The `package.json` scripts are: `dev`, `build`, `start`, `lint`, `analyze`. There is no `test` script configured.

The project has no test runner configured (no Jest, Vitest, Playwright config files at the root level).

**Implication for new feature**: No unit tests are expected for the new `gfwProAnalysis.ts` tool handler. Testing strategy should focus on manual/integration testing via the actual chat interface.

---

## CI/CD Configuration

### AWS Amplify (`/mnt/e/agentdev/projects/project-zeno-next/amplify.yml`)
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
```
The CI pipeline runs `pnpm install --frozen-lockfile` then `pnpm run build`. There is no lint step or test step in CI.

### Quality Gates
- **TypeScript**: `pnpm run build` will fail if there are TypeScript type errors (Next.js build includes type checking)
- **ESLint**: `pnpm run lint` runs `next lint` with `next/core-web-vitals` + `next/typescript` rules
- No separate test gate configured

---

## Dependency Management

- **Package manager**: pnpm 10.14.0 (enforced via `"packageManager"` in `package.json`)
- **Lock file**: `pnpm-lock.yaml` must not be modified manually; use `pnpm add`/`pnpm install`
- **No new dependencies required** for this feature (per PROMPT.md acceptance criteria)
- Relevant existing deps: `zustand` (store), `@chakra-ui/react` (UI), `@phosphor-icons/react` (icons)

---

## Existing Abstractions to Reuse

### StreamMessage Type
`/mnt/e/agentdev/projects/project-zeno-next/app/types/chat.ts` — `StreamMessage` interface. The new `gfw_pro_csv` field must be added here:
```typescript
export interface StreamMessage {
  // ... existing fields ...
  gfw_pro_csv?: string;  // CSV string from gfw_pro_analysis tool
}
```

### Chat Tool Handler Pattern
Follow exactly the pattern in `generateInsights.ts` or `pickDataset.ts`:
- Import `ChatMessage`, `StreamMessage` from `@/app/types/chat`
- Export a named function `<name>Tool(streamMessage, addMessage)`
- Wrap in try/catch
- Call `addMessage({ type: "widget", ... })` on success
- Call `addMessage({ type: "error", ... })` on failure

### InsightWidget for Table
Reuse the `"table"` widget type — no new widget type needed. Provide `data` as an array of row objects parsed from the CSV.

### AOI Name from Context
To get the AOI name for the widget title `"GFW Pro Analysis — {aoi_name}"`, the tool can access `useContextStore.getState()` to retrieve the current `area` context. Pattern seen in `pickDataset.ts`:
```typescript
const { upsertContextByType } = useContextStore.getState();
```

### addMessage Signature
The `addMessage` function passed to tools has signature `(message: Omit<ChatMessage, "id">) => void`. The `id` is auto-generated in `chatStore.ts`'s `addMessage` action.

---

## Contributing Guidelines

### No CLAUDE.md or AGENTS.md Found
The project has no `CLAUDE.md`, `AGENTS.md`, or `CONTRIBUTING.md` files at the root or in subdirectories.

### README
`/mnt/e/agentdev/projects/project-zeno-next/README.md` exists but was generated by Next.js scaffolding (basic setup instructions only).

---

## Directory Structure for New Files

New chat tool handlers go in:
```
app/store/chat-tools/gfwProAnalysis.ts
```

The import in `chatStore.ts` follows the pattern of existing tools:
```typescript
import { gfwProAnalysisTool } from "./chat-tools/gfwProAnalysis";
```

---

## Chakra UI Patterns

The project uses Chakra UI v3 (`@chakra-ui/react ^3.31.0`). Components use the v3 API:
- `Box`, `Flex`, `Text`, `Heading`, `Button`, `Separator`, `Dialog`, `Portal`, etc. from `@chakra-ui/react`
- `useDisclosure` hook for open/close state
- No `useColorMode` — uses `next-themes` via `color-mode.tsx`

Icons come from `@phosphor-icons/react` (e.g., `DownloadSimpleIcon`, `TableIcon`).
