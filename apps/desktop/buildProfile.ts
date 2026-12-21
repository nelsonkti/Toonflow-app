export type desktopApiEnvironment = "local" | "online";

const rawApiEnvironment = process.env.XIUYING_API_ENV?.trim() || "online";
if (rawApiEnvironment !== "local" && rawApiEnvironment !== "online") {
  throw new Error("XIUYING_API_ENV 只能是 local 或 online");
}

const apiEnvironment = rawApiEnvironment as desktopApiEnvironment;
const isTestBuild = apiEnvironment === "local";

export const desktopBuildProfile = {
  apiEnvironment,
  apiOrigin: isTestBuild ? "http://127.0.0.1:3008" : "https://nexapi.ehytech.com",
  isTestBuild,
  appName: isTestBuild ? "Sotto-Test" : "Sotto",
  appIdentifier: isTestBuild ? "local.toonflow.desktop.test" : "local.toonflow.desktop",
  artifactRoot: isTestBuild ? "build/desktop/artifactsTest" : "build/desktop/artifacts",
  buildChannel: "stable" as const,
  displayName: isTestBuild ? "秀影测试版" : "秀影",
  protocolScheme: isTestBuild ? "toonflow-test" : "toonflow",
};
