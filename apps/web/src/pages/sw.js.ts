import type { APIRoute } from 'astro'
import { workerSource } from '../pwa/source'

/**
 * The service worker, pre-rendered to `/sw.js` with the time of the build as its version: every
 * build's file differs, so the browser installs it and the worker fetches the shell again.
 */
export const GET: APIRoute = () =>
  new Response(workerSource(new Date().toISOString().replace(/\D/g, '').slice(0, 14)), {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8' },
  })
