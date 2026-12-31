import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ReactFlow, ReactFlowProvider, applyNodeChanges, useReactFlow, type NodeChange } from '@xyflow/react'
import qrcode from 'qrcode-generator'
import { CARD_H, CARD_W, Card, describe, type CardNode } from './CardShape'
import { API_URL, extractExif, shrink, type ModelReading } from './reading'
import { mixFor } from './music'
import { play, startSound, stopSound } from './sound'
import { addCard, playingCards, removeCards, toggleMute } from './canvas'
import { Camera, hasLiveCamera } from './Camera'

import {
  cards,
  createRoom,
  getName,
  joinRoom,
  newRoomId,
  onPeers,
  peerNames,
  pendingPhotos,
  photos,
  randomName,
  roomFromUrl,
  setName,
} from './room'
import { dismissToast, toast, useToast } from './toast'
import {
  BackIcon,
  CameraIcon,
  CloseIcon,
  MuteIcon,
  SoundIcon,
  TrashIcon,
  CodeIcon,
  CopyIcon,
  GalleryIcon,
  MoreIcon,
  PeopleIcon,
  PhotoIcon,
  PlayIcon,
  PlusIcon,
  StopIcon,
} from './icons'

// Three.js arrives in its own chunk, after the join sheet is already usable.
const FridgeIntro = lazy(() => import('./FridgeIntro'))

type Sample = {
  file: string
  credit: { name: string; profile: string; photo: string }
  readings: Record<string, ModelReading>
}

// Which model reads photos. Jev by default; switch it from the Options menu.
let currentModel = localStorage.getItem('thaalam-model') ?? 'jev'

const DEV = new URLSearchParams(location.search).has('dev')

// Gallery links add ?view=1: look and listen, no editing.
const VIEW_ONLY = new URLSearchParams(location.search).has('view')

// A shared link drops you straight into its room.
const initialRoom = roomFromUrl()
if (initialRoom) joinRoom(initialRoom)

// Tiny store so the bars can show what's playing.
type Mix = { code: string; bpm: number; mood: string; count: number; total: number }
let mix: Mix = { code: '', bpm: 0, mood: '', count: 0, total: 0 }
const mixListeners = new Set<() => void>()
const useMix = () => useSyncExternalStore((l) => (mixListeners.add(l), () => mixListeners.delete(l)), () => mix)

type SoundState = 'off' | 'loading' | 'on'
let sound: SoundState = 'off'
const soundListeners = new Set<() => void>()
const useSound = () => useSyncExternalStore((l) => (soundListeners.add(l), () => soundListeners.delete(l)), () => sound)

const nodeTypes = { card: Card }

// Half-size of the area new cards land in, in canvas units around the middle of the door.
const REGION = { w: 460, h: 520 }

// Where the most readable cards are, so a phone can open on the busy part of the door.
// Cards stacked on top of each other don't count extra: you can't read them anyway.
function densest(points: { x: number; y: number }[]) {
  let best = points[0]
  let most = -1
  const stacked = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.abs(a.x - b.x) < CARD_W * 0.6 && Math.abs(a.y - b.y) < CARD_H * 0.6
  for (const p of points) {
    const near = points.filter((q) => (q === p || !stacked(p, q)) && Math.hypot(q.x - p.x, q.y - p.y) < 420).length
    if (near > most) {
      best = p
      most = near
    }
  }
  return best
}

// Rebuild the flow's nodes from the shared doc, keeping local UI state (selection, drag, size).
function nodesFromDoc(prev: CardNode[]): CardNode[] {
  const old = new Map(prev.map((n) => [n.id, n]))
  return Array.from(cards.values()).map((c) => ({
    ...old.get(c.id),
    id: c.id,
    type: 'card',
    position: { x: c.x, y: c.y },
    data: c,
    ariaLabel: describe(c).label,
  }))
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName))

