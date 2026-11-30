import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { CreateMonitorPayload, UpdateMonitorPayload } from './src/types.ts';
import { MonitorRunner } from './server/runner.ts';
import { resolveSafeScreenshotPath } from './server/storage.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Allow cross-origin requests from static frontends (e.g. Netlify) to /api/*
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const runner = new MonitorRunner();
  runner.start();

  const getOriginFallback = (req: express.Request): string => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
    return `${proto}://${host}`;
  };

  app.get('/api/health', (req, res) => {
    const info = runner.getRunnerInfo(getOriginFallback(req));
    res.json({
      ok: true,
      schedulerRunning: true,
      uptimeSeconds: info.uptimeSeconds,
      browserAvailable: info.browserAvailable,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/state', (req, res) => {
    res.json(runner.getState(getOriginFallback(req)));
  });

  app.post('/api/monitors', async (req, res) => {
    const body = req.body as Partial<CreateMonitorPayload> | undefined;
    if (!body || typeof body.url !== 'string') {
      res.status(400).json({ error: 'Target URL is required.' });
      return;
    }

    const result = await runner.createMonitor({
      url: body.url,
      name: typeof body.name === 'string' ? body.name : undefined,
      pingIntervalMinutes: Number(body.pingIntervalMinutes ?? 10),
      screenshotIntervalMinutes: Number(body.screenshotIntervalMinutes ?? 15),
      waitAfterLoadMs: typeof body.waitAfterLoadMs === 'number' ? body.waitAfterLoadMs : 2000,
      fullPage: Boolean(body.fullPage),
      maxScreenshots: typeof body.maxScreenshots === 'number' ? body.maxScreenshots : 30,
      runImmediately: body.runImmediately !== false,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.status(201).json({ monitor: result.monitor });
  });

  app.patch('/api/monitors/:id', (req, res) => {
    const body = (req.body || {}) as UpdateMonitorPayload;
    const updated = runner.updateMonitor(req.params.id, body);
    if (!updated) {
      res.status(404).json({ error: 'Monitor not found.' });
      return;
    }
    res.json({ monitor: updated });
  });

  app.delete('/api/monitors/:id', (req, res) => {
    const deleted = runner.deleteMonitor(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Monitor not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/monitors/:id/ping', async (req, res) => {
    const monitor = await runner.pingMonitor(req.params.id);
    if (!monitor) {
      res.status(404).json({ error: 'Monitor not found.' });
      return;
    }
    res.json({ monitor });
  });

  app.post('/api/monitors/:id/screenshot', async (req, res) => {
    const monitor = await runner.captureScreenshot(req.params.id);
    if (!monitor) {
      res.status(404).json({ error: 'Monitor not found.' });
      return;
    }
    res.json({ monitor });
  });

  app.get('/api/screenshots/:monitorId/:filename', (req, res) => {
    const safePath = resolveSafeScreenshotPath(req.params.monitorId, req.params.filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Screenshot not found.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(safePath);
  });

  app.delete('/api/screenshots/:monitorId/:shotId', (req, res) => {
    const ok = runner.deleteScreenshot(req.params.monitorId, req.params.shotId);
    if (!ok) {
      res.status(404).json({ error: 'Screenshot not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RenderPulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
