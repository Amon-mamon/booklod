import { Platform } from "react-native";
import Constants from "expo-constants";
import { useMutation } from "@tanstack/react-query";
import { reportsApi } from "@/api/endpoints";
import type { PostReportInput, PostReportReason, ReportInput } from "@/types/booklod";
import type { ReportDraft } from "../report-rules";

/** Platform and app version, sent with every report. */
function appDetails(): Pick<ReportInput, "platform" | "appVersion"> {
  const platform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
  const appVersion = Constants.expoConfig?.version?.slice(0, 40);
  return { platform, ...(appVersion ? { appVersion } : {}) };
}

/** The report as the API wants it, with the platform and app version added. */
export function buildReport({ kind, message }: ReportDraft): ReportInput {
  return { kind, message: message.trim(), ...appDetails() };
}

/** Same, for someone else's Afterword post. */
export function buildPostReport(postId: string, reason: PostReportReason): PostReportInput {
  return { kind: "post", postId, reason, ...appDetails() };
}

export function useSendReport() {
  return useMutation({ mutationFn: (draft: ReportDraft) => reportsApi.send(buildReport(draft)) });
}

export function useSendPostReport() {
  return useMutation({
    mutationFn: ({ postId, reason }: { postId: string; reason: PostReportReason }) => reportsApi.send(buildPostReport(postId, reason)),
  });
}