function Board() {
  const flow = useReactFlow<CardNode>()
  const [nodes, setNodes] = useState<CardNode[]>(() => nodesFromDoc([]))
  const soundState = useSound()
  const [joined, setJoined] = useState(VIEW_ONLY)
  // The 3D fridge: 'off' once gone, 'loading' until its first frame, then 'shown'.
  const [fridge, setFridge] = useState<'loading' | 'shown' | 'off'>(VIEW_ONLY ? 'off' : 'loading')
  const fitted = useRef(false)
  const m = useMix()

  useEffect(() => {
    let timer = 0
    const refresh = () => {
      setNodes(nodesFromDoc)
      // The first time a room's cards arrive, frame them.
      if (!fitted.current && cards.size > 0) {
        fitted.current = true
        // After React Flow measures the nodes. Phones open on the busiest part at a readable size
        // (pan for the rest); wider screens fit the whole door.
        setTimeout(() => {
          if (innerWidth < 640) {
            const c = densest(Array.from(cards.values()).map((c) => ({ x: c.x + CARD_W / 2, y: c.y + CARD_H / 2 })))
            flow.setCenter(c.x, c.y, { zoom: 0.72 })
          } else flow.fitView({ padding: { top: '96px', bottom: '120px', left: '4%', right: '4%' }, maxZoom: 1, minZoom: 0.4 }) // clear of both bars
        }, 80)
      }
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const playing = playingCards()
        const m = mixFor(playing)
        mix = { code: m.code, bpm: m.bpm, mood: m.mood ?? '', count: playing.length, total: cards.size }
        mixListeners.forEach((l) => l())
        if (sound === 'on') play(m.code)
      }, 120)
    }
    cards.observe(refresh)
    refresh()
    return () => cards.unobserve(refresh)
  }, [flow])

  const setSound = (s: SoundState) => {
    sound = s
    soundListeners.forEach((l) => l())
  }
  const startPlaying = useCallback(async () => {
    setSound('loading')
    try {
      await startSound()
      setSound('on')
      play(mix.code)
    } catch (e) {
      console.error(e)
      setSound('off')
      toast("Couldn't load the sounds. Check your connection and press play again.", { tone: 'error' })
    }
  }, [])
  const toggleSound = useCallback(() => {
    if (sound === 'on') {
      stopSound()
      setSound('off')
    } else if (sound === 'off') startPlaying()
  }, [startPlaying])

  // View-only links skip the join sheet, so no gesture ever starts the audio — browsers
  // require one. A view link exists to listen, so the first tap anywhere plays the loop.
  useEffect(() => {
    if (!VIEW_ONLY) return
    addEventListener('pointerdown', startPlaying, { once: true })
    return () => removeEventListener('pointerdown', startPlaying)
  }, [startPlaying])

  const onNodesChange = useCallback((changes: NodeChange<CardNode>[]) => {
    const kept = changes.filter((ch) => ch.type !== 'remove')
    setNodes((n) => applyNodeChanges(kept, n))
    removeCards(changes.flatMap((ch) => (ch.type === 'remove' ? [ch.id] : [])))
    for (const ch of changes) {
      if (ch.type === 'position' && ch.position) {
        const c = cards.get(ch.id)
        if (c) cards.set(ch.id, { ...c, x: ch.position.x, y: ch.position.y })
      }
    }
  }, [])

  // New photos land somewhere free on the fridge: never on top of another card, and inside
  // a portrait-friendly region so a phone at a readable zoom can see most of the door.
  const landingSpot = useCallback(() => {
    const taken = Array.from(cards.values()).map((c) => ({ x: c.x + CARD_W / 2, y: c.y + CARD_H / 2 }))
    const free = (p: { x: number; y: number }) =>
      taken.every((t) => Math.abs(t.x - p.x) > CARD_W * 1.1 || Math.abs(t.y - p.y) > CARD_H * 1.05)
    const pick = (x0: number, x1: number, y0: number, y1: number) => ({
      x: x0 + Math.random() * Math.max(0, x1 - x0),
      y: y0 + Math.random() * Math.max(0, y1 - y0),
    })

    // First try what you can see (between the bars), clipped to the shared region.
    const zoom = flow.getZoom()
    const tl = flow.screenToFlowPosition({ x: (CARD_W / 2) * zoom, y: 80 + (CARD_H / 2) * zoom })
    const br = flow.screenToFlowPosition({ x: innerWidth - (CARD_W / 2) * zoom, y: innerHeight - 110 - (CARD_H / 2) * zoom })
    const x0 = Math.max(tl.x, -REGION.w), x1 = Math.min(br.x, REGION.w)
    const y0 = Math.max(tl.y, -REGION.h), y1 = Math.min(br.y, REGION.h)
    if (x1 > x0 && y1 > y0) {
      for (let i = 0; i < 40; i++) {
        const p = pick(x0, x1, y0, y1)
        if (free(p)) return p
      }
    }
    // Nothing free in view: widen the search across the door, then bring that spot into view.
    for (let i = 0; i < 300; i++) {
      const grow = 1 + i / 60
      const p = pick(-REGION.w * grow, REGION.w * grow, -REGION.h * grow, REGION.h * grow)
      if (free(p)) {
        flow.setCenter(p.x, p.y, { zoom, duration: 300 })
        return p
      }
    }
    return pick(-REGION.w, REGION.w, -REGION.h, REGION.h)
  }, [flow])

  const addFiles = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      const images = files.filter((f) => f.type.startsWith('image/'))
      if (files.length && !images.length) toast('Only photos can go on the fridge.', { tone: 'error' })
      for (const [i, file] of images.entries()) {
        const spot = at ? { x: at.x + i * 24, y: at.y + i * 24 } : landingSpot()
        // Read coarse EXIF hints BEFORE shrink() re-encodes through <canvas> and strips metadata.
        const [exif, shrunk] = await Promise.all([extractExif(file), shrink(file)])
        addCard(shrunk, null, spot, currentModel, exif)
      }
    },
    [landingSpot]
  )

  const addSample = useCallback(
    async (s: Sample) => {
      addCard(await shrink(await (await fetch(`/samples/${s.file}`)).blob()), s.readings[currentModel] ?? null, landingSpot(), currentModel)
    },
    [landingSpot]
  )

  // Pasted images land in the middle of the screen.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (VIEW_ONLY) return
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length) addFiles(files)
    }
    addEventListener('paste', onPaste)
    return () => removeEventListener('paste', onPaste)
  }, [addFiles])

  // Keyboard: Space plays or stops, M mutes the selected cards.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!joined || typing(e.target) || document.querySelector('.sheet')) return
      if (e.key === ' ') {
        e.preventDefault()
        toggleSound()
      } else if (!VIEW_ONLY && (e.key === 'm' || e.key === 'M')) {
        flow.getNodes().filter((n) => n.selected).forEach((n) => toggleMute(n.id))
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [flow, joined, toggleSound])

  return (
    <div
      className={`app${nodes.some((n) => n.selected) ? ' has-selection' : ''}${fridge === 'shown' ? ' has-fridge' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!VIEW_ONLY) addFiles(Array.from(e.dataTransfer.files), flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
      }}
    >
      <ReactFlow
        nodes={nodes}
        onNodesChange={onNodesChange}
        nodeTypes={nodeTypes}
        defaultViewport={{ x: innerWidth / 2, y: innerHeight * 0.45, zoom: 1 }}
        minZoom={0.3}
        maxZoom={2}
        zoomOnDoubleClick={false}
        nodesDraggable={!VIEW_ONLY}
        elementsSelectable={!VIEW_ONLY}
        deleteKeyCode={VIEW_ONLY ? null : ['Backspace', 'Delete']}
        attributionPosition="top-right"
        aria-label="Fridge door with photo cards"
      />
      <TopBar />
      {!VIEW_ONLY && (
        <SelectionBar nodes={nodes} onDone={() => flow.setNodes((ns) => ns.map((n) => ({ ...n, selected: false })))} />
      )}
      <BottomBar soundState={soundState} onToggleSound={toggleSound} onFiles={addFiles} onSample={addSample} />
      {m.total === 0 && joined && !VIEW_ONLY && <EmptyHint />}
      <ToastView />
      {fridge !== 'off' && (
        <Suspense fallback={null}>
          <FridgeIntro fly={joined} onReady={() => setFridge('shown')} onDone={() => setFridge('off')} />
        </Suspense>
      )}
      {!joined && (
        <JoinSheet
          onJoin={(withSound) => {
            setJoined(true)
            if (withSound) startPlaying()
          }}
        />
      )}
    </div>
  )
}

// Tapping a card shows its actions here, above the bottom bar: in thumb reach, never off-screen.
function SelectionBar({ nodes, onDone }: { nodes: CardNode[]; onDone: () => void }) {
  const picked = nodes.filter((n) => n.selected && n.data.status === 'ready')
  if (!picked.length) return null
  const one = picked.length === 1 ? picked[0].data : null
  const info = one ? describe(one) : null
  const allMuted = picked.every((n) => n.data.muted)
  const thumb = one ? (photos.get(one.id) ?? pendingPhotos.get(one.id)) : null
  return (
    <div className="selection" role="toolbar" aria-label="Selected photo">
      {thumb && <img src={thumb} alt="" />}
      <span className="selection-name">
        <b>{info ? info.title : `${picked.length} photos`}</b>
        <span>{info ? info.line : 'selected'}</span>
        {info?.gist ? <span>{info.gist}</span> : null}
      </span>
      <button onClick={() => picked.forEach((n) => (allMuted || !n.data.muted) && toggleMute(n.id))}>
        {allMuted ? <SoundIcon size={20} /> : <MuteIcon size={20} />}
        {allMuted ? 'Unmute' : 'Mute'}
      </button>
      <button
        onClick={() => {
          removeCards(picked.map((n) => n.id))
          onDone()
        }}
      >
        <TrashIcon size={20} />
        Delete
      </button>
    </div>
  )
}

const MOOD_WORD: Record<string, string> = { calm: 'calm', happy: 'happy', tense: 'tense', festive: 'festive', melancholy: 'moody' }

function TopBar() {
  const m = useMix()
  const soundState = useSound()
  const [changed, setChanged] = useState(false)
  const prev = useRef({ bpm: 0, mood: '' })

  // A tempo or mood change stays highlighted until someone notices: a tap on the chip...
  useEffect(() => {
    const p = prev.current
    if (p.bpm && m.bpm && (p.bpm !== m.bpm || p.mood !== m.mood)) setChanged(true)
    prev.current = { bpm: m.bpm, mood: m.mood }
  }, [m.bpm, m.mood])

  // ...or until their next tap anywhere, which means they've seen it.
  useEffect(() => {
    if (!changed) return
    const clear = () => setChanged(false)
    const t = setTimeout(() => addEventListener('pointerdown', clear, { once: true }), 800)
    return () => {
      clearTimeout(t)
      removeEventListener('pointerdown', clear)
    }
  }, [changed])

  const photosWord = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`
  let text = `${m.count} playing · ${m.bpm} BPM · ${MOOD_WORD[m.mood] ?? m.mood}`
  if (!m.total) text = 'Nothing on the fridge yet'
  else if (soundState !== 'on') text = `Sound off · ${photosWord(m.total)}`
  else if (!m.count) text = `${m.total} muted · nothing playing`

  return (
    <header className="topbar">
      <Wordmark />
      <button
        className={`status${changed ? ' changed' : ''}`}
        onClick={() => setChanged(false)}
        aria-label={changed ? `${text}. The mix just changed.` : text}
      >
        {text}
      </button>
      <div className="sr-only" aria-live="polite">
        {text}
      </div>
    </header>
  )
}

const WORD_COLORS = ['--kick', '--bass', '--percussion', '--chords', '--texture', '--melody', '--kick']

function Wordmark() {
  return (
    <a className="wordmark" href="/" aria-label="Thaalam">
      {'thaalam'.split('').map((ch, i) => (
        <span key={i} style={{ color: `var(${WORD_COLORS[i]})` }} aria-hidden="true">
          {ch}
        </span>
      ))}
    </a>
  )
}

function EmptyHint() {
  return (
    <p className="empty-hint">
      Stick a photo on the fridge.
      <span>Each photo plays one part of the loop.</span>
    </p>
  )
}

function usePeers() {
  const [names, setNames] = useState(peerNames)
  const [room, setRoom] = useState(initialRoom)
  useEffect(() => {
    let known = peerNames()
    setNames(known)
    return onPeers(() => {
      const now = peerNames()
      // Announce people once they've joined with a name, not when their page first connects.
      for (const [client, name] of now) {
        if (name !== 'Someone' && (known.get(client) ?? 'Someone') === 'Someone') toast(`${name} joined`, { ms: 3000 })
      }
      known = now
      setNames(now)
    })
  }, [room])
  return { names: Array.from(names.values()), room, setRoom }
}

type Sheet = null | 'add' | 'invite' | 'share' | 'more' | 'code' | 'newroom'

function BottomBar({
  soundState,
  onToggleSound,
  onFiles,
  onSample,
}: {
  soundState: SoundState
  onToggleSound: () => void
  onFiles: (files: File[]) => void
  onSample: (s: Sample) => void
}) {
  const [sheet, setSheet] = useState<Sheet>(null)
  const peers = usePeers()
  const here = peers.names.length + 1
  const close = () => setSheet(null)

  // The bar grows with the canvas, one next step at a time: add a photo, then invite someone to
  // hear it, then share it publicly. A canvas with a room was already shared with someone (you
  // invited, or you came in through a link). Hidden steps stay in the More menu.
  const { total } = useMix()
  const hasPhotos = total > 0
  const inRoom = !!peers.room
  const showInvite = hasPhotos || inRoom
  const showShare = hasPhotos && inRoom

  return (
    <>
      <nav className="bottombar" aria-label="Controls">
        <button
          className={`play ${soundState}${hasPhotos ? '' : ' idle'}`}
          onClick={onToggleSound}
          disabled={soundState === 'loading'}
          aria-label={soundState === 'on' ? 'Stop' : soundState === 'loading' ? 'Loading sounds' : 'Play'}
        >
          {soundState === 'on' ? <StopIcon size={24} /> : <PlayIcon size={24} />}
        </button>
        {VIEW_ONLY ? (
          <>
            <span className="view-note">
              {soundState === 'loading' ? 'Loading sounds…' : soundState === 'on' ? 'View only' : 'Tap anywhere to listen'}
            </span>
            <a className="bar-btn" href="/">
              Make your own
            </a>
          </>
        ) : soundState === 'loading' ? (
          <span className="loading-note">Loading sounds…</span>
        ) : (
          <button className={`bar-btn${hasPhotos ? '' : ' go'}`} onClick={() => setSheet('add')}>
            <PlusIcon size={20} />
            {hasPhotos ? (
              <>
                Add<span className="wide-only">photo</span>
              </>
            ) : (
              'Add photo'
            )}
          </button>
        )}
        {!VIEW_ONLY && (
          <>
            {showInvite && (
              <button className={`bar-btn invite arrive${inRoom ? '' : ' next'}`} onClick={() => setSheet('invite')}>
                <PeopleIcon size={20} />
                {here > 1 ? (
                  <>
                    Invite <span className="wide-only">· {here} here</span>
                    <span className="narrow-only">· {here}</span>
                  </>
                ) : (
                  'Invite'
                )}
              </button>
            )}
            {showShare && (
              <button className="bar-btn share arrive" onClick={() => setSheet('share')} aria-label="Share in the public gallery">
                <GalleryIcon size={20} />
                Share
              </button>
            )}
            <button className="bar-btn icon" onClick={() => setSheet(sheet === 'more' ? null : 'more')} aria-label="More" aria-expanded={sheet === 'more'}>
              <MoreIcon size={22} />
            </button>
          </>
        )}
      </nav>
      {DEV && (
        <button
          className="debug-code"
          onClick={() => setSheet(sheet === 'code' ? null : 'code')}
          aria-label="See the generated Strudel code"
          title="See the code"
        >
          <CodeIcon size={18} />
        </button>
      )}
      {sheet === 'more' && (
        <MoreMenu
          onClose={close}
          onInvite={showInvite ? undefined : () => setSheet('invite')}
          onShare={showShare || !hasPhotos ? undefined : () => setSheet('share')}
          onNewRoom={() => setSheet('newroom')}
        />
      )}
      {sheet === 'add' && <AddSheet onClose={close} onFiles={onFiles} onSample={onSample} />}
      {sheet === 'invite' && <InviteSheet onClose={close} peers={peers} />}
      {sheet === 'share' && <ShareSheet onClose={close} peers={peers} />}
      {sheet === 'code' && <CodeSheet onClose={close} />}
      {sheet === 'newroom' && <NewRoomSheet onClose={close} />}
    </>
  )
}

// A bottom sheet on phones, a centred panel on wider screens. Esc or the backdrop closes it.
function SheetFrame({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[data-autofocus], button, input')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function AddSheet({ onClose, onFiles, onSample }: { onClose: () => void; onFiles: (f: File[]) => void; onSample: (s: Sample) => void }) {
  const [samples, setSamples] = useState<Sample[] | null>(null)
  const [camera, setCamera] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const captureRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    fetch('/samples/samples.json')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSamples)
      .catch(() => setSamples([]))
  }, [])
  const scene = (file: string) => file.replace(/\.\w+$/, '')
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFiles(Array.from(e.target.files ?? []))
    e.target.value = ''
    onClose()
  }
  return (
    <SheetFrame title="Add a photo" onClose={onClose}>
      <button className="big-btn" data-autofocus onClick={() => fileRef.current?.click()}>
        <PhotoIcon size={22} />
        Choose photos
      </button>
      <button className="big-btn" onClick={() => (hasLiveCamera() ? setCamera(true) : captureRef.current?.click())}>
        <CameraIcon size={22} />
        Take a photo
      </button>
      <p className="hint">Or drop or paste photos anywhere on the fridge.</p>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={picked} />
      <input ref={captureRef} type="file" accept="image/*" capture="environment" hidden onChange={picked} />
      {camera && (
        <Camera
          onClose={() => setCamera(false)}
          onShot={(blob) => {
            setCamera(false)
            onFiles([new File([blob], 'camera.jpg', { type: blob.type || 'image/jpeg' })])
            onClose()
          }}
        />
      )}
      <h3>Try a sample</h3>
      {samples === null ? (
        <p className="hint">Loading samples…</p>
      ) : samples.length === 0 ? (
        <p className="hint">Samples aren't available right now.</p>
      ) : (
        <div className="samples">
          {samples.map((s) => (
            <button
              key={s.file}
              className="sample"
              onClick={() => {
                onSample(s)
                onClose()
              }}
              aria-label={`Add the ${scene(s.file)} sample photo`}
            >
              <img src={`/samples/${s.file}`} alt="" />
              <span>{scene(s.file)}</span>
            </button>
          ))}
        </div>
      )}
      <a className="credit" href="/samples/CREDITS.md" target="_blank" rel="noreferrer">
        Sample photos from Unsplash
      </a>
    </SheetFrame>
  )
}

