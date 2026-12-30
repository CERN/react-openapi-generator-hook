// SPDX-FileCopyrightText: 2025 CERN
//
// SPDX-License-Identifier: MIT

import { CanceledError, isAxiosError } from 'axios'

/**
 * Merges the base options with the runtime options.
 * Defaults on the internal abort signal if no abort signal is defined in the resulting merged options.
 * @param baseOptions the global requestOptions
 * @param runtimeOptions the options provided on method call e.g. execute(..., runtimeOptions)
 * @param internal the signal of abort provided internally
 */
export function mergeRequestOptions<Options extends Record<string, unknown>>(
  baseOptions: Options | undefined,
  runtimeOptions: Options | undefined,
  internal: AbortSignal
): Options & { signal: AbortSignal } {
  const b = baseOptions ?? {} as Options
  const r = runtimeOptions ?? {} as Options
  const mergedHeaders = { ...(b.headers ?? {}), ...(r.headers ?? {}) }
  const mergedParams = { ...(b.params ?? {}), ...(r.params ?? {}) }
  const signal = (r.signal ?? b.signal ?? internal) as AbortSignal
  return { ...b, ...r, headers: mergedHeaders, params: mergedParams, signal }
}

/**
 * Identifies whether the error passed is a Canceled error
 * @param e the error
 */
export function isAxiosCancel(e: unknown): boolean {
  return e instanceof CanceledError || (isAxiosError(e) && e.code === 'ERR_CANCELED')
}

/**
 * Creates a stable JSON representation for React dependency keys.
 * Object keys are sorted so equivalent inline objects compare equally.
 */
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined'

  const seen = new WeakSet<object>()
  const serialize = (current: unknown): unknown => {
    if (typeof current === 'bigint') return current.toString()
    if (typeof current === 'function') return current.toString()
    if (current instanceof Date) return current.toISOString()
    if (typeof current === 'object' && current !== null) {
      if (seen.has(current)) return '[Circular]'
      seen.add(current)

      if (Array.isArray(current)) {
        const serialized = current.map(serialize)
        seen.delete(current)
        return serialized
      }

      if (current instanceof URLSearchParams) {
        seen.delete(current)
        return current.toString()
      }

      const result: Record<string, unknown> = {}
      for (const key of Object.keys(current).sort()) {
        result[key] = serialize((current as Record<string, unknown>)[key])
      }
      seen.delete(current)
      return result
    }
    return current
  }

  try {
    return JSON.stringify(serialize(value)) ?? 'undefined'
  } catch {
    return String(value)
  }
}
