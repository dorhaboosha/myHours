/**
 * Sent with every response (spec 16), as in the other apps. No full Content-Security-Policy
 * (scripts would need nonces); these close the common holes: no page of the app inside
 * another site's frame (so no click on "delete" can be tricked), HTTPS only, no guessing
 * of file types, no full URL sent to other sites, and no camera, microphone or location.
 */
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
