import type { ZodType } from "zod";

export class GroqError extends Error {
  constructor(
    readonly reason: "provider" | "timeout" | "network" | "invalid_response",
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super("Groq unavailable");
  }
}

export async function groqJson<T>(
  groqKey: string,
  system: string,
  text: string,
  schema: ZodType<T>,
  model = "openai/gpt-oss-20b",
) {
  let response: Response;
  try {
    response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + groqKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        model,
        temperature: 0,
        reasoning_effort: "low",
        max_completion_tokens: 512,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: text },
        ],
      }),
    });
  } catch (error) {
    throw new GroqError(
      error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network",
    );
  }
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const seconds = retry && /^\d+(?:\.\d+)?$/.test(retry) ? Number(retry) : null;
    const timestamp = retry && seconds === null ? Date.parse(retry) : NaN;
    const retryAfterMs =
      seconds !== null
        ? seconds * 1000
        : Number.isFinite(timestamp)
          ? Math.max(0, timestamp - Date.now())
          : undefined;
    throw new GroqError(
      "provider",
      response.status,
      Number.isFinite(retryAfterMs) ? retryAfterMs : undefined,
    );
  }
  try {
    const result = await response.json();
    return schema.parse(JSON.parse(result.choices[0].message.content));
  } catch {
    throw new GroqError("invalid_response");
  }
}
