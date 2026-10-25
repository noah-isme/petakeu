import { useQuery } from "@tanstack/react-query";

import { apiClient } from "../api/client";

import type { ReportJob } from "../types/report";

/** Poll every 4 s while any job is still queued/processing; stop otherwise. */
export const ACTIVE_REPORT_POLL_MS = 4000;

export function reportJobsRefetchInterval(jobs: ReportJob[] | undefined): number | false {
  return jobs?.some((job) => job.status === "queued" || job.status === "processing") ? ACTIVE_REPORT_POLL_MS : false;
}

export function useReportJobs(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["report-jobs"],
    queryFn: () => apiClient.listReportJobs(),
    enabled: options.enabled ?? true,
    refetchInterval: (query) => reportJobsRefetchInterval(query.state.data)
  });
}
