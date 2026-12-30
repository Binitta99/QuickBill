import { useEffect, useRef, useState } from 'react'

type Option = { id: string; name: string }

type Props = {
  label: string
  value: string
  options: Option[]
  onChange: (id: string) => void
  onAdd: (name: string) => Promise<string>
  disabled?: boolean
  required?: boolean
}

export default function SelectOrAdd({ label, value, options, onChange, onAdd, disabled, required }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = options.find(o => o.id === value)
  const filtered = options
    .filter(o => o.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Focus search input when dropdown opens
  useEffect(() => {
    if (open) setTimeout(() => searchRef.current?.focus(), 50)
  }, [open])

  async function confirmAdd() {
    if (!newName.trim()) return
    setSaving(true)
    try {
      const id = await onAdd(newName.trim())
      onChange(id)
      setNewName('')
      setAdding(false)
      setOpen(false)
      setSearch('')
    } catch (err) {
      alert((err as Error).message)
    }
    setSaving(false)
  }

  // ── Add new mode ──
  if (adding) {
    return (
      <label className="modal-label">{label}{required ? ' *' : ''}
        <div style={{ display: 'flex', gap: 6 }}>
          <input autoFocus value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); confirmAdd() }
              if (e.key === 'Escape') { setAdding(false); setNewName('') }
            }}
            placeholder={`New ${label.toLowerCase()} name`}
            style={{ flex: 1 }} />
          <button type="button" onClick={confirmAdd} disabled={saving || !newName.trim()}
            style={{ minHeight: 'auto', padding: '6px 12px' }}>
            {saving ? '…' : '✓'}
          </button>
          <button type="button" onClick={() => { setAdding(false); setNewName('') }}
            style={{ minHeight: 'auto', padding: '6px 10px' }}>✕</button>
        </div>
      </label>
    )
  }

  // ── Searchable dropdown ──
  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <label className="modal-label">{label}{required ? ' *' : ''}
        <button
          type="button"
          disabled={disabled}
          onClick={() => { if (!disabled) setOpen(o => !o) }}
          style={{
            width: '100%', textAlign: 'left', background: '#fff',
            border: '1px solid var(--line)', borderRadius: 8,
            padding: '10px 12px', cursor: disabled ? 'not-allowed' : 'pointer',
            color: selected ? 'inherit' : 'var(--muted)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            minHeight: 'auto',
          }}
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span>{selected?.name ?? `Select ${label.toLowerCase()}`}</span>
          <span aria-hidden="true" style={{ fontSize: '0.75rem' }}>{open ? '▲' : '▼'}</span>
        </button>
      </label>

      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
          background: '#fff', border: '1px solid var(--line)', borderRadius: 8,
          boxShadow: '0 4px 16px rgba(0,0,0,0.12)', overflow: 'hidden',
        }}>
          {/* Search input */}
          <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>
            <input
              ref={searchRef}
              type="search"
              placeholder={`Search ${label.toLowerCase()}…`}
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ width: '100%', margin: 0 }}
            />
          </div>

          {/* Options list */}
          <div style={{ maxHeight: 200, overflowY: 'auto' }} role="listbox">
            {/* Clear selection */}
            {value && (
              <div
                role="option"
                aria-selected={false}
                onClick={() => { onChange(''); setOpen(false); setSearch('') }}
                style={{
                  padding: '8px 12px', cursor: 'pointer', color: 'var(--muted)',
                  fontSize: '0.85rem',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface)')}
                onMouseLeave={e => (e.currentTarget.style.background = '')}
              >
                — None
              </div>
            )}

            {filtered.length === 0 && (
              <div style={{ padding: '8px 12px', color: 'var(--muted)', fontSize: '0.875rem' }}>
                No results
              </div>
            )}

            {filtered.map(o => (
              <div
                key={o.id}
                role="option"
                aria-selected={o.id === value}
                onClick={() => { onChange(o.id); setOpen(false); setSearch('') }}
                style={{
                  padding: '8px 12px', cursor: 'pointer',
                  background: o.id === value ? '#f0fdf4' : '',
                  fontWeight: o.id === value ? 600 : 400,
                }}
                onMouseEnter={e => { if (o.id !== value) e.currentTarget.style.background = 'var(--surface)' }}
                onMouseLeave={e => { if (o.id !== value) e.currentTarget.style.background = '' }}
              >
                {o.name}
              </div>
            ))}

            {/* Add new option */}
            <div
              role="option"
              aria-selected={false}
              onClick={() => { setAdding(true); setOpen(false); setSearch('') }}
              style={{
                padding: '8px 12px', cursor: 'pointer',
                borderTop: '1px solid var(--line)',
                color: 'var(--green)', fontWeight: 600, fontSize: '0.875rem',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface)')}
              onMouseLeave={e => (e.currentTarget.style.background = '')}
            >
              + Add new {label.toLowerCase()}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
