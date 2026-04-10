# Relevant Code Reconnaissance

## Feature: GFW Pro Analytical Results Stream Handler

---

## 1. Files to Be Modified

### 1.1 `app/store/chatStore.ts` (lines ~141–178: `processStreamMessage`)

The `processStreamMessage` function is where all tool stream messages are dispatched. Lines 141–178 contain the `else if (streamMessage.type === "tool")` block. A new case must be added here.

Current pattern (lines 141–178):
```typescript
} else if (streamMessage.type === "tool") {
  if (streamMessage.name) {
    addToolStep(streamMessage);
  }
  if (streamMessage.name === "generate_insights" && streamMessage.insights) {
    void Promise.resolve().then(() => generateInsightsTool(streamMessage, addMessage));
    return;
  } else if (streamMessage.name === "pick_aoi" && (streamMessage.aoi_selection || streamMessage.aoi)) {
    void Promise.resolve().then(() => pickAoiTool(streamMessage, addMessage));
    return;
  } else if (streamMessage.name === "pick_dataset") {
    void Promise.resolve().then(() => pickDatasetTool(streamMessage, addMessage));
    return;
  } else if (streamMessage.name === "pull_data") {
    void Promise.resolve().then(() => pullDataTool(streamMessage, addMessage));
    return;
  }
}
```

New case to insert after `pull_data`:
```typescript
else if (streamMessage.name === "gfw_pro_analysis") {
  void Promise.resolve().then(() => gfwProAnalysisTool(streamMessage, addMessage));
  return;
}
```

Also requires adding the import at the top of the file (lines 16–19):
```typescript
import { gfwProAnalysisTool } from "./chat-tools/gfwProAnalysis";
```

---

## 2. New File to Create

### 2.1 `app/store/chat-tools/gfwProAnalysis.ts`

This is the new stream handler. It should follow the pattern of `generateInsights.ts`.

Closest existing pattern (`generateInsights.ts`, lines 1–58):
```typescript
import { ChatMessage, StreamMessage, InsightWidget } from "@/app/types/chat";

export function generateInsightsTool(
  streamMessage: StreamMessage,
  addMessage: (message: Omit<ChatMessage, "id">) => void
) {
  try {
    // ... parse streamMessage.charts_data and call addMessage({ type: "widget", ... })
  } catch (error) {
    addMessage({ type: "error", ... });
  }
}
```

The new file should:
1. Import `ChatMessage`, `StreamMessage`, `InsightWidget` from `@/app/types/chat`
2. Parse `streamMessage.gfw_pro_csv` — a CSV string into `Record<string, string>[]`
3. Extract AOI name from `streamMessage` (see §3.2 below)
4. Call `addMessage({ type: "widget", message: "", widgets: [tableWidget], timestamp: ... })`

---

## 3. Types and Interfaces

### 3.1 `StreamMessage` type (`app/types/chat.ts`, lines 103–121)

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

**NOTE**: `gfw_pro_csv` is NOT currently in the `StreamMessage` type. It must be added:
```typescript
gfw_pro_csv?: string;  // CSV string from gfw_pro_analysis tool
```

### 3.2 AOI Name from Context

The AOI name is not on the `StreamMessage` directly for this tool. It must be retrieved from `useContextStore`:
```typescript
// From contextStore.ts
const { context } = useContextStore.getState();
const areaContext = context.find(c => c.contextType === "area");
const aoiName = areaContext ? String(areaContext.content) : "Unknown";
```

The `upsertContextByType` in `pickAoi.ts` sets `content: selectionName` for area context (line 133).

### 3.3 `InsightWidget` type (`app/types/chat.ts`, lines 30–48)

```typescript
export interface InsightWidget {
  type:
    | "line"
    | "bar"
    | "table"
    | "dataset-card"
    | "pie"
    | "stacked-bar"
    | "grouped-bar"
    | "area"
    | "scatter";
  title: string;
  description: string;
  data: unknown;
  xAxis: string;
  yAxis: string;
  datasetName?: string;
  generation?: InsightGeneration;
}
```

The `type: "table"` variant is what the new widget should use. `data` should be `Record<string, string | number>[]` (array of row objects).

### 3.4 `ChatMessage` type (`app/types/chat.ts`, lines 17–27)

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

Widget messages use `type: "widget"` and `widgets: InsightWidget[]`.

---

## 4. Existing Widget Infrastructure (No Changes Needed)

### 4.1 `WidgetMessage.tsx` (lines 52–80: `handleDownloadCsv`)

