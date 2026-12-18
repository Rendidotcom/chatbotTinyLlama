// In-memory Bearer token store for local preview mode (never persisted to localStorage)
let inMemoryToken: string | null = null;

export function setLocalSessionToken(token: string | null): void {
  inMemoryToken = token;
}

export function getLocalSessionToken(): string | null {
  return inMemoryToken;
}
