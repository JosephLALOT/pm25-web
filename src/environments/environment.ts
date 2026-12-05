// Base URLs of the back-end services (ARCHITECTURE.md, section 5).
// Local values: the docker-compose stack of pm25-platform/deploy.
export const environment = {
  apiBaseUrl: 'http://localhost:8000/api/v1',
  authBaseUrl: 'http://localhost:8001/api/v1',
  // Development only, while pm25-auth does not run: the API accepts this bearer
  // token as an admin when its DEV_ADMIN_TOKEN has the same value (deploy/docker-compose.yml).
  devAdminToken: 'dev-admin-token',
};
