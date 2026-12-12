/**
 * Typed client API wrapper aligned with docs/05-api-design.md & ADR-0013.
 * Uses credentials: 'include' for Better Auth httpOnly session cookies.
 * Never reads or stores tokens in localStorage or sessionStorage.
 */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly code: string;
  readonly correlationId?: string;
  readonly errors?: readonly {
    readonly field: string;
    readonly code: string;
    readonly message: string;
  }[];
}

export class ApiClientError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail);
    this.name = 'ApiClientError';
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('Secure randomUUID is unavailable in this runtime.');
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetchImpl(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    let problem: ProblemDetails;
    try {
      problem = (await response.json()) as ProblemDetails;
    } catch {
      problem = {
        type: 'https://api.railway.example/problems/unexpected',
        title: response.statusText || 'Request failed',
        status: response.status,
        detail: 'An unexpected error occurred.',
        code: `HTTP_${response.status}`,
      };
    }
    throw new ApiClientError(problem);
  }

  return (await response.json()) as T;
}
