// Same-origin HTTP entry points behind the detail-page buttons.
//
// Both routes ask the Host's connection service for the same Host/Origin and
// browser-authentication checks the rest of the app uses, accept only POST +
// JSON from the same origin, and answer with read-only reports. Neither route
// mutates the profile: a broken row or an available update is reported, not
// applied.

import { STATUS_ROUTE, UPDATE_ROUTE } from './constants.js'
import { collectStatus } from './status.js'
import { collectUpdateCheck } from './update-check.js'

function readBody(req, limit = 4096) {
  return new Promise((resolve) => {
    let text = ''
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        resolve({})
        req.destroy()
        return
      }
      text += chunk
    })
    req.on('end', () => {
      try {
        resolve(text === '' ? {} : JSON.parse(text))
      } catch {
        resolve({})
      }
    })
    req.on('error', () => resolve({}))
  })
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

/** Host/Origin auth + method + content-type guards shared by both routes. */
async function guard(req, res, ctx, expectedPath) {
  const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
  if (connection !== undefined && typeof connection.requestRejection === 'function') {
    const rejection = connection.requestRejection({ headers: req.headers })
    if (rejection !== undefined) {
      sendJson(res, rejection, { ok: false, code: rejection === 401 ? 'unauthenticated' : 'forbidden', message: 'this route requires the same browser authentication as the app' })
      return undefined
    }
  }
  const url = new URL(req.url ?? '/', 'http://local')
  if (url.pathname !== expectedPath) {
    sendJson(res, 404, { ok: false, code: 'not-found', message: `unknown route ${url.pathname}` })
    return undefined
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: 'use POST' })
    return undefined
  }
  const origin = req.headers.origin
  if (origin !== undefined && origin.replace(/^https?:\/\//, '') !== req.headers.host) {
    sendJson(res, 403, { ok: false, code: 'forbidden-origin', message: 'cross-origin requests are refused' })
    return undefined
  }
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
    sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'send application/json' })
    return undefined
  }
  await readBody(req)
  return new AbortController()
}

function withDeadline(controller, handler, res, log) {
  const deadline = setTimeout(() => controller.abort(), 60000)
  return Promise.resolve()
    .then(handler)
    .then((body) => sendJson(res, 200, body))
    .catch((error) => {
      const message = error?.message === undefined ? String(error) : String(error.message)
      log(`route failed: ${message}`)
      sendJson(res, 500, { ok: false, code: 'operation-error', message })
    })
    .finally(() => clearTimeout(deadline))
}

/**
 * POST /rea/status → the readiness report (same facts as `rea_status`).
 */
export function createStatusRoute(ctx, config = {}, log = () => {}) {
  return {
    kind: 'prefix',
    path: STATUS_ROUTE,
    async handler(req, res) {
      const controller = await guard(req, res, ctx, STATUS_ROUTE)
      if (controller === undefined) return
      await withDeadline(controller, async () => ({ ok: true, report: await collectStatus(ctx, config, { signal: controller.signal }) }), res, log)
    },
  }
}

/**
 * POST /rea/update-check → the update and compatibility report (same facts as
 * `rea_update_check`). One small registry request; never downloads or installs.
 */
export function createUpdateRoute(ctx, config = {}, log = () => {}) {
  return {
    kind: 'prefix',
    path: UPDATE_ROUTE,
    async handler(req, res) {
      const controller = await guard(req, res, ctx, UPDATE_ROUTE)
      if (controller === undefined) return
      await withDeadline(controller, async () => ({ ok: true, report: await collectUpdateCheck(config, { signal: controller.signal }) }), res, log)
    },
  }
}
