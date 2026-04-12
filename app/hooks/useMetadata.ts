import { useQuery } from "@tanstack/react-query";

export interface Metadata {
  layer_id_mapping: Record<string, string>;
  gadm_subtype_mapping?: Record<string, string>;
  subregion_to_subtype_mapping?: Record<string, string>;
  is_signup_open?: boolean;
}

async function fetchMetadata(): Promise<Metadata> {
  const res = await fetch("/api/proxy/metadata");
  if (!res.ok) {
    throw new Error(`Request failed: ${res.statusText}`);
  }
  return res.json();
}

export function useMetadata() {
  return useQuery<Metadata>({
    queryKey: ["metadata"],
    queryFn: fetchMetadata,
    staleTime: 5 * 60 * 1000,
  });
}
