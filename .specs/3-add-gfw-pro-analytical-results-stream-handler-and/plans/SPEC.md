# SPEC: GFW Pro Analytical Results Stream Handler

## 1. Requirements Traceability Matrix

| # | Requirement | Spec Section | Status |
|---|------------|--------------|--------|
| R1 | When backend sends `gfw_pro_analysis` stream message, a table widget appears in chat | S3.1, S3.2, S3.3, S3.4 | COVERED |
| R2 | Widget title includes the AOI name | S3.3 (gfwProAnalysisTool, AOI name retrieval) | COVERED |
| R3 | Table shows all 9 metric columns + name column (10 total) | S3.3 (parseCsv derives headers from CSV first row) | COVERED |
| R4 | Download CSV button works and downloads correct CSV file | S5.1 (existing infrastructure, no changes) | COVERED |
| R5 | Multi-AOI result shows multiple rows (one per AOI) | S3.3 (parseCsv handles all data rows) | COVERED |
| R6 | No new dependencies required | S5.1 (reuses existing widget infra, native CSV parsing) | COVERED |
| R7 | New file `app/store/chat-tools/gfwProAnalysis.ts` | S3.3 | COVERED |
| R8 | Wire into `processStreamMessage()` in chatStore.ts | S3.4 | COVERED |
| R9 | Reuse existing WidgetMessage.tsx table widget rendering | S5.1 | COVERED |
| R10 | Download filename: `GFW_Pro_Analysis___aoi_name_.csv` pattern | S3.3 (widget title drives filename via existing handleDownloadCsv) | COVERED |

**Gaps**: None. All requirements from the original issue are addressed.

---

## 2. Validation Resolution Log

| # | Finding | Resolution |
|---|---------|------------|
| V1 | Windows-style line endings (`\r\n`) in CSV would break parsing | **FIXED**: `parseCsv` now calls `.replace(/\r/g, "")` before splitting lines. See S3.3. |
| V2 | `areaContext.content` could be an object, not a string | **FIXED**: Tool handler checks `typeof areaContext.content === "string"` before using it; falls back to `"Selected Area"`. See S3.3. |
| V3 | No dispatch-level guard for `gfw_pro_csv` field (inconsistent with `generate_insights` which guards `&& streamMessage.insights`) | **FIXED**: Dispatch case now includes `&& streamMessage.gfw_pro_csv` guard for consistency. See S3.4. |
| V4 | Comma in AOI names breaks naive CSV parsing | **DEFERRED** -- Severity: MEDIUM. The backend currently sends numeric metrics and simple AOI names without commas. If this changes, replace `parseCsv` with a proper CSV parser (e.g., `papaparse`). Follow-up: monitor backend CSV output format. |
| V5 | `addMessage` type annotation mismatch (Omit<ChatMessage, "id"> vs actual Omit<ChatMessage, "id" \| "timestamp">) | **DEFERRED** -- Severity: NEGLIGIBLE. All existing tool handlers use `Omit<ChatMessage, "id">`. This is a pre-existing codebase inconsistency. The new handler follows the same convention. No functional impact since timestamp is always provided. |
| V6 | PROMPT.md says "9 metric columns" but lists 10 column names | **NOTED**: The "9 metric columns" excludes the `name` identifier column. The CSV has 10 columns total. The parser handles any number of columns dynamically. No action needed. |
| V7 | Timing of context store read (theoretical race between pick_aoi and gfw_pro_analysis) | **ACCEPTED**: Non-blocking dispatch via microtask means context is read after pick_aoi has set it. Practically zero risk. Fallback to "Selected Area" covers the edge case. |
| V8 | Step 2 (parse-stream-message.ts) is critical -- without it, gfw_pro_csv is silently dropped | **NOTED**: Implementation order explicitly marks Step 2 as highest priority. Verification step included. |

---

## 3. Implementation Plan

### Prerequisites
- Branch from `develop`
- No infrastructure or database changes required
- No new npm dependencies

### S3.1 -- Add `gfw_pro_csv` to `LangChainUpdate` interface

**File**: `app/types/chat.ts`
**Location**: `LangChainUpdate` interface (line 165)
**Change**: Add optional field after `insight_count: number;` (line 176)

```typescript
// ADD after line 176 (insight_count: number;):
gfw_pro_csv?: string;
```

**Verification**: `pnpm run build` passes (no type errors).

### S3.2 -- Add `gfw_pro_csv` to `StreamMessage` interface

**File**: `app/types/chat.ts`
**Location**: `StreamMessage` interface (line 103)
**Change**: Add optional field after `insight_count?: number;` (line 116)

```typescript
// ADD after line 116 (insight_count?: number;):
gfw_pro_csv?: string;
```

