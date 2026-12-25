const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message ?? 'Something went wrong. Please try again.');
    this.status = status;
    this.code = code ?? 'UNKNOWN';
    this.details = details;
  }

  /** Validation messages by field name, for showing under each input. */
  get fields() {
    if (!Array.isArray(this.details)) return {};
    return Object.fromEntries(this.details.map(({ field, message }) => [field, message]));
  }
}

// Kept in memory only. The refresh token is in a cookie that scripts cannot read.
let accessToken = null;
let refreshing = null;
let onSignedOut = () => {};

export const setAccessToken = (token) => { accessToken = token; };
export const setSignedOutHandler = (handler) => { onSignedOut = handler; };

/** `as: 'blob'` returns a file, such as a private document, instead of JSON. */
async function send(path, { method = 'GET', body, headers, as } = {}) {
  // The browser writes the header for an upload itself, with its boundary.
  const isUpload = body instanceof FormData;
  let response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined && !isUpload && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        ...headers,
      },
      body: body === undefined || isUpload ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: 'OFFLINE', message: 'You seem to be offline. Check your connection.' });
  }
  if (response.status === 204) return null;
  if (response.ok && as === 'blob') return response.blob();
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, payload?.error);
  return payload.data;
}

/** Gets a new access token. Tabs take turns, because each refresh token works only once. */
export function refreshSession() {
  const run = async () => {
    const session = await send('/auth/refresh', { method: 'POST' });
    accessToken = session.accessToken;
    return session;
  };
  refreshing ??= (navigator.locks ? navigator.locks.request('session-refresh', run) : run())
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** For the live connection, which logs in with the same token. */
export async function currentToken() {
  if (refreshing) await refreshing.catch(() => {});
  if (!accessToken) await refreshSession().catch(() => {});
  return accessToken;
}

export async function api(path, options) {
  // On a page load, the session may still be coming back.
  if (refreshing) await refreshing.catch(() => {});
  try {
    return await send(path, options);
  } catch (error) {
    // A wrong password is a 401 too, and no new session changes that.
    if (error.status !== 401 || path.startsWith('/auth/')) throw error;
    // Without a token, the request may simply have come before the session was restored.
    const hadToken = Boolean(accessToken);
    accessToken = null;
    try {
      await refreshSession();
    } catch (refreshError) {
      if (refreshError.status !== 401) throw refreshError;
      if (hadToken) onSignedOut();
      throw error;
    }
    return send(path, options);
  }
}

/** Builds a query string and leaves out empty values. */
export function withQuery(path, params) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return entries.length ? `${path}?${new URLSearchParams(entries)}` : path;
}
