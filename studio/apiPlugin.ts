/**
 * reels-studio — Vite dev/preview API plugin (v3)
 *
 * Serves the local AI generation endpoints alongside the Studio UI:
 *   GET  /api/providers        → boolean key flags ONLY (never key values)
 *   POST /api/generate-script  → { topic, template, provider? } → ReelScript
 *   POST /api/export-roblox    → { script } → Roblox Studio Luau + MCP prompt
 *
 * Works with `npm run studio` (dev) and `npm run preview:studio` (preview).
 * Keys are read on the server from process.env / repo-root .env and are
 * never exposed to the client bundle.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import {
  generateScript,
  getProviderStatus,
  loadDotEnv,
  ScriptGenerationError,
} from "../src/core/scriptGenerator.ts";
import { GENERATOR_TEMPLATES } from "../src/core/promptBuilder.ts";
import { validateReelScript } from "../src/core/schema.ts";
import { exportRobloxPackage } from "../src/core/robloxExporter.ts";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new ScriptGenerationError("요청 본문이 너무 큽니다 (64KB 제한).", 413, "body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", (error) => reject(error));
  });
}

async function handleApi(req: IncomingMessage, res: ServerResponse, pathname: string, method: string): Promise<boolean> {
  if (!pathname.startsWith("/api/")) return false;

  if (pathname === "/api/providers" && method === "GET") {
    const status = getProviderStatus();
    sendJson(res, 200, {
      ok: true,
      providers: {
        openai: status.openai,
        anthropic: status.anthropic,
        gemini: status.gemini,
      },
      active: status.active,
      activeLabel: status.activeLabel,
      labels: status.labels,
      models: status.models,
      templates: GENERATOR_TEMPLATES,
    });
    return true;
  }

  if (pathname === "/api/generate-script") {
    if (method !== "POST") {
      sendJson(res, 405, { ok: false, error: "POST만 지원합니다." });
      return true;
    }
    try {
      const raw = await readBody(req);
      let payload: unknown = {};
      try {
        payload = raw.trim().length > 0 ? JSON.parse(raw) : {};
      } catch {
        sendJson(res, 400, { ok: false, error: "JSON 요청 본문을 파싱하지 못했습니다." });
        return true;
      }
      if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        sendJson(res, 400, { ok: false, error: "요청 본문은 JSON 객체여야 합니다." });
        return true;
      }
      const record = payload as Record<string, unknown>;
      const result = await generateScript({
        topic: typeof record.topic === "string" ? record.topic : "",
        template: typeof record.template === "string" ? record.template : undefined,
        provider: typeof record.provider === "string" ? record.provider : undefined,
      });
      sendJson(res, 200, {
        ok: true,
        mode: result.mode,
        provider: result.provider,
        model: result.model,
        script: result.script,
        warnings: result.warnings,
        claudePrompt: result.claudePrompt,
        note: result.note,
      });
    } catch (error) {
      if (error instanceof ScriptGenerationError) {
        sendJson(res, error.status, {
          ok: false,
          error: error.message,
          code: error.code,
          errors: error.errors,
        });
      } else {
        const message = error instanceof Error ? error.message : String(error);
        sendJson(res, 500, { ok: false, error: `스크립트 생성 중 오류: ${message}` });
      }
    }
    return true;
  }

  if (pathname === "/api/export-roblox") {
    if (method !== "POST") {
      sendJson(res, 405, { ok: false, error: "POST만 지원합니다." });
      return true;
    }
    try {
      const raw = await readBody(req);
      let payload: unknown = {};
      try {
        payload = raw.trim().length > 0 ? JSON.parse(raw) : {};
      } catch {
        sendJson(res, 400, { ok: false, error: "JSON 요청 본문을 파싱하지 못했습니다." });
        return true;
      }
      const record = (typeof payload === "object" && payload !== null ? payload : {}) as Record<string, unknown>;
      const validation = validateReelScript(record.script);
      if (!validation.ok || !validation.value) {
        sendJson(res, 400, {
          ok: false,
          error: "스크립트가 스키마 검증을 통과하지 못했습니다.",
          errors: validation.errors,
        });
        return true;
      }
      const exported = exportRobloxPackage(validation.value);
      sendJson(res, 200, { ok: true, ...exported });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, 500, { ok: false, error: `로블록스 내보내기 중 오류: ${message}` });
    }
    return true;
  }

  sendJson(res, 404, { ok: false, error: `알 수 없는 API 경로입니다: ${pathname}` });
  return true;
}

function attachMiddleware(middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void }): void {
  middlewares.use((req, res, next) => {
    const method = (req.method ?? "GET").toUpperCase();
    let pathname = "";
    try {
      pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    } catch {
      next();
      return;
    }
    if (!pathname.startsWith("/api/")) {
      next();
      return;
    }
    void handleApi(req, res, pathname, method).catch((error) => {
      if (!res.headersSent) {
        const message = error instanceof Error ? error.message : String(error);
        sendJson(res, 500, { ok: false, error: message });
      }
    });
  });
}

export function reelsStudioApiPlugin(): Plugin {
  return {
    name: "reels-studio-ai-api",
    configureServer(server) {
      const loaded = loadDotEnv(REPO_ROOT);
      const status = getProviderStatus();
      // Only key NAMES / boolean flags are logged — never values.
      console.log(
        `[reels-studio-ai] providers → openai=${status.openai ? "on" : "off"} anthropic=${status.anthropic ? "on" : "off"} gemini=${status.gemini ? "on" : "off"} (active: ${status.active}${loaded.length ? `, .env keys: ${loaded.join(",")}` : ""})`,
      );
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      loadDotEnv(REPO_ROOT);
      attachMiddleware(server.middlewares);
    },
  };
}
