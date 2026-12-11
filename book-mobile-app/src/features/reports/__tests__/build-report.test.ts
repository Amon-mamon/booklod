import Constants from "expo-constants";
import { buildPostReport, buildReport } from "../hooks/useReports";

jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: {} } }));
jest.mock("@/api/endpoints", () => ({ reportsApi: {} }));

const setVersion = (version?: string) => {
  (Constants.expoConfig as { version?: string }).version = version;
};

describe("buildReport", () => {
  it("trims the message and adds the platform and app version", () => {
    setVersion("1.2.3");
    // jest-expo runs as iOS.
    expect(buildReport({ kind: "idea", message: "  Add dark mode\nplease " })).toEqual({
      kind: "idea",
      message: "Add dark mode\nplease",
      platform: "ios",
      appVersion: "1.2.3",
    });
  });

  it("leaves the version out when it's unknown and keeps it within 40 characters", () => {
    setVersion(undefined);
    expect(buildReport({ kind: "bug", message: "x" })).not.toHaveProperty("appVersion");
    setVersion("1".repeat(50));
    expect(buildReport({ kind: "bug", message: "x" }).appVersion).toHaveLength(40);
  });
});

describe("buildPostReport", () => {
  it("sends the post and reason with the platform and app version", () => {
    setVersion("1.2.3");
    expect(buildPostReport("post-1", "spam")).toEqual({
      kind: "post",
      postId: "post-1",
      reason: "spam",
      platform: "ios",
      appVersion: "1.2.3",
    });
  });
});
