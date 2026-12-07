import { Platform } from "react-native";
import Constants from "expo-constants";
import { useMutation } from "@tanstack/react-query";
import { reportsApi } from "@/api/endpoints";
import type { ReportInput } from "@/types/booklod";
import type { ReportDraft } from "../report-rules";

/** The report as the API wants it, with the platform and app version added. */
export function buildReport({ kind, message }: ReportDraft): ReportInput {
  const platform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
  const appVersion = Constants.expoConfig?.version?.slice(0, 40);
  return { kind, message: message.trim(), platform, ...(appVersion ? { appVersion } : {}) };
}

export function useSendReport() {
  return useMutation({ mutationFn: (draft: ReportDraft) => reportsApi.send(buildReport(draft)) });
}
