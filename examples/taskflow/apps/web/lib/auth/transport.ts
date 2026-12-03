// Created by CloudsKit (auth-next 0.1.0).
// Project-owned: upgrades never modify this file. It decides how auth requests reach this app's API.
import { AuthRequestError, type AuthRequest } from "./client";

/** Cookie-authenticated browser requests to the API at NEXT_PUBLIC_API_URL. */
export const authRequest: AuthRequest = async ({ method, path, body }) => {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  const response = await fetch(base + path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new AuthRequestError(response.status, parsed);
  return parsed;
};
