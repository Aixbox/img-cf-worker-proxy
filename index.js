addEventListener('fetch', event => {
    return event.respondWith(handle(event));
});

/*
* @param  event
* @return Response Object
*/
async function handle(event) {
    const resHdrs = new Headers({
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type,Content-Length,Accept-Encoding,X-Requested-with,Origin',
        'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
        'Cache-Control': 'public, max-age=31536000'
    });

    const cache = caches.default;
    const url = new URL(event.request.url);

    // 允许代理任意图片：从 pathname 解析目标 URL
    let target = url.pathname.slice(1); // 去掉开头的斜杠

    // 如果 path 里包含完整 URL（http/https）
    if (target.startsWith("http://") || target.startsWith("https://")) {
        // nothing: already correct
    } else {
        // 否则默认 https
        target = "https://" + target;
    }

    let newUrl;
    try {
        newUrl = new URL(target);
    } catch (err) {
        return new Response("Invalid URL", { status: 400 });
    }

    // === 从这里开始与原逻辑完全一致，只是去掉 hostname 限制 ===

    // Cloudflare Cache
    let response = await cache.match(newUrl);
    if (response) {
        resHdrs.set('Content-Type', response.headers.get("Content-Type"));
        resHdrs.set('X-Worker-Cache', "true");
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText, 
            headers: resHdrs
        });
    }

    // Fetch 原图
    response = await fetch(newUrl, {
        headers: {
            "User-Agent": event.request.headers.get("User-Agent") || 
                          "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "Referer": newUrl.origin + "/"  // 以目标站域名做 Referer（防盗链友好）
        },
        cf: { polish: "lossless" }
    });

    const contentType = response.headers.get("Content-Type") || "";
    if (!response.ok || !contentType.includes("image")) {
        return new Response('404 Not Found', { status: 404 });
    }

    resHdrs.set('Content-Type', contentType);
    const wrapped = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: resHdrs
    });

    // Put Cache
    event.waitUntil(cache.put(newUrl, wrapped.clone()));

    return wrapped;
}
