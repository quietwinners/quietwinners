export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { error?: string | { message?: string; code?: string }; code?: string };
    if (typeof body.error === "string") {
      return new ApiError(res.status, body.error, body.code);
    }
    if (body.error && typeof body.error === "object") {
      return new ApiError(
        res.status,
        body.error.message ?? `Request failed (${res.status})`,
        body.error.code,
      );
    }
  } catch {
    // Non-JSON error body.
  }
  return new ApiError(res.status, `Request failed with HTTP ${res.status}`);
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, {
    method: "GET",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
    },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as T;
}

/**
 * All state-mutating, query-running, and settings endpoints use POST with same-origin credentials.
 */
export async function apiPost<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as T;
}
