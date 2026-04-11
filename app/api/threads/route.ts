import { NextResponse } from "next/server";
import { API_CONFIG } from "@/app/config/api";
import {
  getAuthToken,
  getSessionToken,
  getAPIRequestHeaders,
} from "../shared/utils";

interface Thread {
  id: string;
  name: string;
  is_public?: boolean;
  [key: string]: unknown;
}

export async function GET() {
  const t0 = Date.now();
  try {
    let token = await getAuthToken();

    if (!token) {
      console.warn("No auth token found, using anonymous access");
      token = await getSessionToken();
      // return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const tFetch = Date.now();
    const threadsController = new AbortController();
    const threadsTimeout = setTimeout(() => threadsController.abort(), 20000);
    let response: Response;
    try {
      response = await fetch(API_CONFIG.ENDPOINTS.THREADS, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(await getAPIRequestHeaders()),
        },
        signal: threadsController.signal,
      });
    } finally {
      clearTimeout(threadsTimeout);
    }
    const fetchMs = Date.now() - tFetch;

    if (!response.ok) {
      if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] threads | target=${API_CONFIG.ENDPOINTS.THREADS} | fetch: ${fetchMs}ms status=${response.status} (error) | total: ${Date.now() - t0}ms`);
      console.error(response);
      const upstreamStatus = response.status;
      const mappedStatus = upstreamStatus >= 500 ? 500 : 400;
      return NextResponse.json(
        { error: "External API error", status: upstreamStatus },
        { status: mappedStatus }
      );
    }

    const json = (await response.json()) as Thread[];
    if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] threads | target=${API_CONFIG.ENDPOINTS.THREADS} | fetch: ${fetchMs}ms status=200 count=${json.length} | total: ${Date.now() - t0}ms`);
    const threadsWithPublicFlag = json.map((thread) => ({
      ...thread,
      is_public: thread.is_public ?? false,
    }));
    return NextResponse.json(threadsWithPublicFlag, { status: 200 });
  } catch (error) {
    if (process.env.NEXT_PUBLIC_DEBUG_TIMING) console.log(`[TIMING] threads | EXCEPTION | total: ${Date.now() - t0}ms`, error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