function Qr({ text }: { text: string }) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const cells: string[] = []
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(`M${c} ${r}h1v1h-1z`)
  return (
    <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR code for the room link">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      <path d={cells.join('')} fill="currentColor" />
    </svg>
  )
}

// Inviting and sharing both need a room: opening either turns a solo canvas into one,
// and whatever is on it carries over.
function useEnsureRoom({ room, setRoom }: ReturnType<typeof usePeers>) {
  useEffect(() => {
    if (!room) setRoom(createRoom())
  }, [room, setRoom])
  return room
}

// Private: people with the link or QR join this canvas.
function InviteSheet({ onClose, peers }: { onClose: () => void; peers: ReturnType<typeof usePeers> }) {
  const room = useEnsureRoom(peers)
  const [copied, setCopied] = useState(false)
  const link = room ? location.href : ''

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast("Couldn't copy automatically. Copy the address bar instead.")
    }
  }

  return (
    <SheetFrame title="Invite friends" onClose={onClose}>
      {room && (
        <div className="invite-grid">
          <Qr text={link} />
          <div>
            <p className="hint">Scan this, or send the link. Anyone with it can add, move and mute photos.</p>
            <button className="copy wide" onClick={copy} data-autofocus>
              <CopyIcon size={18} />
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
        </div>
      )}
      <h3>Here now</h3>
      <ul className="people">
        <li className="me">{getName() || 'You'} (you)</li>
        {peers.names.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
      <p className="hint after-people">Only people with the link can find this canvas. To let anyone look and listen, use Share.</p>
    </SheetFrame>
  )
}

