export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);

    // LICENSE hat keine Dateiendung und käme sonst als application/octet-stream
    // (Download). THIRD-PARTY-NOTICES.md käme als text/markdown, was Chrome
    // ebenfalls herunterlädt. Beide Footer-Links sollen den Text direkt anzeigen.
    const path = new URL(request.url).pathname;
    if (path.endsWith('/LICENSE') || path.endsWith('/THIRD-PARTY-NOTICES.md')) {
      const headers = new Headers(response.headers);
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }

    return response;
  },
};
