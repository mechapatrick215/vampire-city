import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * In local development (npm run dev on http://localhost:3000) this runs the same backend
 * files Vercel uses (WHOOP and Garmin), so the WHOOP redirect http://localhost:3000/callback works on a PC.
 */
function localApi(): Plugin {
  return {
    name: 'vampire-city-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        const garmin = path.startsWith('/api/garmin/');
        if (!garmin && !path.startsWith('/api/whoop/') && path !== '/callback') return next();
        try {
          const mod = await server.ssrLoadModule(garmin ? '/api/garmin/[action].ts' : '/api/whoop/[action].ts');
          await mod.default(req, res);
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

/** Which deploy this is: the commit on Vercel, otherwise the build time. */
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`).slice(0, 12);

/** Writes version.json next to the app, so an open copy can tell that a newer one has been deployed. */
function versionFile(): Plugin {
  return {
    name: 'vampire-city-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET from .env visible to the local backend only.
  const fileEnv = loadEnv(mode, process.cwd(), '');
  for (const k of ['WHOOP_CLIENT_ID', 'WHOOP_CLIENT_SECRET', 'SESSION_SECRET', 'WHOOP_REDIRECT_URI']) {
    if (fileEnv[k] && !process.env[k]) process.env[k] = fileEnv[k];
  }
  return {
    plugins: [react(), localApi(), versionFile()],
    define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
    server: { port: 3000, strictPort: true, host: true },
    preview: { port: 3000 },
    test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
  } as any;
});
