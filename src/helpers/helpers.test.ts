// SPDX-FileCopyrightText: 2025 CERN
//
// SPDX-License-Identifier: MIT

import { mergeRequestOptions } from './helpers'

describe('mergeRequestOptions', () => {
  it('composes internal and runtime signals, with runtime signal precedence', () => {
    const baseController = new AbortController()
    const runtimeController = new AbortController()
    const internalController = new AbortController()

    const { signal } = mergeRequestOptions(
      { signal: baseController.signal },
      { signal: runtimeController.signal },
      internalController.signal
    )

    baseController.abort()
    expect(signal.aborted).toBe(false)

    runtimeController.abort()
    expect(signal.aborted).toBe(true)
    expect(internalController.signal.aborted).toBe(false)
  })

  it('aborts the merged signal when the internal controller aborts', () => {
    const callerController = new AbortController()
    const internalController = new AbortController()

    const { signal } = mergeRequestOptions(
      { signal: callerController.signal },
      undefined,
      internalController.signal
    )

    internalController.abort()

    expect(signal.aborted).toBe(true)
    expect(callerController.signal.aborted).toBe(false)
  })

  it('uses the internal signal when no caller signal is provided', () => {
    const internalController = new AbortController()

    const { signal } = mergeRequestOptions(undefined, undefined, internalController.signal)

    expect(signal).toBe(internalController.signal)
  })
})
