// Proxy of the dev server (ng serve): the browser calls the site's own origin
// (/api/v1, /auth/api/v1) and the dev server forwards to the back-end services.
// Same origin, so no CORS, and the site works from any machine of the team VPN
// (http://<server>:4200), not only from localhost.
//
// Targets: local services by default; the docker-compose stack sets the
// container names (API_TARGET=http://api:8000, AUTH_TARGET=http://auth:8001).
const api = process.env.API_TARGET ?? 'http://localhost:8000';
const auth = process.env.AUTH_TARGET ?? 'http://localhost:8001';

export default {
  '/api': { target: api, changeOrigin: true },
  '/auth': { target: auth, changeOrigin: true, pathRewrite: { '^/auth': '' } },
};
