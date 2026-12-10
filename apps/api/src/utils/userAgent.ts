/**
 * Is this request still coming from the same browser the login started on?
 *
 * Comparing User-Agent strings exactly sounds strict but is too brittle: a
 * browser that updates itself in the background changes its string from
 * `Chrome/130.0.0.0` to `Chrome/131.0.0.0`, and the next request would look like
 * a stolen token and end the login. So version numbers are blanked out before
 * comparing. What is left still tells Chrome from Firefox and Windows from
 * Android, which is the difference a token moving to another machine shows.
 */
export function userAgentFingerprint(userAgent: string | undefined): string {
  // "130.0.6723.92", "10.0", "17_5", "64" — any run of digits and dots/underscores.
  return (userAgent ?? "").replace(/\d+(?:[._]\d+)*/g, "#").trim();
}

export function sameBrowser(a: string | undefined, b: string | undefined): boolean {
  return userAgentFingerprint(a) === userAgentFingerprint(b);
}
