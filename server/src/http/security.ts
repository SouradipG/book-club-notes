import helmet from "helmet";

/**
 * Security headers. The CSP is written out in full (helmet's defaults are
 * switched off) so every allowance is visible here and nothing is inherited.
 * In particular: no 'unsafe-inline' for scripts OR styles, and everything is
 * same-origin, since the API, the web app and the video share one origin.
 */
export const securityHeaders = () =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "script-src-attr": ["'none'"],
        "style-src": ["'self'"],
        "img-src": ["'self'", "data:"],
        "font-src": ["'self'"],
        "media-src": ["'self'"],
        "connect-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        // No upgrade-insecure-requests: it breaks plain-http local runs
        // (docker compose); HTTPS in production is enforced by the host + HSTS.
      },
    },
    xFrameOptions: { action: "deny" },
    referrerPolicy: { policy: "no-referrer" },
  });
