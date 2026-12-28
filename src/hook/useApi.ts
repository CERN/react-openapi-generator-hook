// SPDX-FileCopyrightText: 2025 CERN
//
// SPDX-License-Identifier: MIT

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AxiosError, AxiosInstance, AxiosResponse, isAxiosError } from 'axios'
import { useOpenApiGenerator } from '../context/OpenApiContextProvider'
import { Configuration } from '../../open-api-configuration/configuration'
import { isAxiosCancel, mergeRequestOptions } from '../helpers/helpers'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isDeepEqual(
  left: unknown,
  right: unknown,
  compared: WeakMap<object, WeakSet<object>> = new WeakMap()
): boolean {
  if (Object.is(left, right)) return true
  if (left === null || right === null) return false
  if (typeof left !== 'object' || typeof right !== 'object') return false

  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date &&
      left.getTime() === right.getTime()
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false
    }

    let rightObjects = compared.get(left)
    if (!rightObjects) {
      rightObjects = new WeakSet()
      compared.set(left, rightObjects)
    }
    if (rightObjects.has(right)) return true
    rightObjects.add(right)

    return left.every((value, index) =>
      isDeepEqual(value, right[index], compared)
    )
  }

  if (!isPlainObject(left) || !isPlainObject(right)) return false

  let rightObjects = compared.get(left)
  if (!rightObjects) {
    rightObjects = new WeakSet()
    compared.set(left, rightObjects)
  }
  if (rightObjects.has(right)) return true
  rightObjects.add(right)

  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false

  return leftKeys.every((key) =>
    Object.prototype.hasOwnProperty.call(right, key) &&
    isDeepEqual(left[key], right[key], compared)
  )
}

function useDeepCompareMemo<T>(value: T): T {
  const ref = useRef(value)
  if (!isDeepEqual(ref.current, value)) {
    ref.current = value
  }
  return ref.current
}

export function useApi<
  ApiFactory,
  MethodName extends keyof ApiFactory &(string | number | symbol)
>(
  apiParams: {
    apiFactory: (
      configuration?: Configuration,
      basePath?: string,
      axios?: AxiosInstance
    ) => ApiFactory
    methodName: MethodName
    requestParameters?: ApiFactory[MethodName] extends (...args: infer Args) => Promise<infer _Return>
      ? Args[1] extends undefined // Check if Args[1] exists
        ? undefined // If Args[1] doesn't exist, set requestParameters to undefined
        : Args[0] // If Args[1] exists, set requestParameters to Args[0]
      : never
    requestOptions?: ApiFactory[MethodName] extends (...args: infer Args) => Promise<infer _Return>
      ? Args[1] extends undefined // Check if Args[1] exists
        ? Args[0] // If Args[1] doesn't exist, set requestOptions to Args[0]
        : Args[1] // If Args[1] exists, set requestOptions to Args[1]
      : never
  },
  options?: {
    manual?: boolean
    configurationId?: string
  }
) {
  const { apiFactory, methodName, requestParameters, requestOptions } = apiParams
  const stableRequestParameters = useDeepCompareMemo(requestParameters)
  const stableRequestOptions = useDeepCompareMemo(requestOptions)

  type Method = ApiFactory[MethodName] extends (...args: infer Args) =>
    infer Return ? (...args: Args) => Return : never
  type Params = typeof requestParameters
  type Options = typeof requestOptions
  type Response = Awaited<ReturnType<Method>> extends { data: infer D } ? D : never

  const [data, setData] = useState<Response | null>(null)
  const [error, setError] = useState<AxiosError | null>(null)
  const [loading, setLoading] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const reqIdRef = useRef(0)

  const abort = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
  }, [])

  const { openApiConfigurationMap, defaultConfigurationId } = useOpenApiGenerator()
  const { axiosInstance, configuration, baseUrl } =
    openApiConfigurationMap[options?.configurationId
    ?? defaultConfigurationId ?? Object.keys(openApiConfigurationMap)[0]]

  const apiInstance = useMemo(
    () => apiFactory(configuration, baseUrl, axiosInstance),
    [configuration, baseUrl, axiosInstance, apiFactory]
  )

  const execute = useCallback(
    async (params?: Params, options?: Options): Promise<AxiosResponse<Response>> => {
      abort()
      abortRef.current = new AbortController()
      const myReqId = ++reqIdRef.current

      setLoading(true)
      setError(null)
      try {
        const method = apiInstance[methodName] as Method
        const mergedOptions = mergeRequestOptions<Options & { signal: AbortSignal }>(
          stableRequestOptions as Options & { signal: AbortSignal } | undefined,
          options as Options & { signal: AbortSignal } | undefined,
          abortRef.current.signal
        )
        const response = await (params !== undefined
          ? method(params, mergedOptions)
          : method(mergedOptions)) as AxiosResponse<Response>

        if (reqIdRef.current === myReqId) {
          setData(response?.data)
        }
        return response
      } catch (error) {
        if (isAxiosCancel(error)) throw error
        if (isAxiosError(error)) {
          setError(error)
        } else {
          // Not to lose actual error information
          console.error(error)
          // not an Axios error: map to a generic AxiosError with custom error code
          setError(new AxiosError('Unexpected useApi error', 'UNCATEGORIZED_ERROR'))
        }
        throw error
      } finally {
        if (reqIdRef.current === myReqId) {
          setLoading(false)
        }
      }
    },
    [apiInstance, methodName, stableRequestOptions, abort]
  )

  /**
   * Execute request on component mount if option.manual !== true
   */
  useEffect(() => {
    if (!options?.manual) {
      execute(stableRequestParameters, stableRequestOptions).catch(() => {
        // Intentionally discarding errors for the auto-execution case
        // because execute already sets the error state inside the hook
      })
    }
  }, [stableRequestParameters, stableRequestOptions, options?.manual, execute])

  /**
   * abort if the api instance (or method) identity changes while a request is in flight
   */
  useEffect(() => {
    return () => abort()
  }, [options?.configurationId, apiInstance, methodName])

  return [{ data, error, loading }, execute, abort] as const
}
