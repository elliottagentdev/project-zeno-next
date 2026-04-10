# Implementation Plan: GFW Pro Analytical Results Stream Handler

## 1. Overview

This plan adds a frontend stream handler for the `gfw_pro_analysis` tool message from the Zeno backend. When the backend completes a GFW Pro analysis, the frontend receives a CSV string, parses it into row objects, and renders it as a table widget in the chat -- with a download CSV button that works out of the box via existing infrastructure.

**Total files changed: 4** (3 modified, 1 new)

---

## 2. Architecture

### Data Flow

```
Backend (Zeno API)
  |  streams LangChainUpdate with gfw_pro_csv field
  v
parse-stream-message.ts        -- forwards gfw_pro_csv onto StreamMessage
  |
  v
chatStore.ts processStreamMessage()  -- dispatches to gfwProAnalysisTool
  |
  v
chat-tools/gfwProAnalysis.ts  -- parses CSV, builds InsightWidget, calls addMessage
  |
  v
WidgetMessage.tsx / TableWidget.tsx  -- renders table + download button (NO changes)
```

### Design Decisions

1. **Minimal surgery**: Only 3 existing files are touched, each with a small, additive change. No refactors.
2. **No new dependencies**: CSV parsing uses simple string splitting -- the backend CSV has no quoted fields or embedded commas in values (it contains numeric metrics and AOI names without commas).
3. **Reuse existing widget infrastructure**: The `"table"` widget type, `TableWidget` component, `handleDownloadCsv`, and `WidgetErrorBoundary` all work unchanged.
4. **AOI name from context store**: The tool handler reads `useContextStore.getState()` to get the current area context name, following the pattern used by `pickDataset.ts`.

---

## 3. File Changes (in implementation order)

### Step 1: Add `gfw_pro_csv` to types

**File:** `app/types/chat.ts`

**Change 1a -- `LangChainUpdate` interface** (around line 165):

Add the field after `insight_count`:
```typescript
// In LangChainUpdate interface:
gfw_pro_csv?: string;  // CSV string from gfw_pro_analysis tool
```

**Change 1b -- `StreamMessage` interface** (around line 103):

Add the field:
```typescript
// In StreamMessage interface:
gfw_pro_csv?: string;  // CSV string from gfw_pro_analysis tool
```

**Rationale**: Both types need the field so it flows from the API layer (`parse-stream-message.ts` uses `LangChainUpdate`) through to the tool handler (which receives `StreamMessage`).

### Step 2: Forward `gfw_pro_csv` in the API layer

**File:** `app/api/shared/parse-stream-message.ts`

**Change**: In the `messageType === "tools"` branch (line 56-69), add `gfw_pro_csv` to the returned object:

```typescript
// In the tool message return block, add:
gfw_pro_csv: langChainMessage.gfw_pro_csv || undefined,
```

Insert after `aoi_selection: langChainMessage.aoi_selection || undefined,` (line 67).

**Rationale**: Without this, the `gfw_pro_csv` field from the backend is silently dropped and never reaches the frontend tool handler.

### Step 3: Create the tool handler

**New file:** `app/store/chat-tools/gfwProAnalysis.ts`

```typescript
import { ChatMessage, StreamMessage, InsightWidget } from "@/app/types/chat";
import useContextStore from "../contextStore";

/**
 * Parse a simple CSV string into an array of row objects.
 * Numeric-looking values are cast to numbers for proper table sorting.
 */
function parseCsv(csv: string): Record<string, string | number>[] {
  const lines = csv.trim().split("\n");
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim());

  return lines.slice(1).map((line) => {
    const values = line.split(",").map((v) => v.trim());
    const row: Record<string, string | number> = {};
    headers.forEach((header, i) => {
      const raw = values[i] ?? "";
      const num = Number(raw);
      row[header] = raw !== "" && !isNaN(num) ? num : raw;
    });
    return row;
  });
}

export function gfwProAnalysisTool(
  streamMessage: StreamMessage,
  addMessage: (message: Omit<ChatMessage, "id">) => void
) {
  try {
    const csv = streamMessage.gfw_pro_csv;
    if (!csv || typeof csv !== "string") {
      console.error("gfw_pro_analysis: missing or invalid gfw_pro_csv field");
      return;
    }

    const data = parseCsv(csv);
    if (data.length === 0) {
      addMessage({
        type: "error",
        message: "GFW Pro analysis returned no data rows.",
        timestamp: streamMessage.timestamp,
      });
      return;
    }

    // Get AOI name from context store
    const { context } = useContextStore.getState();
    const areaContext = context.find((c) => c.contextType === "area");
    const aoiName = areaContext
      ? String(areaContext.content)
      : "Selected Area";

    const widget: InsightWidget = {
      type: "table",
      title: `GFW Pro Analysis \u2014 ${aoiName}`,
      description: "Deforestation and forest metrics from GFW Pro analysis",
      data: data,
      xAxis: "",
      yAxis: "",
    };

    addMessage({
      type: "widget",
      message: "",
      widgets: [widget],
      timestamp: streamMessage.timestamp,
    });
  } catch (error) {
    console.error("Error processing gfw_pro_analysis:", error);

    addMessage({
      type: "error",
      message: `GFW Pro analysis tool executed but failed to parse data: ${
        error instanceof Error ? error.message : JSON.stringify(error)
      }`,
      timestamp: streamMessage.timestamp,
    });
  }
}
```

