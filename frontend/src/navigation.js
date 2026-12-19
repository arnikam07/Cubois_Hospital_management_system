// Preserve the two existing servers and their independent authenticated sessions.
export function moduleUrl(module, page) {
  const configured =
    module === "resources"
      ? import.meta.env.VITE_RESOURCE_URL
      : import.meta.env.VITE_TRIAGE_URL;
  const url = new URL(
    configured ||
      `${location.protocol}//${location.hostname}:${module === "resources" ? "5050" : "3000"}/`,
    location.href,
  );
  url.hash = page;
  return url.href;
}
export function initialPage(allowed, fallback) {
  const value = decodeURIComponent(location.hash.slice(1));
  return allowed.includes(value) ? value : fallback;
}
