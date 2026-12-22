export function nexApiHeaders(desktop: boolean, version: string, desktopTarget?: string): Record<string, string> {
  return {
    "X-Sotto-Client": desktop ? "xiuying-desktop" : "xiuying-web",
    "X-Sotto-Version": version,
    ...(desktopTarget ? { "X-Sotto-Desktop": desktopTarget } : {}),
  };
}