// Public: list the canvas in the gallery, where anyone can open it.
function ShareSheet({ onClose, peers }: { onClose: () => void; peers: ReturnType<typeof usePeers> }) {
  const room = useEnsureRoom(peers)
  const { total } = useMix()
  const [isPublic, setIsPublic] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const [canvasName, setCanvasName] = useState('')

  useEffect(() => {
    if (!room) return
    fetch(`${API_URL}/api/rooms/${room}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((s) => {
        setIsPublic(!!s.published)
        if (s.name) setCanvasName(s.name)
      })
      .catch(() => setFailed(true))
  }, [room])

  const setListing = async (publish: boolean) => {
    try {
      const r = await fetch(`${API_URL}/api/rooms/${room}/${publish ? 'publish' : 'unpublish'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: canvasName.trim() }),
      })
      if (!r.ok) throw new Error(`${r.status}`)
      setIsPublic(publish)
      toast(publish ? 'Shared in the public gallery.' : 'Removed from the public gallery.')
    } catch {
      toast("Couldn't reach the server, so nothing changed. Try again in a moment.", { tone: 'error' })
    }
  }

  return (
    <SheetFrame title="Share in the public gallery" onClose={onClose}>
      {failed ? (
        <p className="hint">Couldn't check whether this canvas is shared. Check your connection and open Share again.</p>
      ) : isPublic === null ? (
        <p className="hint">Checking…</p>
      ) : isPublic ? (
        <div className="publish">
          <p>
            <b>{canvasName || 'This canvas'} is in the public gallery.</b> Anyone can open it and hear it — view only.
          </p>
          <div className="row">
            <a className="primary-btn" href="/gallery">
              See the gallery
            </a>
            <button className="text-btn" onClick={() => setListing(false)}>
              Remove from gallery
            </button>
          </div>
        </div>
      ) : (
        <div className="publish">
          <p>
            Anyone visiting the gallery can open this canvas and hear it — it's view only, so your photos stay as you
            left them. The names of people who added photos are shown with it. You can remove it any time.
          </p>
          <label className="canvas-name">
            Name in the gallery (optional)
            <input
              value={canvasName}
              onChange={(e) => setCanvasName(e.target.value)}
              placeholder="e.g. Friday night jam"
              maxLength={80}
              data-autofocus
            />
          </label>
          {total ? (
            <button className="primary-btn" onClick={() => setListing(true)}>
              <GalleryIcon size={20} />
              Share publicly
            </button>
          ) : (
            <p className="hint">Add a photo first. An empty fridge has nothing to hear.</p>
          )}
        </div>
      )}
    </SheetFrame>
  )
}

