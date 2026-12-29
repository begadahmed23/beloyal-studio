// Google Search review links carry the Maps feature ID in the #lrd fragment.
// A Place ID encodes its two unsigned 64-bit halves in little-endian order.
function placeIdFromFeature(first: string, second: string) {
  const bytes = (hex: string) => hex.padStart(16, "0").match(/../g)!.reverse()
    .map(pair => parseInt(pair, 16));
  return btoa(String.fromCharCode(10, 18, 9, ...bytes(first), 17, ...bytes(second)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function googleReviewLink(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !["google.com","www.google.com","maps.google.com"].includes(url.hostname)) return raw;
    const feature = new URLSearchParams(url.hash.slice(1)).get("lrd")
      ?.match(/^0x([a-f0-9]{1,16}):0x([a-f0-9]{1,16})(?:,|$)/i);
    const id = feature ? placeIdFromFeature(feature[1], feature[2]) : url.searchParams.get("query_place_id");
    if (id && /^[A-Za-z0-9_-]{10,256}$/.test(id)) {
      return "https://search.google.com/local/writereview?placeid=" + id;
    }
  } catch { /* Preserve previously supported links without an explicit ID. */ }
  return raw;
}
