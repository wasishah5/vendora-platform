import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { stripeWebhook } from './controllers/checkout.controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    }),
  );

  // Stripe webhook MUST land before express.json() — Stripe verifies the
  // signature against the raw bytes, and any prior parser would consume the
  // body. We mount the single endpoint directly on `app` here, then apply
  // the JSON parser to everything else below.
  app.post(
    '/api/v1/checkout/webhook',
    express.raw({ type: 'application/json' }),
    stripeWebhook,
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  if (env.nodeEnv !== 'test') {
    app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  }

  app.use('/api/v1', apiRouter);

  // Production / Docker: same container also serves the built SPA. We mount
  // the static dir then a SPA fallback that sends index.html for every
  // non-API path so React Router's deep links work on hard refresh.
  // `npm run dev` keeps this off — Vite serves the client on 5173.
  if (env.serveClient) {
    const clientDist = path.resolve(__dirname, '../../client/dist');
    app.use(express.static(clientDist));
    app.get(/^\/(?!api\/).*/, (_req, res, next) => {
      res.sendFile(path.join(clientDist, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
