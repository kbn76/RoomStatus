import { useEffect, useState } from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import { getStatusOption } from '../../shared/statuses';
import { configError, supabase } from './lib/supabase';

type RoomDisplay = {
  id: string;
  name: string;
  status: string;
  updated_at: string;
};

function RoomPage() {
  const { id } = useParams<{ id: string }>();
  const [room, setRoom] = useState<RoomDisplay | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(configError);

  useEffect(() => {
    if (!id || !supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    const client = supabase;
    setLoading(true);
    setError(null);

    const channel = client.channel(`room-status-${id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'rooms',
        filter: `id=eq.${id}`,
      }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          setRoom(null);
          setLoading(false);
          return;
        }
        const record = payload.new as RoomDisplay;
        setRoom({ id: record.id, name: record.name, status: record.status, updated_at: record.updated_at });
        setLoading(false);
      })
      .subscribe();

    client.from('rooms')
      .select('id,name,status,updated_at')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error: fetchError }) => {
        if (!active) return;
        if (fetchError) setError(fetchError.message);
        else setRoom(data);
        setLoading(false);
      });

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [id]);

  if (loading) return <main className="screen"><div className="state"><span className="loader" /><p>Connecting to room…</p></div></main>;
  if (error) return <main className="screen"><StateView icon="!" title="Connection unavailable" detail={error} /></main>;
  if (!room) return <main className="screen"><StateView icon="?" title="Room not found" detail="This room may have been removed or its link may be incorrect." /></main>;

  const option = getStatusOption(room.status);
  return (
    <main className="screen">
      <div className="ambient ambient-cyan" />
      <div className="ambient ambient-green" />
      <header className="topbar">
        <div className="brand-symbol" aria-hidden="true"><span /></div>
        <span className="brand-label">ROOM STATUS</span>
        <div className="live-indicator"><span />LIVE</div>
      </header>
      <section className="room-display" aria-live="polite">
        <p className="eyebrow">CURRENT ROOM</p>
        <h1>{room.name}</h1>
        <div className="divider"><span /></div>
        <div className="status-block" style={{ '--status-color': option.color } as React.CSSProperties}>
          <div className="status-icon" aria-hidden="true">{iconGlyph(option.icon)}</div>
          <p className="status-label">{room.status}</p>
          <p className="status-caption">CURRENT STATUS</p>
        </div>
        <div className="updated-row">
          <span className="updated-dot" />
          <span>Last updated</span>
          <time dateTime={room.updated_at}>{formatDate(room.updated_at)}</time>
        </div>
      </section>
      <footer className="footer"><span>ROOM SIGNAL</span><span className="footer-line" /><span>STATUS DISPLAY</span></footer>
    </main>
  );
}

function StateView({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return (
    <div className="state error-state">
      <div className="state-symbol">{icon}</div>
      <h1>{title}</h1>
      <p>{detail}</p>
    </div>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(new Date(value));
}

function iconGlyph(icon: string) {
  switch (icon) {
    case 'checkmark-circle': return '✓';
    case 'time': return '◷';
    case 'remove-circle': return '−';
    case 'walk': return '↗';
    default: return '•';
  }
}

export default function App() {
  return <Routes><Route path="/room/:id" element={<RoomPage />} /><Route path="*" element={<main className="screen"><StateView icon="QR" title="Room link required" detail="Open a room's QR code to view its live status." /></main>} /></Routes>;
}