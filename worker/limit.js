// Stops one visitor repeating a request over and over. Uses Cloudflare's rate
// limiter (see "ratelimits" in wrangler.jsonc). The visitor's address is only
// used as the counting key; it isn't stored or logged by us.
// If the limiter is missing or fails, the request goes ahead.
export async function tooMany(limiter, request) {
  if (!limiter) return false;
  try {
    const { success } = await limiter.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    return !success;
  } catch (err) {
    console.error('Rate limiter failed:', err.message);
    return false;
  }
}