**Verification**: `pnpm run build` passes (no type errors).

### S3.3 -- Forward `gfw_pro_csv` in parse-stream-message.ts

**File**: `app/api/shared/parse-stream-message.ts`
**Location**: Tool message return block (lines 56-70)
**Change**: Add `gfw_pro_csv` to the returned object, after `aoi_selection` (line 67)

```typescript
// ADD after line 67 (aoi_selection: langChainMessage.aoi_selection || undefined,):
gfw_pro_csv: langChainMessage.gfw_pro_csv || undefined,
```

**Verification**: `pnpm run build` passes. Confirm that the `gfw_pro_csv` field appears in the tool return object.

**CRITICAL**: Without this change, the `gfw_pro_csv` field from the backend is silently dropped and the feature does not work at all.

### S3.4 -- Create tool handler

**New file**: `app/store/chat-tools/gfwProAnalysis.ts`

```typescript
import { ChatMessage, StreamMessage, InsightWidget } from "@/app/types/chat";
import useContextStore from "../contextStore";

/**
 * Parse a simple CSV string into an array of row objects.
 * Numeric-looking values are cast to numbers for proper table sorting.
 */
function parseCsv(csv: string): Record<string, string | number>[] {
  const cleaned = csv.replace(/\r/g, "");
  const lines = cleaned.trim().split("\n");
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
    const aoiName =
      areaContext && typeof areaContext.content === "string"
        ? areaContext.content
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

**Function signature**: `gfwProAnalysisTool(streamMessage: StreamMessage, addMessage: (message: Omit<ChatMessage, "id">) => void): void`

**Key design decisions**:
1. `parseCsv` is local/unexported -- specific to this tool's CSV format, no shared utility needed
2. `\r` removal handles Windows-style line endings (validation finding V1)
3. Numeric casting ensures `TableWidget` sorting works correctly (string "100" < "99" but number 100 > 99)
4. AOI name uses `typeof` check on `areaContext.content` (validation finding V2)
5. Falls back to `"Selected Area"` if no area context exists
6. Empty `xAxis`/`yAxis` -- required by `InsightWidget` interface but unused for table widgets
7. Synchronous function -- no async operations needed, matches `generateInsightsTool` pattern

**Verification**: File exists, `pnpm run build` passes.

### S3.5 -- Wire into stream processor

**File**: `app/store/chatStore.ts`

**Change 1 -- Add import** (after line 19, alongside existing tool imports):

```typescript
import { gfwProAnalysisTool } from "./chat-tools/gfwProAnalysis";
```

Insert after: `import { pullDataTool } from "./chat-tools/pullData";` (line 19)

**Change 2 -- Add dispatch case** (after the `pull_data` branch, before the closing `}` of the tool block at line 178):

```typescript
    // Handling for gfw_pro_analysis tool
    else if (
      streamMessage.name === "gfw_pro_analysis" &&
      streamMessage.gfw_pro_csv
    ) {
      void Promise.resolve().then(() =>
        gfwProAnalysisTool(streamMessage, addMessage)
      );
      return;
    }
```

Insert between line 177 (`}`) and line 178 (`}`), replacing the inner closing brace pattern so the else-if chain continues.

**Exact edit**: Replace the end of the pull_data block:

Before:
```typescript
    // Handling for pull_data tool
    else if (streamMessage.name === "pull_data") {
      void Promise.resolve().then(() =>
        pullDataTool(streamMessage, addMessage)
      );
      return;
    }
  }
```

After:
```typescript
    // Handling for pull_data tool
    else if (streamMessage.name === "pull_data") {
      void Promise.resolve().then(() =>
        pullDataTool(streamMessage, addMessage)
      );
      return;
    }
    // Handling for gfw_pro_analysis tool
    else if (
      streamMessage.name === "gfw_pro_analysis" &&
      streamMessage.gfw_pro_csv
    ) {
      void Promise.resolve().then(() =>
        gfwProAnalysisTool(streamMessage, addMessage)
      );
      return;
    }
  }
