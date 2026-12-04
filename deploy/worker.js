export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);

    // LICENSE hat keine Dateiendung und käme sonst als application/octet-stream
    // (Download). Der Footer-Link soll den Text direkt anzeigen.
    if (new URL(request.url).pathname.endsWith('/LICENSE')) {
      const headers = new Headers(response.headers);
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }

    return response;
  },
};
