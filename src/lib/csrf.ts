export const csrfCookie = 'isvrc_csrf';

export function validCsrf(site: string, origin: string | null, cookie: string | undefined, header: string | null) {
  if (!site || !origin || !cookie || !/^[0-9a-f]{64}$/.test(cookie) || header !== cookie) return false;
  try { return new URL(site).origin === origin; } catch { return false; }
}