```

**Verification**: `pnpm run build` passes. `pnpm run lint` passes.

---

## 4. Files NOT Modified (Confirmed No Changes Needed)

| File | Reason |
|------|--------|
| `app/components/WidgetMessage.tsx` | Already handles `type: "table"` widgets including download CSV |
| `app/components/widgets/TableWidget.tsx` | Already renders `Record<string, string \| number \| boolean>[]` with sorting/pagination |
| `app/components/widgets/ScrollableTableWrapper.tsx` | Already wraps table widgets |
| `app/components/widgets/WidgetErrorBoundary.tsx` | Already wraps all widget renders |
| `app/components/ChatMessages.tsx` | Already renders `type: "widget"` messages |
| `app/components/ChatPanelHeader.tsx` | Already has `"table"` icon in `WidgetIcons` |

---

## 5. Data Models

### 5.1 CSV Input (from backend)

```
name,total_area,sbtn_area,sbtn_loss_area,jrc_area,jrc_loss_area,indig_area,alert_area,sbtn_alert_area,jrc_alert_area
Amazon Basin,1234567.89,234567.89,12345.67,345678.90,23456.78,456789.01,34567.89,12345.67,23456.78
```

- First row: comma-separated headers (10 columns)
- Subsequent rows: one per AOI
- `name` column: string (AOI name)
- All `*_area` columns: numeric (hectares or similar unit)

### 5.2 Parsed Widget Data

```typescript
Record<string, string | number>[]
// Example:
[
  {
    name: "Amazon Basin",
    total_area: 1234567.89,
    sbtn_area: 234567.89,
    sbtn_loss_area: 12345.67,
    jrc_area: 345678.90,
    jrc_loss_area: 23456.78,
    indig_area: 456789.01,
    alert_area: 34567.89,
    sbtn_alert_area: 12345.67,
    jrc_alert_area: 23456.78,
  }
]
```

This matches `TableWidget`'s expected `data: Record<string, string | number | boolean>[]` prop.

### 5.3 InsightWidget Shape for Table

```typescript
{
  type: "table",
  title: "GFW Pro Analysis \u2014 {aoiName}",
  description: "Deforestation and forest metrics from GFW Pro analysis",
  data: Record<string, string | number>[],
  xAxis: "",
  yAxis: "",
}
```

---

## 6. Error Handling

| Scenario | Handling | User Experience |
|----------|----------|-----------------|
| `gfw_pro_csv` field missing or not a string | Silent return with `console.error` | No widget appears; backend text message still shows |
| CSV has header row but no data rows | `addMessage({ type: "error" })` | Error bubble: "GFW Pro analysis returned no data rows." |
| CSV parsing throws (malformed data) | Caught by try/catch, `addMessage({ type: "error" })` | Error bubble with parse error details |
| No area context in context store | Falls back to `"Selected Area"` | Widget title: "GFW Pro Analysis -- Selected Area" |
| `areaContext.content` is an object not string | Falls back to `"Selected Area"` | Same as above |
| Backend tool returns error status | Handled by existing error branch in `parse-stream-message.ts` (lines 42-53) | Error message from backend displayed |
| `gfw_pro_csv` field not forwarded by API layer | Never reaches tool handler | No widget appears (prevented by S3.3) |

---

## 7. Testing Strategy

### 7.1 Test Framework Status

The project has **no test framework configured** -- no Jest, Vitest, or Playwright. The `package.json` scripts are: `dev`, `build`, `start`, `lint`, `analyze`. CI (`amplify.yml`) only runs `pnpm run build`.

### 7.2 Automated Quality Gates

```bash
# Type checking (primary automated gate)
pnpm run build

# Lint checking
pnpm run lint
```

Both must pass with zero errors.

### 7.3 Manual Testing Checklist

**Setup**: Run the app locally with `pnpm run dev`. Ensure a backend Zeno API is available that supports the `gfw_pro_analysis` tool.

| # | Test | Steps | Expected Result |
|---|------|-------|-----------------|
| T1 | Happy path -- single AOI | 1. Select an AOI in chat. 2. Trigger GFW Pro analysis. | Table widget appears with 10 columns, 1 data row. Widget title shows AOI name. |
| T2 | Happy path -- multi-AOI | 1. Select multiple AOIs. 2. Trigger GFW Pro analysis. | Table widget shows multiple rows (one per AOI). Pagination appears if >10 rows. |
| T3 | Download CSV | 1. Complete T1 or T2. 2. Click "Download CSV" button. | CSV file downloads. Filename matches `GFW_Pro_Analysis___<aoi_name>_.csv`. Content matches table data. |
| T4 | Table sorting | 1. Complete T1/T2. 2. Click a numeric column header. | Rows sort correctly by numeric value (not string). |
| T5 | No AOI context | 1. Clear context. 2. Simulate `gfw_pro_analysis` stream message. | Widget title shows "GFW Pro Analysis -- Selected Area". |
| T6 | Empty CSV | 1. Simulate message with `gfw_pro_csv: ""`. | Error bubble: "GFW Pro analysis returned no data rows." |
| T7 | Header-only CSV | 1. Simulate message with CSV containing only header row. | Error bubble: "GFW Pro analysis returned no data rows." |
| T8 | Missing gfw_pro_csv field | 1. Simulate `gfw_pro_analysis` message without `gfw_pro_csv`. | No widget appears. Console shows error. No crash. |
| T9 | Full-screen view | 1. Complete T1. 2. Click expand/fullscreen on widget. | Table renders correctly in full-screen mode. |

### 7.4 Test Fixtures

For simulating stream messages during manual testing, use this fixture data:

```typescript
// Single AOI
const singleAoiCsv = "name,total_area,sbtn_area,sbtn_loss_area,jrc_area,jrc_loss_area,indig_area,alert_area,sbtn_alert_area,jrc_alert_area\nAmazon Basin,1234567.89,234567.89,12345.67,345678.90,23456.78,456789.01,34567.89,12345.67,23456.78";

