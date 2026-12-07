'use client'

import dynamic from 'next/dynamic'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import type { HomeSceneData, ModelView, SceneObject, WalkMotion } from '@/lib/home-model-types'

import Icon from './Icon'
import { Button, IconButton } from './ui/button'
import sceneStyles from './HomeModel.module.css'
import styles from './PublicHomeModel.module.css'

const HomeModelScene = dynamic(() => import('./HomeModelScene'), { ssr: false })

type SceneStatus = 'loading' | 'ready' | 'error'

const EMPTY_OBJECTS: HomeSceneData['objects'] = []
const PIPE_FILTERS = {
  all: '全屋管线',
  network: '弱电网络',
  switches: '开关灯控',
  outlets: '插座供电',
  water: '给排水',
} as const
type PipeFilter = keyof typeof PIPE_FILTERS
const PIPE_LABELS: Record<SceneObject['category'], string> = {
  visible: '施工管线',
  network: PIPE_FILTERS.network,
  diagramNetwork: PIPE_FILTERS.network,
  cabling: '藏线',
  switches: PIPE_FILTERS.switches,
  lighting: '灯位',
  outlets: PIPE_FILTERS.outlets,
  water: PIPE_FILTERS.water,
}

function isInFilter(item: SceneObject, filter: PipeFilter) {
  if (filter === 'all')
    return (
      item.kind === 'region' ||
      (item.kind === 'box' && ['visible', 'water'].includes(item.category))
    )
  return item.category === filter || (filter === 'network' && item.category === 'cabling')
}

