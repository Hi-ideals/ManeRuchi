/** Sends an identity document. Browsers and proxies must never keep a copy. */
export function sendDocument(res, buffer) {
  res
    .set({
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'inline',
    })
    .send(buffer);
}
