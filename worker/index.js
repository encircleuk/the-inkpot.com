// the-inkpot.com Worker.
//
// Serves the built Astro site (static assets) and provides a GitHub OAuth relay
// for the Sveltia CMS editor at /admin. GitHub's token exchange needs a server
// side step (it uses a client secret), so these two endpoints handle it:
//   GET /auth     -> redirect to GitHub's authorize screen
//   GET /callback -> exchange the code for a token and hand it back to the CMS
//
// Configuration:
//   GITHUB_CLIENT_ID      - set in wrangler.jsonc vars (public value)
//   GITHUB_CLIENT_SECRET  - encrypted Worker secret (Cloudflare dashboard)
//
// The callback handshake follows the Netlify/Decap/Sveltia postMessage protocol.
//
// Nightly rebuild: a Cron Trigger (wrangler.jsonc "triggers") calls scheduled(),
// which POSTs to a Workers Builds Deploy Hook so "upcoming" events are
// recalculated and past ones drop off. DEPLOY_HOOK_URL is an encrypted Worker
// secret; without it the cron does nothing.

const GH_AUTHORIZE = "https://github.com/login/oauth/authorize";
const GH_TOKEN = "https://github.com/login/oauth/access_token";
const STATE_COOKIE = "inkpot_oauth_state";
const PROVIDER = "github";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/auth") return handleAuth(request, env, url);
    if (url.pathname === "/callback") return handleCallback(request, env, url);
    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    if (!env.DEPLOY_HOOK_URL) {
      console.log("Nightly rebuild skipped: DEPLOY_HOOK_URL secret is not set.");
      return;
    }
    const res = await fetch(env.DEPLOY_HOOK_URL, { method: "POST" });
    const body = await res.text();
    console.log(`Nightly rebuild requested: HTTP ${res.status} ${body.slice(0, 300)}`);
    if (!res.ok) throw new Error(`Deploy hook failed with HTTP ${res.status}`);
  },
};

function handleAuth(request, env, url) {
  if (!env.GITHUB_CLIENT_ID) {
    return oauthPage("error", { provider: PROVIDER, error: "OAuth is not configured on the server.", errorCode: "MISCONFIGURED_CLIENT" });
  }
  const scope = url.searchParams.get("scope") || "repo";
  const state = crypto.randomUUID().replace(/-/g, "");
  const authUrl = new URL(GH_AUTHORIZE);
  authUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", `${url.origin}/callback`);
  authUrl.searchParams.set("scope", scope);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("allow_signup", "false");

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      "Set-Cookie": `${STATE_COOKIE}=${state}; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=600`,
      "Cache-Control": "no-store",
    },
  });
}

async function handleCallback(request, env, url) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return oauthPage("error", { provider: PROVIDER, error: "OAuth is not configured on the server.", errorCode: "MISCONFIGURED_CLIENT" });
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = readCookie(request, STATE_COOKIE);

  if (!code || !state || !cookieState || state !== cookieState) {
    return oauthPage("error", { provider: PROVIDER, error: "Invalid or expired sign-in request. Please try again.", errorCode: "CSRF_DETECTED" });
  }

  let data;
  try {
    const res = await fetch(GH_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${url.origin}/callback`,
      }),
    });
    data = await res.json();
  } catch (e) {
    return oauthPage("error", { provider: PROVIDER, error: "Could not reach GitHub to complete sign-in.", errorCode: "TOKEN_REQUEST_FAILED" });
  }

  if (data && data.error) {
    return oauthPage("error", { provider: PROVIDER, error: data.error_description || data.error });
  }
  if (!data || !data.access_token) {
    return oauthPage("error", { provider: PROVIDER, error: "Server responded with malformed data. Please try again later.", errorCode: "MALFORMED_RESPONSE" });
  }

  return oauthPage("success", { provider: PROVIDER, token: data.access_token });
}

// Builds the popup page that hands the result back to the CMS window using the
// Netlify/Decap/Sveltia postMessage protocol. `content` must be a plain object.
function oauthPage(state, content) {
  const handshake = `authorizing:${PROVIDER}`;
  const message = `authorization:${PROVIDER}:${state}:${JSON.stringify(content)}`;
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signing in...</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#2a2721;background:#f6f1e4">
<p>${state === "success" ? "Signing you in..." : "Sign-in failed. You can close this window and try again."}</p>
<script>
  (function () {
    var handshake = ${JSON.stringify(handshake)};
    var message = ${JSON.stringify(message)};
    window.addEventListener("message", function (e) {
      if (e.data !== handshake) return;
      if (window.opener) window.opener.postMessage(message, e.origin);
    });
    if (window.opener) window.opener.postMessage(handshake, "*");
  })();
</script>
</body></html>`;
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": `${STATE_COOKIE}=; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=0`,
    },
  });
}

function readCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return match ? match[1] : null;
}
