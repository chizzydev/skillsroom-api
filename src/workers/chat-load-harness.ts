import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { createDevAccessToken } from "../services/devAuthTokenService.js";

type Metric = { label: string; ms: number; ok: boolean; status?: number; error?: string };
type LoadUser = { id: string; email: string; role: "player" | "owner" | "moderator"; token: string };

const apiBaseUrl = (process.env.CHAT_LOAD_API_BASE_URL ?? "http://localhost:4100").replace(/\/$/, "");
const channelSlug = process.env.CHAT_LOAD_CHANNEL_SLUG ?? "chat_load_lab";
const userCount = Number(process.env.CHAT_LOAD_USERS ?? 20);
const durationMs = Number(process.env.CHAT_LOAD_DURATION_MS ?? 30_000);
const concurrency = Number(process.env.CHAT_LOAD_CONCURRENCY ?? 8);
const sseClients = Number(process.env.CHAT_LOAD_SSE_CLIENTS ?? 4);
const reportDir = process.env.CHAT_LOAD_REPORT_DIR ?? path.join(process.cwd(), "docs", "load-tests");
const requestTimeoutMs = Number(process.env.CHAT_LOAD_REQUEST_TIMEOUT_MS ?? 10_000);
const sendEvery = Number(process.env.CHAT_LOAD_SEND_EVERY ?? 12);
const reactionEvery = Number(process.env.CHAT_LOAD_REACTION_EVERY ?? 5);
const typingEvery = Number(process.env.CHAT_LOAD_TYPING_EVERY ?? 9);

function userId(index: number) {
  return `chat-load-user-${String(index).padStart(3, "0")}`;
}

function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[index]!.toFixed(2));
}

function summarize(label: string, metrics: Metric[]) {
  const scoped = metrics.filter((metric) => metric.label === label);
  const ok = scoped.filter((metric) => metric.ok);
  const failed = scoped.length - ok.length;
  const values = ok.map((metric) => metric.ms);
  return {
    label,
    count: scoped.length,
    ok: ok.length,
    failed,
    p50_ms: percentile(values, 50),
    p95_ms: percentile(values, 95),
    p99_ms: percentile(values, 99),
    max_ms: values.length ? Number(Math.max(...values).toFixed(2)) : null
  };
}

