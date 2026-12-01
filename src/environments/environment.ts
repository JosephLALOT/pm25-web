// Base URLs of the back-end services (ARCHITECTURE.md, section 5).
// Relative: the dev server forwards them to the services (proxy.conf.mjs), so
// the site works on localhost and from any machine of the team VPN.
export const environment = {
  apiBaseUrl: '/api/v1',
  authBaseUrl: '/auth/api/v1',
};
