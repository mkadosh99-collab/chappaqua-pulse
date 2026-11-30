import { useQuery } from "@tanstack/react-query";

export interface CommunitySource {
  id: string;
  name: string;
  url: string;
  kind: "events" | "town" | "local" | "transit";
  status: "ok" | "unavailable";
  message: string | null;
  lastAttempt: string | null;
  lastSuccess: string | null;
  count: number;
}

export interface CommunityResponse {
  news: {
    id: string;
    title: string;
    url: string;
    section: "town" | "local";
    publishedAt: string | null;
    sourceId: string;
  }[];
  sources: CommunitySource[];
  schedule: string;
}

export interface TrainsResponse {
  status: "ok" | "unavailable";
  message: string;
  sourceUrl: string;
  updatedAt: string | null;
  departures: {
    tripId: string;
    direction: "to-gct" | "from-gct";
    departsAt: string;
    arrivesAt: string;
    origin: string;
    destination: string;
  }[];
  label: "Scheduled • not real-time";
}

// The application's default query function includes credentials and checks HTTP errors.
export function useCommunity() {
  return useQuery<CommunityResponse>({
    queryKey: ["/api/community"],
    staleTime: 60_000,
  });
}

export function useTrains() {
  return useQuery<TrainsResponse>({
    queryKey: ["/api/trains"],
    refetchInterval: 60_000,
    staleTime: 60_000,
  });
}
