import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from '@supabase/supabase-js';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import { getStatusOption, nextStatus, STATUSES, type RoomStatus } from '../shared/statuses';
import { supabase, webAppUrl } from './src/lib/supabase';
import type { Room } from './src/types';

type QrHandle = { toDataURL: (callback: (data: string) => void) => void };

const colors = {
  background: '#0B0F19',
  panel: '#121A28',
  border: '#253448',
  text: '#F2F8FC',
  muted: '#8B9BAE',
  cyan: '#00F0FF',
  emerald: '#10B981',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [newStatus, setNewStatus] = useState<RoomStatus>('Available');
  const [saving, setSaving] = useState(false);
  const [previewRoom, setPreviewRoom] = useState<Room | null>(null);
  const [printRoom, setPrintRoom] = useState<Room | null>(null);
  const [printing, setPrinting] = useState(false);
  const qrRef = useRef<QrHandle | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setRooms([]);
      return;
    }
    let active = true;
    setLoadingRooms(true);
    supabase.from('rooms').select('id,user_id,name,status,updated_at').eq('user_id', user.id).order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) Alert.alert('Could not load rooms', error.message);
        else setRooms((data ?? []) as Room[]);
        setLoadingRooms(false);
      });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!printRoom) return;
    setPrinting(true);
    const timer = setTimeout(() => {
      if (!qrRef.current) {
        setPrinting(false);
        Alert.alert('QR code unavailable', 'Please try printing again.');
        return;
      }
      qrRef.current.toDataURL(async (base64) => {
        const status = getStatusOption(printRoom.status);
        const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:Arial,sans-serif;text-align:center;padding:32px;color:#111}h1{font-size:30px;margin:0 0 8px}p{font-size:16px;color:#444}.status{font-size:20px;font-weight:700;color:${status.color};margin:16px}img{width:260px;height:260px;margin:8px auto}small{display:block;color:#555;margin-top:12px}</style></head><body><h1>${escapeHtml(printRoom.name)}</h1><p class="status">${escapeHtml(printRoom.status)}</p><img src="data:image/png;base64,${base64}" /><small>Scan to view this room's live status.</small></body></html>`;
        try {
          await Print.printAsync({ html });
        } catch (error) {
          Alert.alert('Print failed', error instanceof Error ? error.message : 'Please try again.');
        } finally {
          setPrinting(false);
          setPrintRoom(null);
        }
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [printRoom]);

  async function changeStatus(room: Room) {
    const status = nextStatus(room.status);
    setRooms((current) => current.map((item) => item.id === room.id ? { ...item, status, updated_at: new Date().toISOString() } : item));
    const { error } = await supabase.from('rooms').update({ status, updated_at: new Date().toISOString() }).eq('id', room.id).eq('user_id', user?.id);
    if (error) {
      setRooms((current) => current.map((item) => item.id === room.id ? room : item));
      Alert.alert('Status not saved', error.message);
    }
  }

  async function createRoom() {
    const name = roomName.trim();
    if (!name) {
      Alert.alert('Room name required', 'Enter a name before saving.');
      return;
    }
    if (!webAppUrl) {
      Alert.alert('Web URL missing', 'Set EXPO_PUBLIC_WEB_APP_URL in mobile/.env.');
      return;
    }
    if (!user) return;
    setSaving(true);
    const { data, error } = await supabase.from('rooms')
      .insert({ user_id: user.id, name, status: newStatus })
      .select('id,user_id,name,status,updated_at').single();
    setSaving(false);
    if (error || !data) {
      Alert.alert('Room not saved', error?.message ?? 'Please try again.');
      return;
    }
    const room = data as Room;
    setRooms((current) => [room, ...current]);
    setRoomName('');
    setNewStatus('Available');
    setShowCreate(false);
    setPrintRoom(room);
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert('Could not sign out', error.message);
  }

  if (!authReady) return <LoadingScreen />;
  if (!user) return <AuthScreen />;

  const qrTarget = printRoom ?? previewRoom;
  const qrValue = qrTarget && webAppUrl ? `${webAppUrl}/room/${qrTarget.id}` : '';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>ROOM STATUS / CONTROL</Text>
          <Text style={styles.title}>Your rooms</Text>
        </View>
        <Pressable onPress={signOut} accessibilityLabel="Sign out" style={styles.iconButton}>
          <Ionicons name="log-out-outline" size={21} color={colors.muted} />
        </Pressable>
      </View>
      {loadingRooms ? <LoadingScreen /> : (
        <ScrollView contentContainerStyle={styles.roomList}>
          {rooms.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="radio-outline" size={38} color={colors.cyan} />
              <Text style={styles.emptyTitle}>No rooms yet</Text>
              <Text style={styles.mutedText}>Add a room to create its live status QR.</Text>
            </View>
          ) : rooms.map((room) => {
            const option = getStatusOption(room.status);
            return (
              <View key={room.id} style={styles.roomCard}>
                <View style={styles.cardTop}>
                  <View style={styles.roomGlyph}><Ionicons name="radio-outline" size={18} color={colors.cyan} /></View>
                  <View style={styles.roomHeading}>
                    <Text numberOfLines={1} style={styles.roomName}>{room.name}</Text>
                    <Text style={styles.mutedText}>Updated {formatTime(room.updated_at)}</Text>
                  </View>
                  <Pressable onPress={() => changeStatus(room)} accessibilityLabel={`Change ${room.name} status`} style={styles.cycleButton}>
                    <Ionicons name="sync-outline" size={18} color={colors.cyan} />
                  </Pressable>
                </View>
                <View style={styles.cardBottom}>
                  <View style={[styles.statusPill, { borderColor: `${option.color}70`, backgroundColor: `${option.color}16` }]}>
                    <Ionicons name={option.icon} size={17} color={option.color} />
                    <Text style={[styles.statusText, { color: option.color }]}>{room.status}</Text>
                  </View>
                  <Pressable onPress={() => setPreviewRoom(room)} style={styles.qrButton}>
                    <Ionicons name="qr-code-outline" size={17} color={colors.background} />
                    <Text style={styles.qrButtonText}>Room QR</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
      <Pressable onPress={() => setShowCreate(true)} style={styles.addButton} accessibilityLabel="Add room">
        <Ionicons name="add" size={29} color={colors.background} />
      </Pressable>

      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeading}>
              <Text style={styles.title}>Create room</Text>
              <Pressable onPress={() => setShowCreate(false)} accessibilityLabel="Close" style={styles.iconButton}>
                <Ionicons name="close" size={21} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.label}>ROOM NAME</Text>
            <TextInput value={roomName} onChangeText={setRoomName} placeholder="e.g. Studio 04" placeholderTextColor={colors.muted} style={styles.input} maxLength={70} />
            <Text style={styles.label}>INITIAL STATUS</Text>
            <View style={styles.statusChoices}>
              {STATUSES.map((option) => {
                const selected = newStatus === option.label;
                return (
                  <Pressable key={option.label} onPress={() => setNewStatus(option.label)} style={[styles.statusChoice, selected && { borderColor: option.color, backgroundColor: `${option.color}18` }]}>
                    <Ionicons name={option.icon} size={19} color={option.color} />
                    <Text style={[styles.choiceText, selected && { color: colors.text }]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable disabled={saving} onPress={createRoom} style={[styles.primaryButton, saving && styles.disabled]}>
              {saving ? <ActivityIndicator color={colors.background} /> : <Text style={styles.primaryButtonText}>Save room</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!previewRoom} transparent animationType="fade" onRequestClose={() => setPreviewRoom(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.qrSheet}>
            <View style={styles.sheetHeading}>
              <Text style={styles.roomName}>{previewRoom?.name}</Text>
              <Pressable onPress={() => setPreviewRoom(null)} accessibilityLabel="Close QR code" style={styles.iconButton}>
                <Ionicons name="close" size={21} color={colors.muted} />
              </Pressable>
            </View>
            {previewRoom && qrValue ? <QRCode value={`${webAppUrl}/room/${previewRoom.id}`} size={220} /> : null}
            <Text style={styles.mutedText}>Scan to view this room's live status.</Text>
            <Pressable onPress={() => { setPrintRoom(previewRoom); setPreviewRoom(null); }} style={styles.primaryButton}>
              <Ionicons name="print-outline" size={18} color={colors.background} />
              <Text style={styles.primaryButtonText}>{printing ? 'Preparing…' : 'Print QR'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {printRoom && qrValue ? (
        <View pointerEvents="none" style={styles.hiddenQr}>
          <QRCode value={qrValue} size={260} getRef={(node) => { qrRef.current = node as unknown as QrHandle; }} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function AuthScreen() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const result = creating
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) Alert.alert(creating ? 'Account not created' : 'Sign in failed', result.error.message);
    else if (creating && !result.data.session) Alert.alert('Check your inbox', 'Confirm your email address, then sign in.');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView style={styles.authWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.brandMark}><Ionicons name="scan-outline" size={27} color={colors.cyan} /></View>
        <Text style={styles.eyebrow}>ROOM STATUS / CONNECT</Text>
        <Text style={styles.authTitle}>Room Status{ '\n' }<Text style={styles.accent}>QR</Text></Text>
        <Text style={styles.authSubtitle}>Manage rooms. Share status instantly.</Text>
        <View style={styles.authCard}>
          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={styles.input} />
          <Text style={styles.label}>PASSWORD</Text>
          <TextInput value={password} onChangeText={setPassword} placeholder="At least 6 characters" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} />
          <Pressable disabled={busy} onPress={submit} style={[styles.primaryButton, styles.authSubmit, busy && styles.disabled]}>
            {busy ? <ActivityIndicator color={colors.background} /> : <Text style={styles.primaryButtonText}>{creating ? 'Create account' : 'Sign in'}</Text>}
          </Pressable>
          <Pressable onPress={() => setCreating((current) => !current)} style={styles.toggleAuth}>
            <Text style={styles.mutedText}>{creating ? 'Already have an account? ' : 'New here? '}</Text>
            <Text style={styles.toggleText}>{creating ? 'Sign in' : 'Create account'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function LoadingScreen() {
  return <View style={[styles.safe, styles.loading]}><ActivityIndicator color={colors.cyan} size="large" /></View>;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  loading: { alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 21, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: colors.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8, marginBottom: 8 },
  title: { color: colors.text, fontSize: 25, fontWeight: '700' },
  iconButton: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  roomList: { paddingHorizontal: 18, paddingBottom: 110, gap: 12 },
  roomCard: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roomGlyph: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#00F0FF12', alignItems: 'center', justifyContent: 'center' },
  roomHeading: { flex: 1 },
  roomName: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  mutedText: { color: colors.muted, fontSize: 12 },
  cycleButton: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, borderColor: '#00F0FF45', alignItems: 'center', justifyContent: 'center' },
  cardBottom: { marginTop: 16, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  statusText: { fontSize: 12, fontWeight: '700' },
  qrButton: { backgroundColor: colors.cyan, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 6 },
  qrButtonText: { color: colors.background, fontSize: 12, fontWeight: '700' },
  addButton: { position: 'absolute', right: 22, bottom: 26, width: 58, height: 58, borderRadius: 18, backgroundColor: colors.cyan, alignItems: 'center', justifyContent: 'center', elevation: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 76, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 8 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#000000A8' },
  sheet: { backgroundColor: colors.panel, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: colors.border, padding: 22, paddingBottom: 34 },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  label: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginBottom: 9 },
  input: { color: colors.text, backgroundColor: '#0B111D', borderWidth: 1, borderColor: '#34445A', borderRadius: 10, height: 50, paddingHorizontal: 14, marginBottom: 20, fontSize: 15 },
  statusChoices: { gap: 8, marginBottom: 22 },
  statusChoice: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12 },
  choiceText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  primaryButton: { height: 50, borderRadius: 10, backgroundColor: colors.cyan, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryButtonText: { color: colors.background, fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  qrSheet: { backgroundColor: colors.panel, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 20, marginHorizontal: 24, alignItems: 'center', gap: 18 },
  hiddenQr: { position: 'absolute', left: -1000, top: -1000, opacity: 0 },
  authWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 35 },
  brandMark: { width: 52, height: 52, borderWidth: 1, borderColor: '#00F0FF80', backgroundColor: '#00F0FF12', borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 25 },
  authTitle: { color: colors.text, fontSize: 43, lineHeight: 48, fontWeight: '800', marginBottom: 9 },
  accent: { color: colors.cyan },
  authSubtitle: { color: colors.muted, fontSize: 14, marginBottom: 27 },
  authCard: { backgroundColor: '#121A28CC', borderColor: '#263A4E', borderWidth: 1, borderRadius: 16, padding: 18 },
  authSubmit: { marginTop: 2 },
  toggleAuth: { flexDirection: 'row', justifyContent: 'center', paddingTop: 19 },
  toggleText: { color: colors.emerald, fontWeight: '700', fontSize: 12 },
});