export class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function request<T>(path: string, method = "GET", data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/v1/live" + path, {
    method, signal, cache: "no-store", ...(data ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}),
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, body?.title ?? "The shared service is unavailable. Check its API configuration.");
  return body as T;
}
