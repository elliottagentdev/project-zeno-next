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