// Invite and Share live here until the bar has room for them (see BottomBar).
function MoreMenu({
  onClose,
  onInvite,
  onShare,
  onNewRoom,
}: {
  onClose: () => void
  onInvite?: () => void
  onShare?: () => void
  onNewRoom: () => void
}) {
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState(currentModel)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    if (DEV)
      fetch(`${API_URL}/api/health`)
        .then((r) => r.json())
        .then((h: { default: string; models: string[] }) => setModels(h.models))
        .catch(() => setModels([]))
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
  const pickModel = (m: string) => {
    currentModel = m
    localStorage.setItem('thaalam-model', m)
    setModel(m)
  }
  return (
    <>
      <div className="menu-backdrop" onClick={onClose} />
      <div className="menu" role="menu">
        {onInvite && (
          <button role="menuitem" onClick={onInvite}>
            <PeopleIcon size={20} />
            Invite friends
          </button>
        )}
        {onShare && (
          <button role="menuitem" onClick={onShare}>
            <GalleryIcon size={20} />
            Share in the public gallery
          </button>
        )}
        <a role="menuitem" href="/gallery">
          <GalleryIcon size={20} />
          Public gallery
        </a>
        <button role="menuitem" onClick={onNewRoom}>
          <PlusIcon size={20} />
          New room
        </button>
        {DEV && (
          <label className="model">
            Model
            <select value={model} onChange={(e) => pickModel(e.target.value)}>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m === 'jev' ? 'Jev' : m === 'vegaml' ? 'vegaml (local)' : m}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </>
  )
}

// New room = a fresh empty fridge at a new link. Confirm first so nobody loses this canvas by a stray tap.
function NewRoomSheet({ onClose }: { onClose: () => void }) {
  return (
    <SheetFrame title="Start a new room?" onClose={onClose}>
      <p className="hint">
        You'll get a fresh empty fridge at a new link. This canvas isn't deleted — it stays at its
        current link for anyone who has it.
      </p>
      <div className="row">
        <button className="primary-btn" onClick={() => (location.href = `/?room=${newRoomId()}`)}>
          <PlusIcon size={20} />
          New room
        </button>
        <button className="text-btn" onClick={onClose}>
          Stay here
        </button>
      </div>
    </SheetFrame>
  )
}

function CodeSheet({ onClose }: { onClose: () => void }) {
  const m = useMix()
  // The pulse hooks are plumbing, not music; hide them so the pattern reads.
  const code = m.code.replace(/\.onTrigger\(hit\('[^']+'\), false\)/g, '')
  return (
    <SheetFrame title="The loop as Strudel code" onClose={onClose}>
      <p className="hint">This is the pattern your fridge is playing. It updates as photos change.</p>
      <pre className="code">{code || '// Nothing is playing yet.'}</pre>
    </SheetFrame>
  )
}

function JoinSheet({ onJoin }: { onJoin: (withSound: boolean) => void }) {
  const [name, setNameInput] = useState(getName)
  const [suggestion] = useState(randomName)
  const inRoom = !!initialRoom
  const join = (withSound: boolean) => {
    setName(name || suggestion)
    onJoin(withSound)
  }
  return (
    <div className="sheet-backdrop join">
      <form
        className="sheet join-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-title"
        onSubmit={(e) => {
          e.preventDefault()
          join(true)
        }}
      >
        <Wordmark />
        <h1 id="join-title">{inRoom ? 'Join the jam' : 'Make music from your photos'}</h1>
        <p className="lede">Stick photos on the fridge. Each one plays a part, and they all play together.</p>
        <label className="name-field">
          Your name
          <input
            value={name}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder={suggestion}
            maxLength={24}
            autoComplete="nickname"
            autoFocus
          />
        </label>
        <button className="primary-btn wide" type="submit">
          <PlayIcon size={20} />
          {inRoom ? 'Join the jam' : 'Start jamming'}
        </button>
        <button className="text-btn" type="button" onClick={() => join(false)}>
          Look around without sound
        </button>
        {!inRoom && <GalleryPreview />}
        <p className="fine">
          Photos you add are shared with everyone in the room and read by an AI model. No nudity or profanity. Canvases are
          kept, and sharing one in the public gallery lets anyone open it.
        </p>
      </form>
    </div>
  )
}

function ToastView() {
  const t = useToast()
  if (!t) return null
  return (
    <div className={`toast${t.tone === 'error' ? ' error' : ''}`} role={t.tone === 'error' ? 'alert' : 'status'} key={t.id}>
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action!.run()
            dismissToast()
          }}
        >
          {t.action.label}
        </button>
      )}
      <button className="icon-btn" onClick={dismissToast} aria-label="Dismiss">
        <CloseIcon size={16} />
      </button>
    </div>
  )
}

