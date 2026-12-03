import { Platform } from "react-native";
import { fetch as expoFetch } from "expo/fetch";

const defaultHost = Platform.OS === "android" ? "10.0.2.2" : "localhost";
const configuredApi = process.env.EXPO_PUBLIC_API_URL?.trim();
export const API_BASE = (configuredApi || `http://${defaultHost}:4000/api`).replace(/\/+$/, "");
export const API_ORIGIN = API_BASE.replace(/\/api$/, "");

let sessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  sessionToken = token;
}

export function getSessionToken() {
  return sessionToken;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = Omit<RequestInit, "credentials">;

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("X-Savor-Client", "native");
  if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    const request = isFormData ? expoFetch : fetch;
    response = await request(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(`Can't reach Savor. Check the API URL (${API_BASE}) and your connection.`, 0);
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
