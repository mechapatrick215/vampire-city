import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * In local development (npm run dev on http://localhost:3000) this runs the same backend
 * file Vercel uses, so the WHOOP redirect http://localhost:3000/callback works on a PC.
 */
function localApi(): Plugin {
  return {
    name: 'vampire-city-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith('/api/whoop/') && path !== '/callback') return next();
        try {
          const mod = await server.ssrLoadModule('/api/whoop/[action].ts');
          await mod.default(req, res);
        } catch (e) {
          next(e);
        }
      });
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
    plugins: [react(), localApi()],
    server: { port: 3000, strictPort: true, host: true },
    preview: { port: 3000 },
    test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
  } as any;
});
