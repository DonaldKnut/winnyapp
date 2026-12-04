const configuredApi = process.env.NEXT_PUBLIC_API_URL?.trim();

export const API_BASE = (configuredApi || "http://localhost:4000/api").replace(/\/+$/, "");

export const API_CONFIGURED = Boolean(configuredApi);

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiOptions = Omit<RequestInit, "credentials">;

function connectionErrorMessage(cause: unknown): string {
  const detail = cause instanceof Error ? cause.message : "";
  if (!API_CONFIGURED && process.env.NODE_ENV === "production") {
    return "The app is not connected to the API yet. Set NEXT_PUBLIC_API_URL on Vercel to your Render API URL ending in /api, then redeploy.";
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(detail) || detail === "") {
    return `Can't reach Savor right now. Check that the API is running (${API_BASE}) and try again.`;
  }
  return detail;
}

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: "include"
    });
  } catch (cause) {
    throw new ApiError(connectionErrorMessage(cause), 0);
  }

  const text = await response.text();
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new ApiError("The server returned an unreadable response.", response.status);
    }
  }
  if (!response.ok) {
    const result =
      body && typeof body === "object" ? (body as { message?: unknown }).message : undefined;
    const message = Array.isArray(result)
      ? result.filter((value): value is string => typeof value === "string").join(" ")
      : typeof result === "string"
        ? result
        : "The request could not be completed.";
    throw new ApiError(message, response.status);
  }
  return body as T;
}