async function apiRequest<T>(user: LoadUser, method: string, pathname: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(`${apiBaseUrl}${pathname}`, {
      method,
      headers: {
        authorization: `Bearer ${user.token}`,
        "content-type": "application/json",
        "user-agent": "skillsroom-chat-load-harness/1.0"
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text) parsed = JSON.parse(text);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 240)}`);
    return parsed as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function timed<T>(metrics: Metric[], label: string, task: () => Promise<T>) {
  const started = performance.now();
  try {
    const result = await task();
    metrics.push({ label, ok: true, ms: performance.now() - started });
    return result;
  } catch (error) {
    metrics.push({ label, ok: false, ms: performance.now() - started, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

function createUsers() {
  return Array.from({ length: userCount }, (_, index): LoadUser => {
    const ordinal = index + 1;
    const role = ordinal === 1 ? "owner" : ordinal <= 4 ? "moderator" : "player";
    const id = userId(ordinal);
    return {
      id,
      email: `chat-load-${ordinal}@skillsroom.local`,
      role,
      token: createDevAccessToken({ id, email: `chat-load-${ordinal}@skillsroom.local`, role, ttlSeconds: 60 * 60 })
    };
  });
}

async function openSse(user: LoadUser, metrics: Metric[], signal: AbortSignal) {
  const started = performance.now();
  let events = 0;
  try {
    const response = await fetch(`${apiBaseUrl}/community/realtime/stream?limit=100`, {
      headers: { authorization: `Bearer ${user.token}`, accept: "text/event-stream" },
      signal
    });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const text = decoder.decode(chunk.value, { stream: true });
      events += (text.match(/^event: realtime-event/gm) ?? []).length;
    }
  } catch (error) {
    if (!signal.aborted) metrics.push({ label: "sse_stream", ok: false, ms: performance.now() - started, error: error instanceof Error ? error.message : String(error) });
    return;
  }
  metrics.push({ label: "sse_stream", ok: true, ms: performance.now() - started, status: events });
}

async function warmup(users: LoadUser[], metrics: Metric[]) {
  const first = users[0]!;
  await timed(metrics, "health", () => fetch(`${apiBaseUrl}/health`).then(async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }));
  await timed(metrics, "channels", () => apiRequest(first, "GET", "/community/channels"));
  const messages = await timed<{ data?: { messages?: Array<{ id: string }> } }>(metrics, "messages_list", () =>
    apiRequest(first, "GET", `/community/channels/${channelSlug}/messages?limit=80`)
  );
  return messages?.data?.messages?.map((message) => message.id) ?? [];
}

async function worker(workerIndex: number, users: LoadUser[], metrics: Metric[], stopAt: number, messageIds: string[]) {
  let iteration = 0;
  while (Date.now() < stopAt) {
    const user = users[(workerIndex + iteration) % users.length]!;
    const action = iteration % 10;
    if (action <= 2) {
      await timed(metrics, "messages_list", () => apiRequest(user, "GET", `/community/channels/${channelSlug}/messages?limit=80&view=list`));
    } else if (action <= 4) {
      await timed(metrics, "channels", () => apiRequest(user, "GET", "/community/channels"));
    } else if (action === 5) {
      await timed(metrics, "search", () => apiRequest(user, "GET", `/community/channels/${channelSlug}/messages/search?q=Skillsroom&limit=30`));
    } else if (action === 6) {
      await timed(metrics, "presence", () => apiRequest(user, "GET", `/community/channels/${channelSlug}/presence`));
    } else if (action === 7 && messageIds.length) {
      const messageId = messageIds[(workerIndex + iteration) % messageIds.length]!;
      await timed(metrics, "reaction", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/messages/${messageId}/reactions`, { reaction: "gg" }));
    } else if (action === 8) {
      await timed(metrics, "typing", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/typing`, { is_typing: iteration % 2 === 0 }));
    } else {
      await timed(metrics, "send_message", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/messages`, {
        body: `Load harness message ${workerIndex}-${iteration}-${Date.now()}`,
        client_message_id: `load:${workerIndex}:${iteration}:${Date.now()}`
      }));
    }

    if (sendEvery > 0 && iteration % sendEvery === 0) {
      await timed(metrics, "send_message", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/messages`, {
        body: `Scheduled send pressure ${workerIndex}-${iteration}-${Date.now()}`,
        client_message_id: `load-extra:${workerIndex}:${iteration}:${Date.now()}`
      }));
    }
    if (reactionEvery > 0 && iteration % reactionEvery === 0 && messageIds.length) {
      const messageId = messageIds[(iteration + workerIndex * 3) % messageIds.length]!;
      await timed(metrics, "reaction", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/messages/${messageId}/reactions`, { reaction: "fire" }));
    }
    if (typingEvery > 0 && iteration % typingEvery === 0) {
      await timed(metrics, "typing", () => apiRequest(user, "POST", `/community/channels/${channelSlug}/typing`, { is_typing: true }));
    }
    iteration += 1;
  }
}

async function main() {
  if (userCount < 2) throw new Error("CHAT_LOAD_USERS must be at least 2.");
  if (durationMs < 5_000) throw new Error("CHAT_LOAD_DURATION_MS must be at least 5000.");
  const users = createUsers();
  const metrics: Metric[] = [];
  console.log(`Chat load harness: ${apiBaseUrl}, channel=${channelSlug}, users=${userCount}, concurrency=${concurrency}, sse=${sseClients}, duration=${durationMs}ms`);

  const messageIds = await warmup(users, metrics);
  if (!messageIds.length) throw new Error(`No messages returned for ${channelSlug}. Run npm run db:seed:chat-heavy first.`);

  const sseAbort = new AbortController();
  const sseTasks = users.slice(0, sseClients).map((user) => openSse(user, metrics, sseAbort.signal));
  const stopAt = Date.now() + durationMs;
  await Promise.all(Array.from({ length: concurrency }, (_, index) => worker(index, users, metrics, stopAt, messageIds)));
  sseAbort.abort();
  await Promise.allSettled(sseTasks);

  const labels = [...new Set(metrics.map((metric) => metric.label))].sort();
  const summaries = labels.map((label) => summarize(label, metrics));
  const errors = metrics.filter((metric) => !metric.ok).slice(0, 25);
  for (const summary of summaries) {
    console.log(`${summary.label.padEnd(18)} count=${String(summary.count).padStart(5)} ok=${String(summary.ok).padStart(5)} fail=${String(summary.failed).padStart(3)} p50=${String(summary.p50_ms).padStart(7)} p95=${String(summary.p95_ms).padStart(7)} p99=${String(summary.p99_ms).padStart(7)} max=${String(summary.max_ms).padStart(7)}`);
  }
  if (errors.length) console.log("Sample errors:", errors);

  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, `chat-load-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(reportPath, `${JSON.stringify({ apiBaseUrl, channelSlug, userCount, concurrency, sseClients, durationMs, summaries, errors, total_requests: metrics.length }, null, 2)}\n`, "utf8");
  console.log(`Saved chat load report: ${reportPath}`);

  const failed = metrics.filter((metric) => !metric.ok).length;
  if (failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
