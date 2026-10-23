/** Side panel with Cancel / Save, shared by the editors. */
export function Drawer({ title, busy, error, onClose, onSave, children }: { title: string; busy: boolean; error: string | null; onClose: () => void; onSave: () => void; children: React.ReactNode }) {
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar">
          <h1 style={{ fontSize: 22 }}>{title}</h1>
          <div className="row">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
        {error ? <div className="notice err">{error}</div> : null}
        {children}
      </div>
    </div>
  );
}
