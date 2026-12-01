import type { TokenUsageDTO, TurnTimingDTO, TraceEventDTO } from "./contracts.js";
const fields = { input_tokens: "inputTokens", cached_input_tokens: "cachedInputTokens", cache_write_input_tokens: "cacheWriteInputTokens", output_tokens: "outputTokens", reasoning_output_tokens: "reasoningOutputTokens", total_tokens: "totalTokens" } as const;
/** 不按文本长度估token；只接受保存的非负有限计数，包括0。 */
export function tokenUsage(value: unknown): TokenUsageDTO | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Record<string, unknown>, result: TokenUsageDTO = {};
  for (const [key, target] of Object.entries(fields)) {
    const n = source[key];
    if (typeof n === "number" && Number.isFinite(n) && n >= 0) result[target as keyof TokenUsageDTO] = n;
  }
  return Object.keys(result).length ? result : undefined;
}
export function turnTiming(turnId: string, durationMs: unknown, ttftMs: unknown, outputTokens?: number): TurnTimingDTO {
  const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
  const result: TurnTimingDTO = { turnId, outputTokens };
  if (valid(durationMs)) result.durationMs = durationMs;
  if (valid(ttftMs)) result.timeToFirstTokenMs = ttftMs;
  if (result.durationMs && outputTokens !== undefined) result.averageOutputTokensPerSecond = outputTokens / (result.durationMs / 1000);
  return result;
}
/** 框选只累加明确请求；累计快照/整轮计数不能再次求和。 */
export function selectedRequestTokens(events: TraceEventDTO[]): { usage?: TokenUsageDTO; requests: number } {
  const seen = new Set<string>(); let usage: TokenUsageDTO | undefined;
  for (const event of events) {
    if (event.tokenScope !== "request" || !event.tokens) continue;
    const id = event.sessionId + ":" + event.turnId + ":" + (event.responseId || event.id);
    if (seen.has(id)) continue; seen.add(id); usage ??= {};
    for (const key of Object.values(fields)) if (event.tokens[key] !== undefined) usage[key] = (usage[key] ?? 0) + event.tokens[key]!;
  }
  return { usage, requests: seen.size };
}
export function formatTokens(value: number | undefined): string {
  if (value === undefined) return "未记录";
  return value >= 1_000_000 ? (value / 1_000_000).toFixed(2) + "M" : value >= 10_000 ? (value / 1000).toFixed(1) + "k" : value.toLocaleString("zh-CN");
}
export function percent(part: number | undefined, total: number | undefined): string {
  return part !== undefined && total !== undefined && total > 0 && part <= total ? (part / total * 100).toFixed(1) + "%" : "未记录";
}
