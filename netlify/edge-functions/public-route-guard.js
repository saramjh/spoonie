const PUBLIC_BACKSLASH_PATH = /^\/(?:topics|recipes|posts)\/[^/]*%(?:25)?5[cC][^/]*\/?$/;

export default function publicRouteGuard(request) {
  const path = new URL(request.url).pathname;
  if (!PUBLIC_BACKSLASH_PATH.test(path) || !["GET", "HEAD"].includes(request.method)) return;
  return new Response(request.method === "HEAD" ? null : "<!doctype html><html lang=ko><meta charset=utf-8><meta name=robots content=noindex><title>페이지를 찾을 수 없어요 | Spoonie</title><h1>페이지를 찾을 수 없어요</h1><a href=\"/\">Spoonie 홈으로</a></html>", {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "private, no-store" },
  });
}
