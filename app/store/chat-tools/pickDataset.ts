import {
  ChatMessage,
  StreamMessage,
  DatasetInfo,
  InsightWidget,
} from "@/app/types/chat";
import useContextStore from "../contextStore";

// GFW tile service does not support start_year > 2023
const GFW_TCL_MAX_START_YEAR = 2023;

function capTclTileUrl(url: string): string {
  if (!url.includes("umd_tree_cover_loss")) return url;
  return url.replace(/([?&]start_year=)(\d{4})/, (_, prefix, year) => {
    const capped = Math.min(parseInt(year, 10), GFW_TCL_MAX_START_YEAR);
    return `${prefix}${capped}`;
  });
}

export function pickDatasetTool(
  streamMessage: StreamMessage,
  addMessage: (message: Omit<ChatMessage, "id">) => void
) {
  const { upsertContextByType } = useContextStore.getState();
  try {
    // Check if we have dataset information with a tile_url
    const dataset = streamMessage.dataset as DatasetInfo | undefined;

    if (dataset && dataset.tile_url) {
      const tileUrl = capTclTileUrl(dataset.tile_url);

      // Create a dataset card widget for interactive tile layer adding
      const datasetWidget: InsightWidget = {
        type: "dataset-card",
        title: "Map Layer",
        description: `Click to add this layer to the map.`,
        data: { ...dataset, tile_url: tileUrl },
        xAxis: "",
        yAxis: "",
      };

      upsertContextByType({
        contextType: "layer",
        content: dataset.dataset_name,
        datasetId: dataset.dataset_id,
        tileUrl: tileUrl,
        layerName: dataset.dataset_name,
        isAiContext: true,
      });

      addMessage({
        type: "widget",
        message: "",
        widgets: [datasetWidget],
        timestamp: streamMessage.timestamp,
      });
    }
  } catch (error) {
    console.error("Error processing pick_dataset tool:", error);

    addMessage({
      type: "error",
      message: `Dataset tool executed but encountered an error: ${
        streamMessage.content || "Unknown error"
      }`,
      timestamp: streamMessage.timestamp,
    });
  }
}
