// Base URLs of the back-end services (ARCHITECTURE.md, section 5).
// Relative: the dev server forwards them to the services (proxy.conf.mjs), so
// the site works on localhost and from any machine of the team VPN.
export const environment = {
  apiBaseUrl: '/api/v1',
  authBaseUrl: '/auth/api/v1',
  // Development only, while pm25-auth does not run: the API accepts this bearer
  // token as an admin when its DEV_ADMIN_TOKEN has the same value (deploy/docker-compose.yml).
  devAdminToken: 'dev-admin-token',
};