The download button is already wired for all `table` and chart type widgets:
```typescript
const handleDownloadCsv = () => {
  const data = widget.data;
  if (!Array.isArray(data) || data.length === 0) return;
  const rows = data as Record<string, unknown>[];
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(","),
    ...rows.map((row) =>
      headers.map((h) => {
        const val = row[h];
        const str = val === null || val === undefined ? "" : String(val);
        return str.includes(",") || str.includes('"') || str.includes("\n")
          ? `"${str.replace(/"/g, '""')}"`
          : str;
      }).join(","),
    ),
  ];
  const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(widget.title || "data").replace(/[^a-z0-9]/gi, "_")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};
```

Download filename is auto-generated: `widget.title.replace(/[^a-z0-9]/gi, "_") + ".csv"`.

Given title `"GFW Pro Analysis — Amazon"`, the filename becomes `GFW_Pro_Analysis___Amazon_.csv`.

### 4.2 `WidgetMessage.tsx` (lines 185–196: table rendering)

Table is rendered when `widget.type === "table"`:
```typescript
{widget.type === "table" && (
  <WidgetErrorBoundary fallbackTitle="Unable to render table">
    <ScrollableTableWrapper>
      <TableWidget
        data={widget.data as Record<string, string | number | boolean>[]}
        caption={widget.title}
      />
    </ScrollableTableWrapper>
  </WidgetErrorBoundary>
)}
```

Download button also renders for `table` type (lines 198–229):
```typescript
{(isChartType || widget.type === "table") && hasData && (
  <Flex justify="flex-start" gap={2} ...>
    ...
    <Button ... onClick={handleDownloadCsv}>
      <DownloadSimpleIcon size={14} />
      Download CSV
    </Button>
  </Flex>
)}
```

### 4.3 `TableWidget.tsx` (`app/components/widgets/TableWidget.tsx`)

Accepts `data: Record<string, string | number | boolean>[]`. Renders sortable column headers using `Object.keys(data[0])`. Uses `toSentenceCase(key)` for display names. Paginates at 10 rows.

### 4.4 `WidgetIcons` in `ChatPanelHeader.tsx` (line 31)

The `"table"` icon is already registered:
```typescript
export const WidgetIcons = {
  "table": <ListNumbersIcon />,
  // ...
}
```

---

## 5. Integration Points

### 5.1 `ChatMessages.tsx` — how widgets are rendered

Messages with `type: "widget"` are rendered via `WidgetMessage`:
```typescript
// Expected pattern in ChatMessages.tsx
message.widgets?.map((w) => <WidgetMessage key={w.title} widget={w} />)
```

### 5.2 `addMessage` signature (chatStore.ts, lines 37–41)

```typescript
addMessage: (
  message: Omit<ChatMessage, "id" | "timestamp"> & { timestamp?: string }
) => void;
```

The `id` field is auto-generated in the store. `timestamp` is optional (defaults to `new Date().toISOString()`).

---

## 6. CSV Parsing Pattern

No external CSV library is used. The pattern for CSV parsing should use basic string operations:

```typescript
function parseCsv(csv: string): Record<string, string>[] {
  const lines = csv.trim().split("\n");
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map(h => h.trim());
  return lines.slice(1).map(line => {
    const values = line.split(",").map(v => v.trim());
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}
```

Expected CSV columns per PROMPT.md:
```
name, total_area, sbtn_area, sbtn_loss_area, jrc_area, jrc_loss_area,
indig_area, alert_area, sbtn_alert_area, jrc_alert_area
```

The numeric columns (`*_area`) should ideally be cast to `number`:
```typescript
const numericKeys = ["total_area", "sbtn_area", "sbtn_loss_area", "jrc_area",
  "jrc_loss_area", "indig_area", "alert_area", "sbtn_alert_area", "jrc_alert_area"];
```

---

## 7. Existing Chat Tool Files (for reference)

| File | Tool name | Pattern |
|------|-----------|---------|
| `app/store/chat-tools/generateInsights.ts` | `generate_insights` | Parses `charts_data`, calls `addMessage({ type: "widget", widgets })` |
| `app/store/chat-tools/pickAoi.ts` | `pick_aoi` | Async, side-effects on mapStore and contextStore |
| `app/store/chat-tools/pickDataset.ts` | `pick_dataset` | Creates dataset-card widget, adds to context |
| `app/store/chat-tools/pullData.ts` | `pull_data` | No-op (reasoning only) |

---

## 8. Summary: Minimal Change Set

| File | Change |
|------|--------|
| `app/types/chat.ts` | Add `gfw_pro_csv?: string` to `StreamMessage` interface |
| `app/store/chatStore.ts` | Add `gfw_pro_analysis` case in `processStreamMessage` + import |
| `app/store/chat-tools/gfwProAnalysis.ts` | **NEW** — parse CSV, call `addMessage` with table widget |

No changes to `WidgetMessage.tsx`, `TableWidget.tsx`, or `ChatPanelHeader.tsx`.
