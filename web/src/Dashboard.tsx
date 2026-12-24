import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getStatusOption, nextSelectedStatus, STATUSES, type RoomStatus } from '../../shared/statuses';
import { configError, supabase } from './lib/supabase';

type Room = {
  id: string;
  user_id: string;
  name: string;
  status: RoomStatus;
  status_options: RoomStatus[];
  updated_at: string;
};

export default function Dashboard() {
  if (!supabase) {
    return <main className="app-shell"><StateView icon="!" title="Supabase configuration required" detail={configError ?? ''} /></main>;
  }
  return <AuthGate><Workspace /></AuthGate>;
}

function AuthGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState(false);
  const [createAccount, setCreateAccount] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    client.auth.getSession().then(({ data }) => {
      setSession(Boolean(data.session));
      setReady(true);
    });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(Boolean(nextSession));
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage(null);
    const result = createAccount
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setMessage(result.error.message);
    else if (createAccount && !result.data.session) setMessage('Check your email to confirm your account, then sign in.');
  }

  if (!ready) return <main className="app-shell"><div className="state"><span className="loader" /><p>Checking session…</p></div></main>;
  if (session) return <>{children}</>;

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="auth-brand"><span className="brand-mark">RS</span><span>ROOM STATUS</span></div>
        <p className="eyebrow">WORKSPACE ACCESS</p>
        <h1>{createAccount ? 'Create your account' : 'Welcome back'}</h1>
        <p className="auth-copy">Manage room statuses and live public QR displays.</p>
        <form onSubmit={submit}>
          <label className="field-label" htmlFor="email">EMAIL ADDRESS</label>
          <input id="email" className="text-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <label className="field-label" htmlFor="password">PASSWORD</label>
          <input id="password" className="text-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={6} required />
          {message && <div className="alert">{message}</div>}
          <button className="primary-button wide" disabled={busy}>{busy ? 'Please wait…' : createAccount ? 'Create account' : 'Sign in'}</button>
        </form>
        <button className="text-button" onClick={() => { setCreateAccount((value) => !value); setMessage(null); }}>
          {createAccount ? 'Already have an account? Sign in' : 'New workspace? Create account'}
        </button>
      </section>
    </main>
  );
}

