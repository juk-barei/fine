import type { DecisionStatus } from '@repo/contracts'

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export class DossierDownloadError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'DossierDownloadError'
  }
}

interface DossierErrorBody {
  code?: unknown
  message?: unknown
}

async function downloadBlob(
  response: Response,
  filename: string,
): Promise<void> {
  if (
    typeof document === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new DossierDownloadError(
      'Blob download is not supported in this environment',
      'DOWNLOAD_UNAVAILABLE',
    )
  }

  const url = URL.createObjectURL(await response.blob())
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function fetchDossier(
  url: string,
  filename: string,
): Promise<void> {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) {
    let code: string | undefined
    let message: string | undefined
    try {
      const body = (await response.json()) as DossierErrorBody
      if (typeof body.code === 'string') code = body.code
      if (typeof body.message === 'string') message = body.message
    } catch {
      // Non-JSON error body; fall back to the status below.
    }
    throw new DossierDownloadError(
      message ?? `Dossier request failed (${response.status})`,
      code,
      response.status,
    )
  }

  await downloadBlob(response, filename)
}

export async function downloadDossierPdf(address: string): Promise<void> {
  await fetchDossier(
    `${API_BASE}/api/dossiers/${encodeURIComponent(address)}/pdf`,
    `${address}.pdf`,
  )
}

export async function downloadDossierArchive(
  status: DecisionStatus | null,
): Promise<void> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  await fetchDossier(
    `${API_BASE}/api/dossiers/archive${query}`,
    'fine-dossiers.zip',
  )
}