type GalleryRoom = {
  room: string
  at: number
  cards: number
  previews: string[]
  names?: string[]
  mood?: string
  name?: string
}

// "Ravi", "Ravi & Asha", "Ravi, Asha & Mango Kazoo".
const joinNames = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`

const PREVIEW_MAGNETS = ['--kick', '--bass', '--percussion', '--chords']
const PREVIEW_TILT = [-5, 4, -2, 6]

// The public gallery's canvases, newest first. null while loading.
function useGallery() {
  const [rooms, setRooms] = useState<GalleryRoom[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch(`${API_URL}/api/gallery`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((g) => setRooms(g.rooms ?? []))
      .catch(() => {
        setFailed(true)
        setRooms([])
      })
  }, [])
  return { rooms, failed }
}

// One shared canvas as a little fridge door with its first photos stuck on.
function FridgeTile({ r, prints = 4 }: { r: GalleryRoom; prints?: number }) {
  const title = r.name || (r.names?.length ? joinNames(r.names) : 'A shared fridge')
  const meta = [
    r.name && r.names?.length ? `by ${joinNames(r.names)}` : '',
    MOOD_WORD[r.mood ?? ''] ?? r.mood,
    `${r.cards} ${r.cards === 1 ? 'photo' : 'photos'}`,
    new Date(r.at).toLocaleDateString(),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <a className="fridge" href={`/?room=${r.room}&view=1`}>
      <div className="mini-door">
        {r.previews.slice(0, prints).map((p, i) => (
          <span key={p} className="mini-print" style={{ rotate: `${PREVIEW_TILT[i]}deg` }}>
            <span className="mini-magnet" style={{ background: `var(${PREVIEW_MAGNETS[i]})` }} />
            <img src={p} alt="" />
          </span>
        ))}
      </div>
      <span className="fridge-meta">
        <b>{title}</b>
        <span>{meta}</span>
      </span>
    </a>
  )
}

// On the start sheet: a few canvases people shared, so a first visit can hear one before making their own.
// Hidden when the gallery is empty or unreachable; the start sheet works without it.
function GalleryPreview() {
  const { rooms } = useGallery()
  const shown = (rooms ?? []).filter((r) => r.previews.length).slice(0, 3)
  if (!shown.length) return null
  return (
    <section className="gallery-preview" aria-labelledby="preview-title">
      <div className="preview-head">
        <h2 id="preview-title">Or open one people shared</h2>
        <a href="/gallery">See all</a>
      </div>
      <ul>
        {shown.map((r) => (
          <li key={r.room}>
            <FridgeTile r={r} prints={2} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function GalleryPage() {
  const { rooms, failed } = useGallery()
  const last = localStorage.getItem('thaalam-last-room')
  return (
    <div className="gallery-page">
      <header className="gallery-head">
        <Wordmark />
        <a className="back" href={last ? `/?room=${last}` : '/'}>
          <BackIcon size={20} />
          {last ? 'Back to your canvas' : 'Start a canvas'}
        </a>
      </header>
      <h1>Public gallery</h1>
      <p className="lede">Canvases people chose to share. Open one to look around and listen.</p>
      {rooms === null ? (
        <p className="gallery-empty">Loading the gallery…</p>
      ) : failed ? (
        <p className="gallery-empty">Couldn't load the gallery. Check your connection and refresh.</p>
      ) : rooms.length === 0 ? (
        <p className="gallery-empty">Nothing here yet. On your canvas, press Share to put it here.</p>
      ) : (
        <ul className="gallery-grid">
          {rooms.map((r) => (
            <li key={r.room}>
              <FridgeTile r={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function App() {
  if (location.pathname === '/gallery') return <GalleryPage />
  return (
    <ReactFlowProvider>
      <Board />
    </ReactFlowProvider>
  )
}
