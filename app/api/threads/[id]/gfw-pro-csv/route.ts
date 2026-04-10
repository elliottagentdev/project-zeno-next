import { NextRequest, NextResponse } from "next/server";
import { API_CONFIG } from "@/app/config/api";
import {
  getAuthToken,
  getSessionToken,
  getAPIRequestHeaders,
} from "../../../shared/utils";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let token = await getAuthToken();
  if (!token) {
    console.warn("GFW Pro CSV: No auth token, using anonymous access");
    token = await getSessionToken();
  }

  const url = `${API_CONFIG.API_BASE_URL}/threads/${id}/gfw-pro-csv`;

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(await getAPIRequestHeaders()),
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("GFW Pro CSV backend error:", response.status, errorText);
      return NextResponse.json(
        { error: "CSV not available", detail: errorText },
        { status: response.status }
      );
    }

    const csv = await response.text();
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="gfw_pro_analysis_${id}.csv"`,
      },
    });
  } catch (error) {
    console.error("GFW Pro CSV fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch CSV" },
      { status: 500 }
    );
  }
}
