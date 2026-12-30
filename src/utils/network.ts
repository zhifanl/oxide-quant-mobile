export function buildApiUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | undefined>
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${cleanBase}${cleanPath}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

export function chunkSecretString(raw: string, maxLen = 1800): string[] {
  if (raw.length <= maxLen) return [raw];
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i += maxLen) {
    parts.push(raw.slice(i, i + maxLen));
  }
  return parts;
}