// Multi-AOI
const multiAoiCsv = "name,total_area,sbtn_area,sbtn_loss_area,jrc_area,jrc_loss_area,indig_area,alert_area,sbtn_alert_area,jrc_alert_area\nAmazon Basin,1234567.89,234567.89,12345.67,345678.90,23456.78,456789.01,34567.89,12345.67,23456.78\nCongo Basin,987654.32,187654.32,9876.54,276543.21,18765.43,365432.10,27654.32,9876.54,18765.43";

// Empty
const emptyCsv = "";

// Header only
const headerOnlyCsv = "name,total_area,sbtn_area,sbtn_loss_area,jrc_area,jrc_loss_area,indig_area,alert_area,sbtn_alert_area,jrc_alert_area";
```

---

## 8. Implementation Order and Dependencies

```
S3.1 (LangChainUpdate type)  ──┐
                                ├──> S3.3 (parse-stream-message.ts) ──┐
S3.2 (StreamMessage type)   ──┘                                       │
                                                                       ├──> S3.5 (chatStore.ts wiring)
S3.4 (gfwProAnalysis.ts)  ────────────────────────────────────────────┘
```

- S3.1 and S3.2 can be done together (same file, independent changes)
- S3.3 depends on S3.1 (LangChainUpdate must have `gfw_pro_csv` before parse-stream-message.ts can reference it)
- S3.4 depends on S3.2 (StreamMessage must have `gfw_pro_csv` before the tool handler can reference it)
- S3.5 depends on S3.4 (must import from the new file)

**Recommended execution**: Do all steps in one pass since they are in the same 4 files.

---

## 9. Risk Register

| # | Risk | Severity | Likelihood | Mitigation |
|---|------|----------|------------|------------|
| RK1 | Backend CSV contains quoted fields with embedded commas (e.g., AOI name "Sao Paulo, Brazil") | MEDIUM | LOW | Current backend sends numeric metrics + simple names. If this changes, replace `parseCsv` with `papaparse` library. |
| RK2 | `gfw_pro_csv` field silently dropped by parse-stream-message.ts if S3.3 is missed | HIGH | LOW | S3.3 is explicitly flagged as CRITICAL in the implementation plan. Build verification confirms the field flows through. |
| RK3 | AOI name not in context store when tool fires | LOW | MEDIUM | Fallback to "Selected Area". The `pick_aoi` tool sets context before `gfw_pro_analysis` in normal flow. |
| RK4 | Large CSV (hundreds of AOIs) causes slow rendering | LOW | LOW | `TableWidget` paginates at 10 rows. Parse is O(n) and runs in microtask. |
| RK5 | Backend changes column headers without frontend awareness | LOW | LOW | Frontend derives headers dynamically from `Object.keys(data[0])`. Column renames are handled automatically. |
| RK6 | Backend sends `gfw_pro_csv` as non-string type (null, number, object) | LOW | LOW | Tool handler checks `typeof csv !== "string"` and returns with console.error. |

---

## 10. Complete File Change Summary

| File | Action | Lines Changed |
|------|--------|---------------|
| `app/types/chat.ts` | MODIFY | +2 lines (add `gfw_pro_csv?: string` to both `StreamMessage` and `LangChainUpdate`) |
| `app/api/shared/parse-stream-message.ts` | MODIFY | +1 line (forward `gfw_pro_csv` in tool return block) |
| `app/store/chat-tools/gfwProAnalysis.ts` | CREATE | ~85 lines (new tool handler with CSV parser) |
| `app/store/chatStore.ts` | MODIFY | +2 lines import, +8 lines dispatch case |

**Total**: 3 files modified, 1 file created. ~98 lines added. Zero files deleted.

---

## 11. Rollback Plan

Revert the 4 file changes (or delete the 1 new file and revert 3 modifications). No data cleanup, no migration rollback, no database changes. The `gfw_pro_csv` field on `StreamMessage` and `LangChainUpdate` is optional, so removing it does not break existing functionality.