**Function signature:** `gfwProAnalysisTool(streamMessage: StreamMessage, addMessage: (message: Omit<ChatMessage, "id">) => void): void`

**Key design choices:**

1. **`parseCsv` is local, not exported** -- it is specific to this tool's CSV format. No need for a shared utility since no other tool parses CSV.
2. **Numeric casting** -- All `*_area` metric columns are cast to `number` so `TableWidget` sorting works correctly (string "100" < "99" but number 100 > 99).
3. **AOI name fallback** -- Falls back to `"Selected Area"` if no area context exists, rather than crashing.
4. **Empty `xAxis`/`yAxis`** -- Required by `InsightWidget` interface but unused for table widgets. Set to empty string.
5. **Synchronous function** -- No async operations needed (no fetch, no store mutations beyond addMessage). Matches `generateInsightsTool` pattern.

### Step 4: Wire into the stream processor

**File:** `app/store/chatStore.ts`

**Change 4a -- Add import** (around lines 16-19, alongside existing tool imports):

```typescript
import { gfwProAnalysisTool } from "./chat-tools/gfwProAnalysis";
```

**Change 4b -- Add dispatch case** in `processStreamMessage()` (after the `pull_data` branch, around line 170):

```typescript
} else if (streamMessage.name === "gfw_pro_analysis") {
  void Promise.resolve().then(() =>
    gfwProAnalysisTool(streamMessage, addMessage)
  );
  return;
}
```

**Pattern followed**: Identical to existing tool dispatch -- non-blocking via `void Promise.resolve().then(...)`, early return to prevent falling through to default handling.

---

## 4. Data Models

### CSV Input Shape (from backend)

```
name,total_area,sbtn_area,sbtn_loss_area,jrc_area,jrc_loss_area,indig_area,alert_area,sbtn_alert_area,jrc_alert_area
Amazon Basin,1234567.89,234567.89,12345.67,...
```

- First row: comma-separated headers (10 columns)
- Subsequent rows: one per AOI
- `name` column: string (AOI name)
- All `*_area` columns: numeric (hectares or similar unit)

### Parsed Widget Data Shape

```typescript
Record<string, string | number>[]
// Example:
[
  {
    name: "Amazon Basin",
    total_area: 1234567.89,
    sbtn_area: 234567.89,
    sbtn_loss_area: 12345.67,
    // ... remaining numeric columns
  }
]
```

This matches `TableWidget`'s expected `data: Record<string, string | number | boolean>[]` prop.

---

## 5. Error Handling Strategy

| Scenario | Handling | User Experience |
|----------|----------|-----------------|
| `gfw_pro_csv` field missing or not a string | Silent return with `console.error` | No widget appears; backend text message still shows |
| CSV has header row but no data rows | `addMessage({ type: "error" })` | Error bubble: "GFW Pro analysis returned no data rows." |
| CSV parsing throws (malformed data) | Caught by try/catch, `addMessage({ type: "error" })` | Error bubble with parse error details |
| No area context in context store | Falls back to `"Selected Area"` | Widget title: "GFW Pro Analysis -- Selected Area" |
| `gfw_pro_csv` field not forwarded by API layer | Never reaches tool handler | No widget appears (this is prevented by Step 2) |

**Design principle**: Fail gracefully. Never crash the stream processor. Always give the user feedback when something goes wrong.

---

## 6. What Does NOT Need to Change

These files require **zero modifications**:

