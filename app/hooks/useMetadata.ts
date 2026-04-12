import { useQuery } from "@tanstack/react-query";
import { API_CONFIG } from "@/app/config/api";

export interface Metadata {
  layer_id_mapping?: Record<string, string>;
  [key: string]: unknown;
}

async function fetchMetadataFn(): Promise<Metadata> {
  const res = await fetch(API_CONFIG.ENDPOINTS.METADATA);
  if (!res.ok) {
    throw new Error(`Failed to fetch metadata: ${res.status}`);
  }
  return res.json();
}

/**
 * Shared React Query hook for the /api/metadata endpoint.
 *
 * React Query deduplicates concurrent calls to the same queryKey: all
 * components that call useMetadata() on the same render cycle share a single
 * in-flight request. The result is cached for 5 minutes (staleTime), so
 * subsequent renders within that window make zero additional network requests.
 */
export function useMetadata() {
  return useQuery<Metadata>({
    queryKey: ["metadata"],
    queryFn: fetchMetadataFn,
    staleTime: 5 * 60 * 1000,
  });
}
