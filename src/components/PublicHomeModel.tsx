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

const DIRECTIONS = [
  ['forward', 'arrow-up', '向前移动'],
  ['left', 'arrow-left', '向左移动'],
  ['back', 'arrow-down', '向后移动'],
  ['right', 'arrow-right', '向右移动'],
] as const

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
  const [clean, setClean] = useState(false)
  const cleanButton = useRef<HTMLButtonElement>(null)
  const stage = useRef<HTMLDivElement>(null)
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

  useEffect(() => {
    if (!clean && !selectedPipe) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (clean) {
        setClean(false)
        cleanButton.current?.focus({ preventScroll: true })
      } else closePipeSelection()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [clean, selectedPipe, closePipeSelection])

  const walking = view.kind === 'walk'
  // A pending destination must not rename the room currently shown by the camera.
  const room = model.rooms.find((item) => item.id === (walking ? walkRoom : view.room))
  const inSelectedRoom = walking && room?.id === selectedRoom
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

  // Movement keys are deliberately ignored while a button or native select owns focus.
  const focusScene = useCallback(() => {
    stage.current?.querySelector('canvas')?.focus({ preventScroll: true })
  }, [])

  const requestView = useCallback(
    (kind: ModelView['kind'], roomId?: string) => {
      setBlocked(false)
      setMotion(null)
      if (kind === 'walk') {
        setWalkRoom(roomId ?? '')
        focusScene()
      }
      setView((current) => ({
        kind,
        serial: current.serial + 1,
        room: roomId,
      }))
    },
    [focusScene],
  )

  const handleSceneSelect = useCallback(
    (id: string) => {
      if (pipes) {
        if (!id.startsWith('object:')) return false
        setClean(false)
        setPipeId(id.slice(7))
        return
      }
      if (!id.startsWith('room:')) return false
      const roomId = id.slice(5)
      if (model.rooms.some((item) => item.id === roomId)) {
        setClean(false)
        setSelectedRoom(roomId)
        requestView('focus', roomId)
      }
    },
    [model.rooms, pipes, requestView],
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
      setClean(false)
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
    <section className={styles.publicRoot} aria-label="公开三维户型参观" data-clean={clean}>
      <div className={styles.publicViewport}>
        <div
          ref={stage}
          className={`${sceneStyles.viewer} ${sceneStyles.viewport} ${styles.stage}`}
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

        {model.objects.length > 0 && (
          <div className={styles.modeSwitch} role="group" aria-label="参观模式">
            <Button variant="ghost" aria-pressed={!pipes} onClick={() => changeMode('home')}>
              <Icon name="cube" size={18} /> 看空间
            </Button>
            <Button variant="ghost" aria-pressed={pipes} onClick={() => changeMode('pipes')}>
              <Icon name="route" size={18} /> 看管线
            </Button>
          </div>
        )}
        <IconButton
          className={styles.clean}
          label={clean ? '显示工具' : '隐藏工具'}
          title={clean ? '显示工具（Esc）' : '隐藏工具'}
          aria-pressed={clean}
          ref={cleanButton}
          onClick={() => {
            setMotion(null)
            setClean(!clean)
            if (walking && !clean) focusScene()
            else cleanButton.current?.focus({ preventScroll: true })
          }}
        >
          <Icon name={clean ? 'shrink' : 'expand'} size={20} />
        </IconButton>

        <div className={styles.rail}>
          <div className={styles.viewModes} role="group" aria-label="查看模式">
            <Button
              variant="ghost"
              title="恢复全屋总览"
              aria-pressed={view.kind === 'overview'}
              onClick={() => requestView('overview')}
            >
              <Icon name={room ? 'arrow-left' : 'home'} size={19} />
              {room ? '返回总览' : '总览'}
            </Button>
            <Button
              variant="ghost"
              aria-pressed={view.kind === 'top'}
              onClick={() => requestView('top')}
            >
              <Icon name="layout" size={19} /> 俯视
            </Button>
            <Button
              variant="ghost"
              aria-pressed={view.kind === 'reverse'}
              onClick={() => requestView('reverse')}
            >
              <Icon name="orbit" size={19} /> 另一侧
            </Button>
          </div>
          {!pipes && (
            <div className={styles.displayOptions} role="group" aria-label="显示设置">
              <label>
                <input
                  type="checkbox"
                  checked={furniture}
                  onChange={(event) => setFurniture(event.target.checked)}
                />
                <Icon name="sofa" size={20} />
                家具
              </label>
              {!walking && (
                <label>
                  <input
                    type="checkbox"
                    checked={roomLabels}
                    onChange={(event) => setRoomLabels(event.target.checked)}
                  />
                  <Icon name="tag" size={20} />
                  房间标签
                </label>
              )}
            </div>
          )}
        </div>

        {selectedPipe && status === 'ready' && !clean && (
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

        {walking && status === 'ready' && !clean && (
          <div className={styles.walkPad} role="group" aria-label="方向移动">
            {DIRECTIONS.map(([direction, icon, label]) => (
              <Button
                key={direction}
                variant="ghost"
                className={styles.walkButton}
                aria-label={label}
                onPointerDown={(event) => startMotion(direction, event)}
                onPointerUp={stopMotion}
                onPointerCancel={stopMotion}
                onPointerLeave={stopMotion}
                onLostPointerCapture={() => setMotion(null)}
                onKeyDown={(event) => startKeyboardMotion(direction, event)}
                onKeyUp={stopKeyboardMotion}
                onBlur={() => setMotion(null)}
                data-active={motion === direction}
                onContextMenu={(event) => event.preventDefault()}
              >
                <Icon name={icon} size={20} />
              </Button>
            ))}
          </div>
        )}

        {blocked && walking && !clean && (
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
              <p>请检查网络连接和浏览器的图形加速设置，再试一次。</p>
            </div>
            <Button variant="ghost" className={styles.primary} onClick={retry}>
              重新加载
            </Button>
          </div>
        )}
      </div>
      <div className={styles.controls} aria-label="参观控制">
        {pipes ? (
          <div className={styles.pipeControls}>
            <div className={styles.filters} role="group" aria-label="管线分类">
              {(Object.keys(PIPE_FILTERS) as PipeFilter[]).map((key) => (
                <Button
                  key={key}
                  ref={(node) => {
                    filterRefs.current[key] = node
                  }}
                  variant="ghost"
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
            <label className={styles.picker}>
              <Icon name="list" size={18} />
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
              <Icon name="chevron-down" size={16} />
            </label>
          </div>
        ) : (
          <div className={styles.roomControls}>
            <label className={styles.picker}>
              <Icon name="pin" size={18} />
              <select
                value={selectedRoom}
                aria-label="选择房间"
                disabled={!model.rooms.length}
                onChange={(event) => setSelectedRoom(event.target.value)}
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
              <Icon name="chevron-down" size={16} />
            </label>
            <Button
              variant="ghost"
              disabled={!selectedRoom}
              aria-pressed={
                inSelectedRoom ? undefined : view.kind === 'focus' && room?.id === selectedRoom
              }
              onClick={() => requestView(inSelectedRoom ? 'walk' : 'focus', selectedRoom)}
            >
              <Icon name={inSelectedRoom ? 'refresh' : 'eye'} size={18} />
              {inSelectedRoom ? '重置视角' : '查看房间'}
            </Button>
            <Button
              className={styles.primary}
              variant="ghost"
              disabled={!selectedRoom}
              onClick={() => requestView(inSelectedRoom ? 'focus' : 'walk', selectedRoom)}
            >
              <Icon name={inSelectedRoom ? 'exit' : 'walk'} size={19} />
              {inSelectedRoom ? '退出漫游' : '进入房间漫游'}
            </Button>
          </div>
        )}
        <p className={styles.help} id="public-scene-help">
          <span className={styles.panelState} aria-live="polite">
            {walking ? `正在参观${room?.name ?? '房间'}` : (room?.name ?? '全屋')}
          </span>
          <span>
            {pipes
              ? '点选管线查看详情，示意走向不作施工依据'
              : walking
                ? '拖动环视，点击地面或用方向键移动'
                : '拖动旋转，滚轮或双指缩放，点击房间聚焦'}
          </span>
        </p>
      </div>
    </section>
  )
}
