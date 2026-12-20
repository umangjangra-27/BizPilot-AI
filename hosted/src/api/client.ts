import { QueryClient } from "@tanstack/react-query";
import type { Row, State } from "../data";
const base = (import.meta.env.VITE_API_BASE || "/api").replace(/\/$/, "");
export const queries = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (n, e) => n < 1 && (!(e instanceof ApiError) || e.status >= 500),
      staleTime: 15000,
      refetchOnWindowFocus: false,
    },
  },
});
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request(
  path: string,
  owner: string,
  data?: unknown,
  method = data ? "POST" : "GET",
  cancel?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(path === "generate" ? 100000 : 25000);
  const response = await fetch(base + "/" + path, {
    credentials: "include",
    headers: { workspace: owner, "Content-Type": "application/json" },
    signal: cancel ? AbortSignal.any([cancel, timeout]) : timeout,
    method,
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    if (response.status === 401 && location.pathname.startsWith("/app/")) {
      queries.clear();
      window.open("/signin-with-chatgpt?return_to=%2Fapp%2Foverview","_top");
    }
    throw new ApiError(
      details?.error || "The request failed. Please try again.",
      response.status,
    );
  }
  return response;
}
export async function api<T>(
  path: string,
  data?: unknown,
  method?: string,
  owner = "",
): Promise<T> {
  const response = await request(path, owner, data, method);
  return path.startsWith("files/")
    ? (response.blob() as Promise<T>)
    : response.json();
}
export const account = {
  authenticate: (mode: string, input: Record<string, string>) =>
    api<{ ok: boolean }>(mode, input),
  logout: () => api("logout", {}),
};
export const workspaceQuery = (owner: string) => ({
  queryKey: ["workspace", owner],
  queryFn: () => api<State>("state", undefined, "GET", owner),
});
export type Prompt = {
  prompt: string;
  kind: string;
  thread?: string;
  files?: string[];
  regenerate?: boolean;
};
export const records = (owner: string) => ({
  save: (row: Row) => api<{ _id: string }>("items", row, "POST", owner),
  remove: (id: string) => api("items/" + id, undefined, "DELETE", owner),
  download: (id: string) => api<Blob>("files/" + id, undefined, "GET", owner),
  importLedger: (rows: Row[]) =>
    api<{ added: number }>("import", { rows }, "POST", owner),
  batch: (rows: Row[]) => api("batch", { rows }, "POST", owner),
  generate: (data: Prompt) =>
    api<{ _id: string }>("generate", data, "POST", owner),
  billing: () => api<{ url: string }>("billing", {}, "POST", owner),
});
export async function chatStream(
  owner: string,
  input: Prompt,
  signal: AbortSignal,
  update: (s: string) => void,
) {
  const response = await request(
    "generate",
    owner,
    { ...input, stream: true },
    "POST",
    signal,
  );
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = "",
    id = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.error) throw Error(event.error);
      if (event.delta) update(event.delta);
      if (event._id) id = event._id;
    }
  }
  if (!id) throw Error("The response was interrupted.");
  return id as string;
}
