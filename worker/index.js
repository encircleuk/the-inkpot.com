// the-inkpot.com Worker.
//
// Serves the built Astro site (static assets) and provides a GitHub OAuth relay
// for the Sveltia CMS editor at /admin. GitHub's token exchange needs a server
// side step (it uses a client secret), so these two endpoints handle it:
//   GET /auth     -> redirect to GitHub's authorize screen
//   GET /callback -> exchange the code for a token and hand it back to the CMS
//
// Configuration (set in the Cloudflare dashboard: Worker -> Settings ->
// Variables and Secrets; keep_vars keeps them across deploys):
//   GITHUB_CLIENT_ID      (plaintext variable) - from the GitHub OAuth App
//   GITHUB_CLIENT_SECRET  (encrypted secret)   - from the GitHub OAuth App

const GH_AUTHORIZE = "https://github.com/login/oauth/authorize";
const GH_TOKEN = "https://github.com/login/oauth/access_token";
const STATE_COOKIE = "inkpot_oauth_state";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/auth") return handleAuth(request, env, url);
    if (url.pathname === "/callback") return handleCallback(request, env, url);
    // Everything else is a static asset (Astro build output).
    return env.ASSETS.fetch(request);
  },
};

function handleAuth(request, env, url) {
  if (!env.GITHUB_CLIENT_ID) return oauthError("GITHUB_CLIENT_ID is not configured.");
  const scope = url.searchParams.get("scope") || "repo";
  const state = crypto.randomUUID().replace(/-/g, "");
  const redirectUri = `${url.origin}/callback`;
  const authUrl = new URL(GH_AUTHORIZE);
  authUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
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
    return oauthResult("github", "error", "OAuth is not configured on the server.");
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = readCookie(request, STATE_COOKIE);

  if (!code || !state || !cookieState || state !== cookieState) {
    return oauthResult("github", "error", "Invalid or expired sign-in request. Please try again.");
  }

  let token;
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
    const data = await res.json();
    if (data.error || !data.access_token) {
      return oauthResult("github", "error", data.error_description || "Could not get an access token.");
    }
    token = data.access_token;
  } catch (e) {
    return oauthResult("github", "error", "Could not reach GitHub to complete sign-in.");
  }

  // Success: hand the token back to the CMS window, and clear the state cookie.
  return oauthResult("github", "success", { token, provider: "github" }, true);
}

// Builds the HTML page that posts the result back to the CMS (Netlify/Decap
// postMessage protocol that Sveltia CMS follows).
function oauthResult(provider, status, payload, clearCookie = false) {
  const content = typeof payload === "string" ? JSON.stringify(payload) : JSON.stringify(payload);
  const message = `authorization:${provider}:${status}:${content}`;
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signing in...</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#2a2721;background:#f6f1e4">
<p>${status === "success" ? "Signing you in..." : "Sign-in failed. You can close this window and try again."}</p>
<script>
  (function () {
    var message = ${JSON.stringify(message)};
    function receive(e) {
      window.opener && window.opener.postMessage(message, e && e.origin ? e.origin : "*");
      window.removeEventListener("message", receive, false);
    }
    window.addEventListener("message", receive, false);
    window.opener && window.opener.postMessage("authorizing:${provider}", "*");
  })();
</script>
</body></html>`;
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
  if (clearCookie) {
    headers["Set-Cookie"] = `${STATE_COOKIE}=; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=0`;
  }
  return new Response(body, { status: 200, headers });
}

function oauthError(msg) {
  return new Response(msg, { status: 500, headers: { "Content-Type": "text/plain" } });
}

function readCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return match ? match[1] : null;
}
