type UsageEvent = "onboarding.complete" | "onboarding.skip" | "workspace.canvas" | "workspace.document";
type AgentOutcome = "success" | "failed" | "cancelled";
type CanvasSnapshot = { nodes: readonly { type?: string }[]; edgeCount: number };

// 匿名使用统计已屏蔽：不再采集数据，也不再向 api.toonflow.net 上报。
const anonymousData = {
  track(_event: UsageEvent) {},
  startAgent() {
    return (_outcome: AgentOutcome) => {};
  },
  observeCanvas(_read: () => CanvasSnapshot | undefined) {
    return () => {};
  },
};
export default anonymousData;

export function registerAnonymousData() {
  return () => {};
}