export default function PublicHomeModel({ model }: { model: HomeSceneData }) {
  const firstRoom = model.rooms[0]?.id ?? ''
  const [selectedRoom, setSelectedRoom] = useState(firstRoom)
  const [walkRoom, setWalkRoom] = useState(firstRoom)
  const [view, setView] = useState<ModelView>({ kind: 'overview', serial: 0 })
  const [motion, setMotion] = useState<WalkMotion>(null)
  const [furniture, setFurniture] = useState(true)
  const [roomLabels, setRoomLabels] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [status, setStatus] = useState<SceneStatus>('loading')
  const [sceneAttempt, setSceneAttempt] = useState(0)
  const [mode, setMode] = useState<'home' | 'pipes'>('home')
  const [filter, setFilter] = useState<PipeFilter>('all')
  const [pipeId, setPipeId] = useState('')
  const filterRefs = useRef<Partial<Record<PipeFilter, HTMLButtonElement | null>>>({})

  const closePipeSelection = useCallback(() => {
    setPipeId('')
    requestAnimationFrame(() => filterRefs.current[filter]?.focus())
  }, [filter])

  const pipes = mode === 'pipes'
  const showPowerSupply = pipes && filter === 'outlets' && !!model.powerSupply
  const { primaryObjects, visibleObjects } = useMemo(() => {
    if (!pipes) return { primaryObjects: EMPTY_OBJECTS, visibleObjects: EMPTY_OBJECTS }
    const primaryObjects = model.objects.filter((item) => isInFilter(item, filter))
    const ids = new Set(
      primaryObjects.flatMap((item) => [
        item.id,
        ...(item.links ?? []),
        ...(item.endpointBoxes ?? []),
        item.route?.to?.object,
      ]),
    )
    if (showPowerSupply) ids.add(model.powerSupply?.box)
    return { primaryObjects, visibleObjects: model.objects.filter((item) => ids.has(item.id)) }
  }, [filter, model, pipes, showPowerSupply])
  const selectedPipe = visibleObjects.find((item) => item.id === pipeId)

  const walking = view.kind === 'walk'
  // A pending destination must not rename the room currently shown by the camera.
  const room = model.rooms.find((item) => item.id === (walking ? walkRoom : view.room))
  const wallCut = Math.min(model.referenceHeight, 1.2)

  useEffect(() => {
    const stop = () => setMotion(null)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [])

  const requestView = useCallback((kind: ModelView['kind'], roomId?: string) => {
    setBlocked(false)
    setMotion(null)
    if (kind === 'walk') setWalkRoom(roomId ?? '')
    setView((current) => ({
      kind,
      serial: current.serial + 1,
      room: roomId,
    }))
  }, [])

  const chooseRoom = useCallback(
    (roomId: string, focus = false) => {
      setSelectedRoom(roomId)
      if (focus) requestView('focus', roomId)
    },
    [requestView],
  )

  const handleSceneSelect = useCallback(
    (id: string) => {
      if (pipes) {
        if (!id.startsWith('object:')) return false
        setPipeId(id.slice(7))
        return
      }
      if (!id.startsWith('room:')) return false
      const roomId = id.slice(5)
      if (model.rooms.some((item) => item.id === roomId)) chooseRoom(roomId, true)
    },
    [chooseRoom, model.rooms, pipes],
  )

  const changeMode = (next: typeof mode) => {
    if (next === mode) return
    setMode(next)
    setFilter('all')
    setPipeId('')
    requestView('overview')
  }

  const handleRoomChange = useCallback(
    (roomId: string) => {
      if (model.rooms.some((item) => item.id === roomId)) {
        setWalkRoom(roomId)
        setSelectedRoom(roomId)
      }
    },
    [model.rooms],
  )

  const handleSceneStatus = useCallback((next: SceneStatus) => {
    setStatus(next)
    if (next !== 'ready') {
      setMotion(null)
      setBlocked(false)
    }
  }, [])

  const startMotion = (next: WalkMotion, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!walking || status !== 'ready') return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setBlocked(false)
    setMotion(next)
  }

  const stopMotion = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    setMotion(null)
  }

  const startKeyboardMotion = (next: WalkMotion, event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!walking || status !== 'ready' || (event.key !== ' ' && event.key !== 'Enter')) return
    event.preventDefault()
    setBlocked(false)
    setMotion(next)
  }

  const stopKeyboardMotion = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      setMotion(null)
    }
  }

  const retry = () => {
    handleSceneStatus('loading')
    // The replacement scene starts from the requested view, not the old camera's last room.
    if (walking) setWalkRoom(view.room ?? '')
    setSceneAttempt((attempt) => attempt + 1)
  }

  return (
    <section
      className={styles.publicRoot}
      aria-label="公开三维户型参观"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selectedPipe) closePipeSelection()
      }}
    >
      <div className={`${sceneStyles.viewer} ${sceneStyles.viewport} ${styles.publicViewport}`}>
        <div
          className={styles.stage}
          aria-label="三维房屋参观区"
          aria-busy={status === 'loading'}
          aria-describedby="public-scene-help"
        >
          <HomeModelScene
            key={sceneAttempt}
            model={model}
            mode={mode}
            visibleObjects={visibleObjects}
            primaryObjects={primaryObjects}
            powerTarget={selectedPipe?.powerEndpoint ? selectedPipe.id : undefined}
            showPowerSupply={showPowerSupply}
            showRoutes={pipes}
            selected={
              selectedPipe ? `object:${selectedPipe.id}` : !pipes && room ? `room:${room.id}` : ''
            }
            wallCut={wallCut}
            furniture={furniture && !pipes}
            structure={true}
            roomLabels={roomLabels && !pipes}
            showNarrowRoomLabels
            view={view}
            motion={motion}
            onBlocked={setBlocked}
            onStructureBase={() => {}}
            onSelect={handleSceneSelect}
            onRoomChange={handleRoomChange}
            onStatus={handleSceneStatus}
          />
        </div>

        {selectedPipe && status === 'ready' && (
          <div className={styles.selection}>
            <div role="status">
              <strong>{selectedPipe.label}</strong>
              <span>
                {selectedPipe.rooms
                  .map((id) => model.rooms.find((item) => item.id === id)?.name)
                  .join('、')}{' '}
                · {PIPE_LABELS[selectedPipe.category]} ·{' '}
                {selectedPipe.route
                  ? '综合走向（推断）'
                  : selectedPipe.kind === 'relationship' || selectedPipe.kind === 'guide'
                    ? '功能关系（示意）'
                    : selectedPipe.category === 'visible' || selectedPipe.category === 'water'
                      ? '施工可见示意'
                      : '现状点位示意'}
              </span>
            </div>
            <IconButton label="关闭管线详情" onClick={closePipeSelection}>
              <Icon name="close" size={18} />
            </IconButton>
          </div>
        )}

        {walking && (
          <div className={styles.walkPad} role="group" aria-label="方向移动">
            <Button
              variant="secondary"
              className={styles.walkButton}
              aria-label="向前移动"
              onPointerDown={(event) => startMotion('forward', event)}
              onPointerUp={stopMotion}
              onPointerCancel={stopMotion}
              onPointerLeave={stopMotion}
              onLostPointerCapture={() => setMotion(null)}
              onKeyDown={(event) => startKeyboardMotion('forward', event)}
              onKeyUp={stopKeyboardMotion}
              onBlur={() => setMotion(null)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Icon name="arrow-up" size={20} />
            </Button>
            <Button
              variant="secondary"
              className={styles.walkButton}
              aria-label="向左移动"
              onPointerDown={(event) => startMotion('left', event)}
              onPointerUp={stopMotion}
              onPointerCancel={stopMotion}
              onPointerLeave={stopMotion}
              onLostPointerCapture={() => setMotion(null)}
              onKeyDown={(event) => startKeyboardMotion('left', event)}
              onKeyUp={stopKeyboardMotion}
              onBlur={() => setMotion(null)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Icon name="arrow-left" size={20} />
            </Button>
            <Button
              variant="secondary"
              className={styles.walkButton}
              aria-label="向后移动"
              onPointerDown={(event) => startMotion('back', event)}
              onPointerUp={stopMotion}
              onPointerCancel={stopMotion}
              onPointerLeave={stopMotion}
              onLostPointerCapture={() => setMotion(null)}
              onKeyDown={(event) => startKeyboardMotion('back', event)}
              onKeyUp={stopKeyboardMotion}
              onBlur={() => setMotion(null)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Icon name="arrow-down" size={20} />
            </Button>
            <Button
              variant="secondary"
              className={styles.walkButton}
              aria-label="向右移动"
              onPointerDown={(event) => startMotion('right', event)}
              onPointerUp={stopMotion}
              onPointerCancel={stopMotion}
              onPointerLeave={stopMotion}
              onLostPointerCapture={() => setMotion(null)}
              onKeyDown={(event) => startKeyboardMotion('right', event)}
              onKeyUp={stopKeyboardMotion}
              onBlur={() => setMotion(null)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Icon name="arrow-right" size={20} />
            </Button>
          </div>
        )}

        {blocked && walking && (
          <div className={styles.blocked} role="status">
            前方有墙体或家具，已停下
          </div>
        )}

        {status === 'loading' && (
          <div className={styles.loading} role="status">
            正在加载 3D 场景…
          </div>
        )}

        {status === 'error' && (
          <div className={styles.error} role="alert">
            <Icon name="alert" size={24} />
            <div>
              <h2>3D 场景暂时无法加载</h2>
              <p>可以重新尝试加载参观模型。</p>
            </div>
            <Button variant="primary" onClick={retry}>
              重新加载
            </Button>
          </div>
        )}
      </div>
      <div className={styles.controls} aria-label="参观控制">
        <div className={styles.controlPanel}>
          {model.objects.length > 0 && (
            <div className={styles.modeSwitch} role="group" aria-label="参观模式">
              <Button
                variant={pipes ? 'secondary' : 'primary'}
                aria-pressed={!pipes}
                onClick={() => changeMode('home')}
              >
                看空间
              </Button>
              <Button
                variant={pipes ? 'primary' : 'secondary'}
                aria-pressed={pipes}
                onClick={() => changeMode('pipes')}
              >
                看管线
              </Button>
            </div>
          )}

          <div className={styles.viewModes} role="group" aria-label="查看模式">
            <Button
              variant={view.kind === 'overview' ? 'primary' : 'secondary'}
              aria-pressed={view.kind === 'overview'}
              onClick={() => requestView('overview')}
            >
              <Icon name="home" size={16} />
              总览
            </Button>
            <Button
              variant={view.kind === 'top' ? 'primary' : 'secondary'}
              aria-pressed={view.kind === 'top'}
              onClick={() => requestView('top')}
            >
              <Icon name="layers" size={16} />
              俯视
            </Button>
            {view.kind !== 'overview' && (
              <Button variant="outline" onClick={() => requestView('overview')}>
                返回总览
              </Button>
            )}
          </div>

          {pipes ? (
            <>
              <div className={styles.filters} role="group" aria-label="管线分类">
                {(Object.keys(PIPE_FILTERS) as PipeFilter[]).map((key) => (
                  <Button
                    key={key}
                    ref={(node) => {
                      filterRefs.current[key] = node
                    }}
                    variant={filter === key ? 'primary' : 'secondary'}
                    aria-pressed={filter === key}
                    onClick={() => {
                      setFilter(key)
                      setPipeId('')
                    }}
                  >
                    {PIPE_FILTERS[key]}
                  </Button>
                ))}
              </div>
              <label className={styles.roomPicker}>
                <span className="sr-only">选择管线或点位</span>
                <select
                  value={selectedPipe?.id ?? ''}
                  aria-label="选择管线或点位"
                  disabled={!visibleObjects.length}
                  onChange={(event) => setPipeId(event.target.value)}
                >
                  <option value="">点位列表（{visibleObjects.length}）</option>
                  {visibleObjects.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <div className={styles.roomControls}>
                <label className={styles.roomPicker}>
                  <span>选择房间</span>
                  <select
                    value={selectedRoom}
                    aria-label="选择房间"
                    disabled={!model.rooms.length}
                    onChange={(event) => chooseRoom(event.target.value)}
                  >
                    {model.rooms.length ? (
                      model.rooms.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name}
                        </option>
                      ))
                    ) : (
                      <option value="">暂无房间</option>
                    )}
                  </select>
                </label>
                <div className={styles.roomActions}>
                  <Button
                    variant={view.kind === 'focus' ? 'primary' : 'secondary'}
                    disabled={!selectedRoom}
                    aria-pressed={view.kind === 'focus'}
                    onClick={() => requestView('focus', selectedRoom)}
                  >
                    查看房间
                  </Button>
                  <Button
                    variant={walking ? 'primary' : 'secondary'}
                    disabled={!selectedRoom}
                    aria-pressed={walking}
                    onClick={() => requestView('walk', selectedRoom)}
                  >
                    进入房间漫游
                  </Button>
                </div>
              </div>

              <div className={styles.displayOptions} aria-label="显示设置">
                <label className={styles.checkOption}>
                  <input
                    type="checkbox"
                    checked={furniture}
                    onChange={(event) => setFurniture(event.target.checked)}
                  />
                  <span>家具</span>
                </label>
                <label className={styles.checkOption}>
                  <input
                    type="checkbox"
                    checked={roomLabels}
                    onChange={(event) => setRoomLabels(event.target.checked)}
                  />
                  <span>房间标签</span>
                </label>
              </div>
            </>
          )}
        </div>

        <p className={styles.help} id="public-scene-help">
          <span className={styles.panelState} aria-live="polite">
            {walking ? `正在参观${room?.name ?? '房间'}` : (room?.name ?? '全屋')}
          </span>
          <span>
            {pipes
              ? '点击管线或点位查看名称 · 管线为近似示意，不作开槽或施工依据'
              : walking
                ? '拖动转头，点击落脚处移动，或使用 W/A/S/D、方向键和屏幕按钮。'
                : '拖动旋转，滚轮缩放，选房间后可进入室内漫游。'}
          </span>
        </p>
      </div>
    </section>
  )
}
