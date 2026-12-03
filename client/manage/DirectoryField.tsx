import { useState } from 'react'
import { ArrowUp, Folder, FolderOpen } from 'lucide-react'
import { api } from '../api'
import { ErrorLine, Field } from './components'

interface Listing {
  path: string
  parent: string | null
  directories: { name: string; path: string }[]
}

export function DirectoryField({ initial = '' }: { initial?: string }) {
  const [path, setPath] = useState(initial)
  const [listing, setListing] = useState<Listing | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function browse(target: string) {
    setBusy(true)
    setError('')
    try {
      setListing(await api<Listing>('/directories', 'POST', { path: target }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open this directory.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="directory-field">
      <Field
        label="Local directory"
        hint="Enter an absolute path or browse from this folder. Leave it blank to browse from home."
      >
        <input
          name="path"
          className="mg-mono"
          required
          maxLength={4096}
          value={path}
          onChange={(e) => {
            setPath(e.target.value)
            setListing(null)
            setError('')
          }}
          placeholder={'e.g. C:\\Projects\\interface-toolkit'}
        />
      </Field>
      <button type="button" className="btn" disabled={busy} onClick={() => void browse(path)}>
        <FolderOpen size={15} />
        {busy ? 'Opening…' : 'Browse folders'}
      </button>
      <ErrorLine message={error} />
      {listing && (
        <section className="directory-picker" aria-label="Choose a local directory">
          <div>
            <button
              type="button"
              className="btn"
              aria-label="Parent directory"
              disabled={busy || !listing.parent}
              onClick={() => listing.parent && void browse(listing.parent)}
            >
              <ArrowUp size={14} />
            </button>
            <code>{listing.path}</code>
          </div>
          <div className="directory-list">
            {listing.directories.length ? (
              listing.directories.map((dir) => (
                <button
                  key={dir.path}
                  type="button"
                  disabled={busy}
                  onClick={() => void browse(dir.path)}
                >
                  <Folder size={14} />
                  {dir.name}
                </button>
              ))
            ) : (
              <small>No subfolders</small>
            )}
          </div>
          <div>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => {
                setPath(listing.path)
                setListing(null)
                setError('')
              }}
            >
              Use this folder
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setListing(null)}>
              Close browser
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
