// Same-origin HTTP entry behind the detail-page button.
//
// The route asks the Host's connection service for the same Host/Origin and
// browser-authentication checks the rest of the app uses, accepts only POST +
// JSON from the same origin, and answers with the readiness report. Unlike the
// MCP row it never mutates the profile: a broken row is reported, not restarted.

import { STATUS_ROUTE } from './constants.js'
import { collectStatus } from './status.js'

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

/**
 * Build the web-server route contribution.
 * @param ctx - Host context of the bundle plugin
 * @param config - `dsh-rea` row config
 * @param log - Host logger for failures
 */
export function createStatusRoute(ctx, config = {}, log = () => {}) {
  return {
    kind: 'prefix',
    path: STATUS_ROUTE,
    async handler(req, res) {
      const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
      if (connection !== undefined && typeof connection.requestRejection === 'function') {
        const rejection = connection.requestRejection({ headers: req.headers })
        if (rejection !== undefined) {
          return sendJson(res, rejection, { ok: false, code: rejection === 401 ? 'unauthenticated' : 'forbidden', message: 'this route requires the same browser authentication as the app' })
        }
      }
      const url = new URL(req.url ?? '/', 'http://local')
      if (url.pathname !== STATUS_ROUTE) return sendJson(res, 404, { ok: false, code: 'not-found', message: `unknown route ${url.pathname}` })
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: 'use POST' })
      const origin = req.headers.origin
      if (origin !== undefined && origin.replace(/^https?:\/\//, '') !== req.headers.host) {
        return sendJson(res, 403, { ok: false, code: 'forbidden-origin', message: 'cross-origin requests are refused' })
      }
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
        return sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'send application/json' })
      }
      await readBody(req)
      const controller = new AbortController()
      const deadline = setTimeout(() => controller.abort(), 60000)
      try {
        const report = await collectStatus(ctx, config, { signal: controller.signal })
        return sendJson(res, 200, { ok: true, report })
      } catch (error) {
        const message = error?.message === undefined ? String(error) : String(error.message)
        log(`readiness check failed: ${message}`)
        return sendJson(res, 500, { ok: false, code: 'operation-error', message })
      } finally {
        clearTimeout(deadline)
      }
    },
  }
}
