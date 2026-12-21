// Accept a session provider so the Supabase SDK owns refresh and token storage.
export interface SessionProvider {
  accessToken(): Promise<string | null>;
  clearSession(): Promise<void>;
}
export interface WorkspaceV1 {
  id: string;
  name: string;
  role: "owner" | "admin" | "member" | "viewer";
}
export interface PageV1<T> {
  items: T[];
  offset: number;
  limit: number;
  has_more: boolean;
}
export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  workspace?: string;
  body?: FormData | Record<string, unknown>;
  idempotencyKey?: string;
  signal?: AbortSignal;
  stream?: (text: string) => void;
}
export class V1Error extends Error {
  status: number;
  requestId?: string;
  constructor(message: string, status: number, requestId?: string) {
    super(message);
    this.status = status;
    this.requestId = requestId;
  }
}

export function createV1Client(session: SessionProvider, base = "/api/v1") {
  async function request<T>(
    path: string,
    opts: RequestOptions = {},
  ): Promise<T> {
    if (!path.startsWith("/") || path.includes(".."))
      throw Error("Invalid API path");
    const token = await session.accessToken();
    if (!token) throw new V1Error("Sign in required", 401);
    const headers = new Headers({ Authorization: "Bearer " + token });
    const method = opts.method ?? (opts.body ? "POST" : "GET");
    if (opts.workspace) headers.set("X-Workspace-ID", opts.workspace);
    if (method !== "GET")
      headers.set(
        "Idempotency-Key",
        opts.idempotencyKey ?? crypto.randomUUID(),
      );
    const body =
      opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body);
    if (typeof body === "string")
      headers.set("Content-Type", "application/json");
    const timeout = AbortSignal.timeout(
      path.endsWith("/generate") ? 170000 : 95000,
    );
    const res = await fetch(base.replace(/\/$/, "") + path, {
      method,
      body,
      headers,
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
    });
    if (!res.ok) {
      if (res.status === 401 && path !== "/auth/logout")
        await session.clearSession();
      const problem = await res.json().catch(() => null);
      throw new V1Error(
        problem?.error ?? "Request failed",
        res.status,
        problem?.request_id,
      );
    }
    if (res.status === 204) return undefined as T;
    if (opts.stream) {
      const reader = res.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader) throw Error("No response stream");
      let buffer = "",
        text = "";
      try {
        for (;;) {
          const part = await reader.read();
          buffer += part.value || "";
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line) continue;
            const packet = JSON.parse(line);
            if (packet.error) throw Error(packet.error);
            if (packet.done) return text as T;
            if (typeof packet.delta === "string") {
              text += packet.delta;
              opts.stream(text);
            }
          }
          if (part.done)
            throw Error("Response interrupted. Retry your message.");
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    }
    return res.headers.get("Content-Type")?.includes("application/json")
      ? res.json()
      : ((await res.blob()) as T);
  }
  return {
    request,
    me: () => request<{ id: string; display_name: string | null }>("/auth/me"),
    workspaces: () => request<PageV1<WorkspaceV1>>("/workspaces"),
    upload(workspace: string, file: File, key?: string) {
      const body = new FormData();
      body.set("file", file);
      return request<{ id: string; upload_status: string }>(
        "/documents/upload",
        { workspace, body, idempotencyKey: key },
      );
    },
    async logout() {
      try {
        await request<void>("/auth/logout", { method: "POST" });
      } finally {
        await session.clearSession();
      }
    },
  };
}