| File | Why no change needed |
|------|---------------------|
| `app/components/WidgetMessage.tsx` | Already handles `type: "table"` widgets, including download CSV |
| `app/components/widgets/TableWidget.tsx` | Already renders `Record<string, string \| number \| boolean>[]` with sorting and pagination |
| `app/components/widgets/ScrollableTableWrapper.tsx` | Already wraps table widgets |
| `app/components/widgets/WidgetErrorBoundary.tsx` | Already wraps all widget renders |
| `app/components/ChatMessages.tsx` | Already renders `type: "widget"` messages |
| `app/components/ChatPanelHeader.tsx` | Already has `"table"` icon in `WidgetIcons` |

---

## 7. Testing Strategy

### No Automated Tests (project has no test framework)

The project has no Jest, Vitest, or Playwright configuration. The CI pipeline (`amplify.yml`) only runs `pnpm run build`. Therefore:

### Manual Testing Checklist

1. **Build verification**: `pnpm run build` must pass with no TypeScript errors
2. **Lint verification**: `pnpm run lint` must pass
3. **Happy path**: Trigger a GFW Pro analysis via the chat. Verify:
   - Table widget appears with correct column headers
   - Data rows display with proper numeric formatting
   - Table sorting works on numeric columns
   - Pagination works for multi-AOI results (>10 rows)
   - Widget title shows correct AOI name
4. **Download CSV**: Click the download button. Verify:
   - File downloads with expected filename pattern
   - CSV content matches the original data
5. **Error path**: Send a malformed `gfw_pro_analysis` message (empty CSV, missing field). Verify:
   - Error message appears in chat
   - No console errors or crashes
6. **Multi-AOI**: Send a CSV with multiple AOI rows. Verify all rows appear in the table.

### Type Safety Verification

The TypeScript build (`pnpm run build`) serves as the primary automated quality gate:
- Verifies `StreamMessage` fields are used correctly
- Verifies `InsightWidget` shape matches expected types
- Verifies `addMessage` is called with correct `ChatMessage` shape

---

## 8. Migration Plan

**No migration needed.** This is a purely additive feature:

- New `StreamMessage.gfw_pro_csv` field is optional (`?`) -- existing messages unaffected
- New `LangChainUpdate.gfw_pro_csv` field is optional -- existing parsing unaffected
- New tool dispatch branch is an `else if` -- existing branches unaffected
- No database, no schema, no API contract changes on the frontend side

**Rollback**: Revert the 4 file changes (or delete the 1 new file and revert 3 modifications). No data cleanup needed.

---

## 9. Risks

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| Backend CSV contains quoted fields with embedded commas | Medium | Low | The `parseCsv` function uses naive comma splitting. If the backend ever sends quoted CSV fields, parsing will break. Mitigation: The current backend output is numeric metrics + simple AOI names. If this changes, replace `parseCsv` with a proper CSV parser (e.g., `papaparse`). |
| AOI name not in context store when tool fires | Low | Medium | Falls back to `"Selected Area"`. The `pick_aoi` tool should have already set the context before `gfw_pro_analysis` fires, but race conditions are possible. |
| `gfw_pro_csv` field dropped by intermediate proxy | High | Low | The `parse-stream-message.ts` change (Step 2) explicitly forwards this field. Without it, the feature silently fails. This is the most critical change to verify. |
| Large CSV (hundreds of AOIs) causes slow rendering | Low | Low | `TableWidget` already paginates at 10 rows. Very large datasets may cause a brief parse delay but no UI freeze since parsing is in a microtask. |
| Column header names change on backend | Medium | Low | The frontend does not hardcode column names -- it derives headers from `Object.keys(data[0])`. Column renames are handled automatically. |

---

## 10. Implementation Checklist

- [ ] **Step 1**: Add `gfw_pro_csv?: string` to `LangChainUpdate` and `StreamMessage` in `app/types/chat.ts`
- [ ] **Step 2**: Forward `gfw_pro_csv` in `app/api/shared/parse-stream-message.ts`
- [ ] **Step 3**: Create `app/store/chat-tools/gfwProAnalysis.ts` with `parseCsv` and `gfwProAnalysisTool`
- [ ] **Step 4**: Add import + dispatch case in `app/store/chatStore.ts`
- [ ] **Verify**: `pnpm run build` passes
- [ ] **Verify**: `pnpm run lint` passes
- [ ] **Verify**: Manual testing per Section 7
