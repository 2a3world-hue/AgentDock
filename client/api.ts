export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(
      error?.error?.message || 'The local service returned HTTP ' + response.status + '.',
    )
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>)
}