function Workspace() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [status, setStatus] = useState<RoomStatus>('Available');
  const [selectedStatuses, setSelectedStatuses] = useState<RoomStatus[]>(STATUSES.map((option) => option.label));
  const [qrRoom, setQrRoom] = useState<Room | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const client = supabase;

    async function loadRooms(userId: string) {
      const { data, error: loadError } = await client
        .from('rooms')
        .select('id,user_id,name,status,status_options,updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (!active) return;
      if (loadError) setError(loadError.message);
      else setRooms((data ?? []) as Room[]);
      setLoading(false);
    }

    client.auth.getSession().then(({ data }) => {
      if (data.session) void loadRooms(data.session.user.id);
      else setLoading(false);
    });

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (session) void loadRooms(session.user.id);
      else setRooms([]);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !name.trim()) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error: createError } = await supabase
      .from('rooms')
      .insert({ user_id: user.id, name: name.trim(), status, status_options: selectedStatuses })
      .select('id,user_id,name,status,status_options,updated_at')
      .single();
    if (createError) setError(createError.message);
    else {
      setRooms((current) => [data as Room, ...current]);
      setName('');
      setStatus('Available');
      setSelectedStatuses(STATUSES.map((option) => option.label));
      setCreating(false);
    }
  }

  async function changeStatus(room: Room) {
    if (!supabase) return;
    const availableStatuses = room.status_options?.length
      ? room.status_options
      : STATUSES.map((option) => option.label);
    const next = nextSelectedStatus(room.status, availableStatuses);
    setRooms((current) => current.map((item) => item.id === room.id
      ? { ...item, status: next, updated_at: new Date().toISOString() }
      : item));
    const { error: updateError } = await supabase
      .from('rooms')
      .update({ status: next, updated_at: new Date().toISOString() })
      .eq('id', room.id);
    if (updateError) setError(updateError.message);
  }

  async function deleteRoom(room: Room) {
    if (!supabase || !window.confirm(`Delete ${room.name}?`)) return;
    const { error: deleteError } = await supabase.from('rooms').delete().eq('id', room.id);
    if (deleteError) setError(deleteError.message);
    else setRooms((current) => current.filter((item) => item.id !== room.id));
  }

  async function signOut() {
    await supabase?.auth.signOut();
  }

  if (loading) return <main className="app-shell"><div className="state"><span className="loader" /><p>Loading workspace…</p></div></main>;

  return (
    <main className="app-shell">
      <header className="app-topbar">
        <a className="brand-button" href="/"><span className="brand-mark">RS</span><span>ROOM STATUS</span></a>
        <button className="ghost-button" onClick={signOut}>Sign out</button>
      </header>
      <section className="workspace">
        <div className="workspace-heading">
          <div><p className="eyebrow">CONTROL ROOM</p><h1>Room status</h1></div>
          <button className="primary-button" onClick={() => setCreating(true)}><span>+</span> Add room</button>
        </div>
        {error && <div className="alert">{error}</div>}
        {rooms.length === 0 ? (
          <div className="empty-dashboard"><div className="empty-icon">+</div><h2>No rooms yet</h2><p>Add a room to create a live status page and QR code.</p></div>
        ) : (
          <div className="room-grid">
            {rooms.map((room) => {
              const option = getStatusOption(room.status);
              return (
                <article className="room-card" key={room.id}>
                  <div className="room-card-header"><div><p className="room-id">ROOM {room.id.slice(0, 6).toUpperCase()}</p><h2>{room.name}</h2></div><button className="icon-button danger" onClick={() => deleteRoom(room)} aria-label={`Delete ${room.name}`}>×</button></div>
                  <button className="status-control" onClick={() => changeStatus(room)} style={{ '--status-color': option.color } as CSSProperties}><span className="status-dot"><span>{iconGlyph(option.icon)}</span></span><span><small>CURRENT STATUS</small><strong>{room.status}</strong></span><span className="cycle-label">Change</span></button>
                  <div className="room-card-footer"><span>Updated {formatDate(room.updated_at)}</span><div><a className="link-button" href={`/room/${room.id}`} target="_blank" rel="noreferrer">View</a><button className="link-button" onClick={() => setQrRoom(room)}>QR code</button></div></div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {creating && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCreating(false)}>
          <form className="modal" onSubmit={createRoom}>
            <div className="modal-heading"><div><p className="eyebrow">NEW ROOM</p><h2>Create room</h2></div><button type="button" className="icon-button" onClick={() => setCreating(false)}>×</button></div>
            <label className="field-label" htmlFor="room-name">ROOM NAME</label>
            <input id="room-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Studio 04" required />
            <label className="field-label">AVAILABLE STATUSES</label>
            <div className="status-options">{STATUSES.map((option) => {
              const selected = selectedStatuses.includes(option.label);
              return <button type="button" aria-pressed={selected} key={option.label} className={selected ? 'status-option selected' : 'status-option'} onClick={() => {
                if (selected && selectedStatuses.length === 1) return;
                setSelectedStatuses((current) => selected ? current.filter((label) => label !== option.label) : STATUSES.filter((candidate) => [...current, option.label].includes(candidate.label)).map((candidate) => candidate.label));
                if (selected && status === option.label) setStatus(selectedStatuses.find((label) => label !== option.label) ?? 'Available');
              }} style={{ '--status-color': option.color } as CSSProperties}><span>{iconGlyph(option.icon)}</span>{option.label}<b>{selected ? '✓' : '+'}</b></button>;
            })}</div>
            <label className="field-label">STARTING STATUS</label>
            <div className="status-options">{selectedStatuses.map((label) => {
              const option = getStatusOption(label);
              return <button type="button" key={label} className={status === label ? 'status-option selected' : 'status-option'} onClick={() => setStatus(label)} style={{ '--status-color': option.color } as CSSProperties}><span>{iconGlyph(option.icon)}</span>{label}</button>;
            })}</div>
            <button className="primary-button wide" type="submit">Create room</button>
          </form>
        </div>
      )}
      {qrRoom && <QRModal room={qrRoom} onClose={() => setQrRoom(null)} />}
    </main>
  );
}

function QRModal({ room, onClose }: { room: Room; onClose: () => void }) {
  const url = `${window.location.origin}/room/${room.id}`;
  const printQr = () => {
    const svg = document.querySelector(`[data-qr-room="${room.id}"]`)?.outerHTML ?? '';
    if (!svg) return;

    const frame = document.createElement('iframe');
    frame.title = `Print QR for ${room.name}`;
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '1px';
    frame.style.height = '1px';
    frame.style.border = '0';
    frame.style.opacity = '0';
    document.body.appendChild(frame);

    const frameWindow = frame.contentWindow;
    const frameDocument = frame.contentDocument ?? frameWindow?.document;
    if (!frameWindow || !frameDocument) {
      frame.remove();
      return;
    }

    frameDocument.open();
    frameDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(room.name)} QR</title><style>@page{size:auto;margin:16mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;text-align:center;color:#111}.sheet{min-height:170mm;display:flex;flex-direction:column;align-items:center;justify-content:center}h1{margin:0 0 10px;font-size:30px}.status{margin:0 0 18px;color:${getStatusOption(room.status).color};font-size:20px;font-weight:700}svg{width:280px;height:280px;margin:8px 0}p{margin:14px 0 0;color:#555;font-size:15px}.url{margin-top:10px;color:#777;font-size:11px;word-break:break-all}</style></head><body><main class="sheet"><h1>${escapeHtml(room.name)}</h1><p class="status">${escapeHtml(room.status)}</p>${svg}<p>Scan to view this room's live status.</p><p class="url">${escapeHtml(url)}</p></main></body></html>`);
    frameDocument.close();

    frame.onload = () => {
      frameWindow.focus();
      frameWindow.print();
      window.setTimeout(() => frame.remove(), 1000);
    };
  };
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal qr-modal">
        <div className="modal-heading"><div><p className="eyebrow">PUBLIC LINK</p><h2>{room.name}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
        <div className="qr-frame"><QRCodeSVG data-qr-room={room.id} value={url} size={220} level="M" includeMargin /></div>
        <div className="qr-link"><span>{url}</span><button onClick={() => void navigator.clipboard?.writeText(url)}>Copy</button></div>
        <button className="primary-button wide" onClick={printQr}>Print QR</button>
      </div>
    </div>
  );
}

function StateView({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return <div className="state"><div className="state-symbol">{icon}</div><h1>{title}</h1><p>{detail}</p></div>;
}

function iconGlyph(icon: string) {
  if (icon === 'checkmark-circle') return '✓';
  if (icon === 'time') return '◷';
  if (icon === 'remove-circle') return '−';
  return '↗';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}
