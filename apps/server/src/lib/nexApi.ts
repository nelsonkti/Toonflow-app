import { getRuntimePlatform } from "./platform";
import { nexApiHeaders } from "./nexApiHeaders";

export const nexApiServerOrigin = (process.env.NEX_API_SERVER_ORIGIN?.trim()
  || (process.env.NODE_ENV === "dev" ? "http://127.0.0.1:3008" : "https://nexapi.ehytech.com")).replace(/\/+$/, "");

export const desktopPlatform = process.platform === "win32" ? "win" : process.platform === "darwin" ? "macos" : "linux";
let clientHeaders: Record<string, string>;

export function configureNexApi(version: string) {
  const desktop = getRuntimePlatform().desktop;
  clientHeaders = nexApiHeaders(desktop, version, desktop ? `${desktopPlatform}/${process.arch}/${version}` : undefined);
}

export function getNexApiHeaders(url?: URL): Record<string, string> {
  if (url && url.origin !== new URL(nexApiServerOrigin).origin) return {};
  return clientHeaders;
}

export function nexApiBrowserUrl(value: string) {
  const url = URL.parse(value);
  if (!url || !url.pathname.startsWith("/api/xiuying/")) return value;
  const headers = getNexApiHeaders(url);
  if (!headers["X-Sotto-Client"]) return value;
  url.searchParams.set("client", headers["X-Sotto-Client"]);
  url.searchParams.set("version", headers["X-Sotto-Version"]!);
  return url.href;
}
