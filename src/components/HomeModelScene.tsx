'use client'

import { useEffect, useRef } from 'react'
import type * as Three from 'three'

import type { HomeSceneData, SceneObject, ModelView, WalkMotion } from '@/lib/home-model-types'
import { Button } from './ui/button'
import styles from './HomeModel.module.css'
import { sceneKeyBlocked } from '@/lib/interaction'
import {
  createMaterialContextUpdater,
  inside,
  isFrontWall,
  walkEntry,
  roomViewCorner,
  supportingWall,
  updateContinuationVisibility,
} from '@/lib/home-scene-state'
import {
  createBeddingCanvas,
  createDaylightCanvas,
  createMeshCanvas,
  createSurfaceCanvas,
  createTextileCanvases,
} from '@/lib/home-scene-patterns'

type Props = {
  model: HomeSceneData
  mode: 'home' | 'pipes'
  visibleObjects: SceneObject[]
  primaryObjects: SceneObject[]
  powerTarget?: string
  showPowerSupply: boolean
  showRoutes: boolean
  selected: string
  wallCut: number
  furniture: boolean
  structure: boolean
  roomLabels: boolean
  showNarrowRoomLabels?: boolean
  view: ModelView
  motion: WalkMotion
  onBlocked: (blocked: boolean) => void
  onStructureBase: (base: 'model' | 'loading' | 'scan') => void
  /** Return false to continue picking through an unhandled hit. */
  onSelect: (id: string) => void | false
  onRoomChange: (id: string) => void
  onStatus: (status: 'loading' | 'ready' | 'error') => void
}

export default function HomeModelScene(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef(new Map<string, HTMLButtonElement>())
  const powerLabel = useRef<HTMLButtonElement>(null)
  const powerTargetLabel = useRef<HTMLButtonElement>(null)
  const endpointLabels = useRef<(HTMLButtonElement | null)[]>([])
  const guideLabels = useRef(new Map<string, HTMLButtonElement>())
  const latest = useRef(props)
  const refresh = useRef<(() => void) | null>(null)
  const requestFrame = useRef<(() => void) | null>(null)
  const refreshRoomLabels = useRef<(() => void) | null>(null)
  latest.current = props

  useEffect(() => {
    const element = host.current!
    let stopped = false
    let dispose = () => {}
    latest.current.onStatus('loading')

    async function start() {
      const THREE = await import('three')
      const [
        { OrbitControls },
        { RoundedBoxGeometry },
        { Line2 },
        { LineGeometry },
        { LineMaterial },
        { createHomeOcclusion },
        { batchStaticParts, floorJointGeometry, duvetGeometry, pillowGeometry, basinGeometry },
        { RoomEnvironment },
        { Reflector },
      ] = await Promise.all([
        import('three/addons/controls/OrbitControls.js'),
        import('three/addons/geometries/RoundedBoxGeometry.js'),
        import('three/addons/lines/Line2.js'),
        import('three/addons/lines/LineGeometry.js'),
        import('three/addons/lines/LineMaterial.js'),
        import('@/lib/home-scene-occlusion'),
        import('@/lib/home-scene-geometry'),
        import('three/addons/environments/RoomEnvironment.js'),
        import('three/addons/objects/Reflector.js'),
      ])
      if (stopped) return
      const model = latest.current.model
      const updateMaterialContext = createMaterialContextUpdater()
      const root = element.closest(`.${styles.viewer}`)!
      const readColor = (role: string) =>
        getComputedStyle(root).getPropertyValue(`--model-${role}`).trim()
      const scene = new THREE.Scene()
      scene.background = new THREE.Color(readColor('background'))
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80)
      // A failed initialization still owns every resource acquired before the failure.
      let renderer: Three.WebGLRenderer
      let controls: InstanceType<typeof OrbitControls>
      let homeOcclusion: ReturnType<typeof createHomeOcclusion>
      let studioLight: Three.WebGLRenderTarget
      const materials = new Set<Three.Material>()
      const textures = new Set<Three.Texture>()
      const mirrors: { room: string; face: InstanceType<typeof Reflector> }[] = []
      let frame = 0,
        viewSerial = -1,
        disposed = false,
        readyReported = false
      let currentFraming: (() => void) | null = null
      let relocationAnimation: Animation | null = null
      let resizeObserver: ResizeObserver | undefined
      let themeObserver: MutationObserver | undefined
      let shadowLight: Three.DirectionalLight | undefined
      let scanBase: Three.Group | undefined,
        scanAttempted = false
      const events = new AbortController()
      dispose = () => {
        if (disposed) return
        disposed = true
        refresh.current = null
        requestFrame.current = null
        refreshRoomLabels.current = null
        cancelAnimationFrame(frame)
        relocationAnimation?.cancel()
        resizeObserver?.disconnect()
        themeObserver?.disconnect()
        controls?.dispose()
        events.abort()
        for (const button of labels.current.values()) button.style.display = 'none'
        if (powerLabel.current) powerLabel.current.style.display = 'none'
        if (powerTargetLabel.current) powerTargetLabel.current.style.display = 'none'
        for (const label of endpointLabels.current) if (label) label.style.display = 'none'
        for (const label of guideLabels.current.values()) label.style.display = 'none'
        scene.traverse((object) => {
          ;(object as Three.Mesh).geometry?.dispose()
        })
        for (const mat of materials) mat.dispose()
        for (const { face } of mirrors) face.dispose()
        for (const texture of textures) {
          texture.dispose()
          const bitmap = texture.source.data
          if (typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap) bitmap.close()
        }
        shadowLight?.shadow.dispose()
        homeOcclusion?.dispose()
        studioLight?.dispose()
        renderer?.dispose()
        renderer?.domElement.remove()
      }
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.localClippingEnabled = true
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.05
      renderer.outputColorSpace = THREE.SRGBColorSpace
      homeOcclusion = createHomeOcclusion(renderer, scene, camera)
      const studio = new RoomEnvironment()
      let environmentGenerator: Three.PMREMGenerator | undefined
      try {
        environmentGenerator = new THREE.PMREMGenerator(renderer)
        studioLight = environmentGenerator.fromScene(studio, 0.04)
      } finally {
        studio.dispose()
        environmentGenerator?.dispose()
      }
      renderer.domElement.setAttribute('aria-label', '三维房屋场景，可拖动旋转、缩放或选择房间')
      renderer.domElement.setAttribute('role', 'img')
      renderer.domElement.tabIndex = 0
      renderer.domElement.style.touchAction = 'none'
      element.appendChild(renderer.domElement)
      controls = new OrbitControls(camera, renderer.domElement)
      controls.enableDamping = false
      controls.minDistance = 2
      controls.maxDistance = 60
      controls.maxPolarAngle = Math.PI / 2 - 0.08
      controls.minPolarAngle = 0.025
      controls.enablePan = true
      const group = new THREE.Group()
      group.position.set(-model.extent[0] / 2, 0, -model.extent[1] / 2)
      scene.add(group)
      const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), latest.current.wallCut)
      // Room focus is a display cutaway; source walls, furniture and walk geometry stay intact.
      const roomBackCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), model.referenceHeight)
      const roomFrontCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.12)
      const roomSides = [
        new THREE.Plane(new THREE.Vector3(1, 0, 0)),
        new THREE.Plane(new THREE.Vector3(-1, 0, 0)),
        new THREE.Plane(new THREE.Vector3(0, 0, 1)),
        new THREE.Plane(new THREE.Vector3(0, 0, -1)),
      ]
      const roomWallFinishes = new Map<Three.Material, [Three.Material, Three.Material]>()
      const roomWalls: {
        group: Three.Group
        midpoint: Three.Vector2
        normal: Three.Vector2
        length: number
        thickness: number
        front?: boolean
        attached: number[][]
        outlets: SceneObject[]
        caps: { mesh: Three.Mesh; bottom: number; top: number }[]
      }[] = []
      let focusedRoom: HomeSceneData['rooms'][number] | undefined
      const wallGroup = new THREE.Group()
      const furnitureGroup = new THREE.Group()
      const ceilingGroup = new THREE.Group()
      const downlights = new THREE.Group()
      ceilingGroup.add(downlights)
      const windows: { position: Three.Vector3; span: number; weight: number }[] = []
      const skylights = [
        new THREE.PointLight(readColor('daylight')),
        new THREE.PointLight(readColor('daylight')),
      ]
      ceilingGroup.add(...skylights)
      group.add(wallGroup, furnitureGroup, ceilingGroup)
      const roleMaterials: { material: Three.Material & { color: Three.Color }; role: string }[] =
        []
      const floorMeshes = new Map<
        string,
        Three.Mesh<Three.BufferGeometry, Three.MeshStandardMaterial>
      >()
      const furnitureMeshes = new Map<number, Three.Group>()
      const overheadUnits: { group: Three.Group; top: number; index: number }[] = []
      const objectGroups = new Map<string, Three.Group>()
      const baseGroups = new Map<string, Three.Group>()
      const routeGroups = new Map<string, { group: Three.Group; highlight: Three.Group }>()
      const objectHighlights = new Map<string, Three.Group>()
      const pickable: Three.Object3D[] = []
      const material = (
        role: string,
        extra: Three.MeshStandardMaterialParameters = {},
        themeSensitive = true,
      ) => {
        const value = new THREE.MeshStandardMaterial({
          color: readColor(role),
          roughness: 0.82,
          ...extra,
        })
        materials.add(value)
        if (themeSensitive) roleMaterials.push({ material: value, role })
        return value
      }
      const wallMaterial = material('wall', {
        clippingPlanes: [cut],
        clipShadows: true,
        transparent: true,
      })
      const edgeMaterial = material('frame', {
        clippingPlanes: [cut],
        clipShadows: true,
        transparent: true,
      })
      const trim = material('trim', { clippingPlanes: [cut], clipShadows: true, transparent: true })
      const capMaterial = material('wall-edge')
      const sky = new THREE.CanvasTexture(
        createDaylightCanvas(readColor('sky-high'), readColor('sky-horizon'), readColor('sky-low')),
      )
      sky.colorSpace = THREE.SRGBColorSpace
      textures.add(sky)
      const skyMaterial = new THREE.MeshBasicMaterial({
        map: sky,
        toneMapped: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      materials.add(skyMaterial)
      const glassMaterial = material(
        'glass',
        {
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          clippingPlanes: [cut],
          roughness: 0.12,
          metalness: 0.15,
        },
        false,
      )
      const wood = material('furniture', { roughness: 0.62 }, false)
      const [fabric, olive, pink, linen, rust] = [
        'fabric',
        'fabric-olive',
        'fabric-pink',
        'fabric-linen',
        'fabric-rust',
      ].map((role) => {
        const textile = new THREE.MeshPhysicalMaterial({
          color: readColor(role),
          roughness: 0.94,
          sheen: 0.35,
          sheenColor: readColor('light'),
          sheenRoughness: 0.8,
        })
        materials.add(textile)
        return textile
      })
      const pale = material('ceramic', { roughness: 0.55 }, false)
      const dark = material('metal', { metalness: 0.2, roughness: 0.62 }, false)
      const steel = material('steel', { metalness: 0.65, roughness: 0.34 }, false)
      const applianceDark = material('appliance-dark', { metalness: 0.15, roughness: 0.28 }, false)
      const yellowHose = material('yellow-hose', { roughness: 0.8 }, false)
      const white = material('trim', { roughness: 0.78 }, false)
      const cabinetRecess = material('cabinet-recess', { roughness: 0.9 }, false)
      const ceilingMaterial = material('trim', { roughness: 0.84, side: THREE.DoubleSide }, false)
      const screen = material('screen', { roughness: 0.39, metalness: 0.1 }, false)
      const knit = new THREE.CanvasTexture(createMeshCanvas())
      knit.wrapS = knit.wrapT = THREE.RepeatWrapping
      knit.repeat.set(120, 95)
      textures.add(knit)
      const meshFabric = material(
        'screen',
        {
          alphaMap: knit,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          roughness: 0.95,
        },
        false,
      )
      const blinds = material(
        'blind',
        { clippingPlanes: [cut], clipShadows: true, transparent: true },
        false,
      )
      const blindTapes = material(
        'furniture',
        { roughness: 0.9, clippingPlanes: [cut], clipShadows: true, transparent: true },
        false,
      )
      const brass = material('brass', { metalness: 0.72, roughness: 0.25 }, false)
      const warmGlass = material(
        'amber',
        { transparent: true, opacity: 0.72, depthWrite: false, roughness: 0.12, metalness: 0.08 },
        false,
      )
      const textileMaterials = new Set<Three.Material>([fabric, olive, pink, linen, rust])
      const textileWorldSize = 0.04,
        textileFallbackRepeat = 8
      const paddedSeamMaterials = new Map<Three.Material, Three.MeshPhysicalMaterial>()
      const paddedSeamMaterial = (mat: Three.Material) => {
        const existing = paddedSeamMaterials.get(mat)
        if (existing) return existing
        const seam = mat.clone() as Three.MeshPhysicalMaterial
        seam.color.multiplyScalar(0.76)
        seam.sheen *= 0.45
        seam.bumpMap = null
        seam.bumpScale = 0
        materials.add(seam)
        paddedSeamMaterials.set(mat, seam)
        return seam
      }

      const box = (
        parent: Three.Group,
        size: number[],
        position: number[],
        mat: Three.Material,
        rotation = 0,
        radius = 0,
        padded: boolean | number = false,
      ) => {
        const geometry = padded
          ? new THREE.BoxGeometry(size[0], size[1], size[2], 12, 8, 12)
          : radius > 0
            ? new RoundedBoxGeometry(
                size[0],
                size[1],
                size[2],
                radius <= 0.01 || Math.min(...size) <= 0.025 ? 1 : 3,
                Math.min(radius, ...size.map((n) => n / 2)),
              )
            : new THREE.BoxGeometry(...(size as [number, number, number]))
        if (padded) {
          // A soft, sewn volume inside the original bounds; no change to the item footprint.
          const points = geometry.getAttribute('position'),
            normals = geometry.getAttribute('normal'),
            exponent = typeof padded === 'number' ? padded : 6
          for (let i = 0; i < points.count; i++) {
            const x = (points.getX(i) * 2) / size[0],
              y = (points.getY(i) * 2) / size[1],
              z = (points.getZ(i) * 2) / size[2],
              scale = Math.pow(
                Math.abs(x) ** exponent + Math.abs(y) ** exponent + Math.abs(z) ** exponent,
                -1 / exponent,
              )
            points.setXYZ(
              i,
              (x * scale * size[0]) / 2,
              (y * scale * size[1]) / 2,
              (z * scale * size[2]) / 2,
            )
            const normal = new THREE.Vector3(
              (Math.sign(x) * Math.abs(x) ** (exponent - 1)) / size[0],
              (Math.sign(y) * Math.abs(y) ** (exponent - 1)) / size[1],
              (Math.sign(z) * Math.abs(z) ** (exponent - 1)) / size[2],
            ).normalize()
            normals.setXYZ(i, normal.x, normal.y, normal.z)
          }
        }
        const mesh = new THREE.Mesh(geometry, mat)
        mesh.position.set(...(position as [number, number, number]))
        mesh.rotation.y = rotation
        mesh.castShadow = true
        mesh.receiveShadow = true
        if (padded && textileMaterials.has(mat)) {
          // A continuous welt follows the cushion surface, around its broad face.
          const exponent = typeof padded === 'number' ? padded : 6
          const thin = size.indexOf(Math.min(...size))
          const axes = [0, 1, 2].filter((axis) => axis !== thin)
          const radius = Math.min(0.0015, Math.min(...size) * 0.008)
          const section = Math.pow(1 - 0.7 ** exponent, 1 / exponent)
          const path = new (class extends THREE.Curve<Three.Vector3> {
            constructor() {
              super()
            }
            getPoint(t: number, target = new THREE.Vector3()) {
              const coordinates = [0, 0, 0]
              coordinates[thin] = size[thin] * 0.35
              for (const [index, axis] of axes.entries()) {
                const trig = index === 0 ? Math.cos(t * Math.PI * 2) : Math.sin(t * Math.PI * 2)
                const position =
                  (Math.sign(trig) * Math.abs(trig) ** (2 / exponent) * section * size[axis]) / 2
                coordinates[axis] = THREE.MathUtils.clamp(
                  position,
                  -size[axis] / 2 + radius,
                  size[axis] / 2 - radius,
                )
              }
              return target.set(coordinates[0], coordinates[1], coordinates[2])
            }
          })()
          const seam = new THREE.Mesh(
            new THREE.TubeGeometry(path, 80, radius, 4, true),
            paddedSeamMaterial(mat),
          )
          seam.receiveShadow = true
          mesh.add(seam)
        }
        if (mat === wood) {
          // Meter-based veneer grain follows the longer axis of each box face.
          const uv = geometry.getAttribute('uv'),
            original = uv.clone()
          // Keep RoundedBoxGeometry's arc-length UVs continuous within each original face.
          for (const face of geometry.groups) {
            const side = face.materialIndex ?? 0,
              along = side < 2 ? size[2] : size[0],
              across = side === 2 || side === 3 ? size[2] : size[1]
            for (let i = face.start; i < face.start + face.count; i++) {
              const vertex = geometry.index?.getX(i) ?? i,
                u = original.getX(vertex) * along,
                v = original.getY(vertex) * across
              uv.setXY(vertex, (along >= across ? u : v) / 0.9, (along >= across ? v : u) / 0.24)
            }
          }
        } else if (textileMaterials.has(mat)) {
          // Preserve RoundedBoxGeometry's per-face arc-length UVs, then map the weave in meters.
          const uv = geometry.getAttribute('uv'),
            original = uv.clone()
          for (const face of geometry.groups) {
            const side = face.materialIndex ?? 0,
              along = side < 2 ? size[2] : size[0],
              across = side === 2 || side === 3 ? size[2] : size[1]
            for (let i = face.start; i < face.start + face.count; i++) {
              const vertex = geometry.index?.getX(i) ?? i
              uv.setXY(
                vertex,
                (original.getX(vertex) * along) / (textileWorldSize * textileFallbackRepeat),
                (original.getY(vertex) * across) / (textileWorldSize * textileFallbackRepeat),
              )
            }
          }
        }
        parent.add(mesh)
        return mesh
      }
      const rounded = (
        parent: Three.Group,
        size: number[],
        position: number[],
        mat: Three.Material,
      ) => box(parent, size, position, mat, 0, 0.035)
      const cushion = (
        parent: Three.Group,
        size: number[],
        position: number[],
        mat: Three.Material,
        exponent = 8,
      ) => box(parent, size, position, mat, 0, 0, exponent)
      const sphere = (
        parent: Three.Group,
        size: number[],
        position: number[],
        mat: Three.Material,
      ) => {
        const small = Math.max(...size) < 0.06
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, small ? 12 : 24, small ? 8 : 16),
          mat,
        )
        mesh.scale.set(size[0] / 2, size[1] / 2, size[2] / 2)
        if (mat === wood) {
          // Planar veneer on oval tabletops avoids the latitude rings of sphere UVs.
          const points = mesh.geometry.getAttribute('position'),
            uv = mesh.geometry.getAttribute('uv')
          for (let i = 0; i < points.count; i++)
            uv.setXY(i, (points.getX(i) * size[0]) / 1.8, (points.getZ(i) * size[2]) / 0.48)
        }

        mesh.position.set(...(position as [number, number, number]))
        mesh.castShadow = true
        mesh.receiveShadow = true
        parent.add(mesh)
        return mesh
      }
      const rod = (
        parent: Three.Group,
        a: number[],
        b: number[],
        radius: number,
        mat: Three.Material,
      ) => {
        const from = new THREE.Vector3(...(a as [number, number, number])),
          to = new THREE.Vector3(...(b as [number, number, number]))
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 10),
          mat,
        )
        mesh.position.copy(from).add(to).multiplyScalar(0.5)
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())
        mesh.castShadow = true
        parent.add(mesh)
        return mesh
      }
      const shapeExtrusion = (
        parent: Three.Group,
        shape: Three.Shape,
        depth: number,
        position: number[],
        mat: Three.Material,
        bevel = 0,
      ) => {
        const mesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(shape, {
            depth,
            bevelEnabled: bevel > 0,
            bevelSegments: 2,
            steps: 1,
            bevelSize: bevel,
            bevelThickness: bevel,
          }),
          mat,
        )
        mesh.position.set(...(position as [number, number, number]))
        mesh.castShadow = true
        mesh.receiveShadow = true
        parent.add(mesh)
        return mesh
      }
      // Procedural finishes explain appearance; they are not scans of installed materials.
      const pattern = (surface: 'wood' | 'tile' | 'stone' | 'herringbone') => {
        const canvas = createSurfaceCanvas(surface, {
          base: readColor('texture-base'),
          grain: readColor('furniture'),
        })
        const texture = new THREE.CanvasTexture(canvas)
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(0.8, 0.8)
        if (surface === 'herringbone') {
          texture.rotation = Math.PI / 4
          texture.repeat.set(0.47, 0.47)
        }
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
        textures.add(texture)
        return texture
      }
      const maps = {
        wood: pattern('wood'),
        tile: pattern('tile'),
        stone: pattern('stone'),
        herringbone: pattern('herringbone'),
      }
      const wallTileMaterial = material('wall-tile', {
        map: maps.tile,
        clippingPlanes: [cut],
        clipShadows: true,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.58,
      })
      const { color: textileCanvas, bump: weaveCanvas } = createTextileCanvases()
      const textileColor = new THREE.CanvasTexture(textileCanvas)
      textileColor.wrapS = textileColor.wrapT = THREE.RepeatWrapping
      textileColor.repeat.set(textileFallbackRepeat, textileFallbackRepeat)
      textileColor.colorSpace = THREE.SRGBColorSpace
      textileColor.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      textures.add(textileColor)
      for (const textile of [fabric, olive, pink, linen, rust]) textile.map = textileColor

      const weave = new THREE.CanvasTexture(weaveCanvas)
      weave.wrapS = weave.wrapT = THREE.RepeatWrapping
      // Keep the old repeat for non-box cloth as a safe fallback; box UVs compensate it
      // with a world-size scale so cushions and upholstery share the same weave size.
      weave.repeat.set(textileFallbackRepeat, textileFallbackRepeat)
      weave.colorSpace = THREE.NoColorSpace
      weave.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      textures.add(weave)
      fabric.bumpMap = olive.bumpMap = linen.bumpMap = pink.bumpMap = rust.bumpMap = weave
      fabric.bumpScale =
        olive.bumpScale =
        linen.bumpScale =
        pink.bumpScale =
        rust.bumpScale =
          0.00015
      const grain = maps.wood.clone()
      grain.repeat.set(1, 1)
      textures.add(grain)
      wood.map = grain
      const grainRelief = grain.clone()
      grainRelief.colorSpace = THREE.NoColorSpace
      textures.add(grainRelief)
      wood.bumpMap = grainRelief
      wood.bumpScale = 0.0007
      const drape = olive.clone()
      drape.color.set(readColor('drape'))
      const sheer = linen.clone()
      sheer.transparent = true
      sheer.depthWrite = false
      sheer.opacity = 0.78
      materials.add(drape)
      materials.add(sheer)
      const bedding = (dense: boolean) => {
        const print = new THREE.CanvasTexture(
          createBeddingCanvas(dense, {
            base: readColor('texture-base'),
            leaf: readColor('fabric-olive'),
            flowers: ['flower-rose', 'fabric-rust', 'flower-blue', 'brass'].map(readColor),
          }),
        )
        print.wrapS = print.wrapT = THREE.RepeatWrapping
        print.repeat.set(1.7, 1.7)
        print.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
        print.colorSpace = THREE.SRGBColorSpace
        textures.add(print)
        const cloth = linen.clone()
        cloth.map = print
        materials.add(cloth)
        return cloth
      }
      for (const room of model.rooms) {
        const shape = new THREE.Shape()
        room.polygon.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)))
        shape.closePath()
        const mat = material(
          `floor-${room.surface}`,
          {
            map: maps[room.finish ?? room.surface],
            transparent: true,
            roughness: room.surface === 'wood' ? 0.56 : 0.62,
          },
          false,
        )
        const mesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }),
          mat,
        )
        mesh.rotation.x = -Math.PI / 2
        mesh.position.y = -0.12
        mesh.receiveShadow = true
        mesh.userData.selection = `room:${room.id}`
        mesh.userData.walkSurface = true
        group.add(mesh)
        floorMeshes.set(room.id, mesh)
        pickable.push(mesh)
        const backing = new THREE.Mesh(floorJointGeometry(room.polygon), mat)
        backing.rotation.x = -Math.PI / 2
        backing.position.y = -0.003
        backing.receiveShadow = true
        ceilingGroup.add(backing)
        const ceilingJoint = new THREE.Mesh(backing.geometry, ceilingMaterial)
        ceilingJoint.rotation.x = -Math.PI / 2
        ceilingJoint.position.y = model.referenceHeight
        ceilingJoint.castShadow = true
        ceilingJoint.receiveShadow = true
        ceilingGroup.add(ceilingJoint)
        // The structural ceiling remains when fitted furniture/soffits are hidden.
        const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(shape), ceilingMaterial)
        ceiling.rotation.x = -Math.PI / 2
        ceiling.position.y = model.referenceHeight - 0.018
        ceiling.castShadow = ceiling.receiveShadow = true
        ceilingGroup.add(ceiling)
      }

      const barriers: { a: number[]; b: number[]; radius: number }[] = []
      for (const wall of model.walls) {
        const wallRoot = new THREE.Group()
        wallGroup.add(wallRoot)
        const dx = wall.to[0] - wall.from[0],
          dz = wall.to[1] - wall.from[1]
        const length = Math.hypot(dx, dz),
          angle = -Math.atan2(dz, dx)
        const panel: (typeof roomWalls)[number] = {
          group: wallRoot,
          midpoint: new THREE.Vector2(
            (wall.from[0] + wall.to[0]) / 2,
            (wall.from[1] + wall.to[1]) / 2,
          ),
          normal: new THREE.Vector2(dz / length, -dx / length),
          length,
          thickness: wall.thickness,
          attached: [],
          outlets: [],
          caps: [],
        }
        roomWalls.push(panel)
        const segment = (start: number, end: number, bottom: number, top: number) => {
          if (end - start <= 0.001 || top - bottom <= 0.001) return
          const middle = (start + end) / 2,
            x = wall.from[0] + (dx * middle) / length,
            z = wall.from[1] + (dz * middle) / length
          box(
            wallRoot,
            [end - start, top - bottom, wall.thickness],
            [x, (bottom + top) / 2, z],
            wallMaterial,
            angle,
          )
          for (const side of [-1, 1]) {
            const offset = side * (wall.thickness / 2 + 0.011)
            const tileRoom = model.rooms.find(
              (room) =>
                room.wallFinish?.material === 'tile' &&
                inside(
                  x - (dz / length) * (offset + side * 0.06),
                  z + (dx / length) * (offset + side * 0.06),
                  room.polygon,
                ),
            )
            if (tileRoom) {
              const tile = box(
                wallRoot,
                [end - start, top - bottom, 0.014],
                [x - (dz / length) * offset, (bottom + top) / 2, z + (dx / length) * offset],
                wallTileMaterial,
                angle,
              )
              // Register courses to the wall, not to each sub-panel around a window.
              const vertices = tile.geometry.getAttribute('position')
              const uv = tile.geometry.getAttribute('uv')
              for (let i = 0; i < vertices.count; i++) {
                uv.setXY(i, middle + vertices.getX(i), (bottom + top) / 2 + vertices.getY(i))
              }
            }
          }
          const cap = box(
            wallRoot,
            [end - start, 0.014, wall.thickness],
            [x, top, z],
            capMaterial,
            angle,
          )
          cap.castShadow = false
          panel.caps.push({ mesh: cap, bottom, top })
          if (bottom === 0)
            for (const side of [-1, 1]) {
              const offset = side * (wall.thickness / 2 + 0.008)
              box(
                wallRoot,
                [end - start, 0.085, 0.016],
                [x - (dz / length) * offset, 0.0425, z + (dx / length) * offset],
                trim,
                angle,
              )
            }
        }
        let last = 0
        for (const opening of [...wall.openings].sort((a, b) => a.offset - b.offset)) {
          segment(last, opening.offset, 0, model.referenceHeight)
          segment(opening.offset, opening.offset + opening.width, 0, opening.sill)
          segment(
            opening.offset,
            opening.offset + opening.width,
            opening.sill + opening.height,
            model.referenceHeight,
          )
          const frameGroup = new THREE.Group(),
            midpoint = opening.offset + opening.width / 2
          frameGroup.position.set(
            wall.from[0] + (dx * midpoint) / length,
            opening.sill + opening.height / 2,
            wall.from[1] + (dz * midpoint) / length,
          )
          frameGroup.rotation.y = angle
          wallRoot.add(frameGroup)
          if (opening.kind === 'window') {
            const pane = box(
              frameGroup,
              [opening.width, opening.height, 0.018],
              [0, 0, 0],
              glassMaterial,
            )
            pane.castShadow = false
            const divisions = Math.max(2, Math.round(opening.width / 0.72))
            for (let n = 0; n <= divisions; n++)
              box(
                frameGroup,
                [0.036, opening.height, 0.055],
                [-opening.width / 2 + (opening.width * n) / divisions, 0, 0],
                edgeMaterial,
              )
            for (const y of [-opening.height / 2, opening.height / 2])
              box(frameGroup, [opening.width, 0.036, 0.055], [0, y, 0], edgeMaterial)
            box(
              frameGroup,
              [opening.width + 0.06, 0.035, wall.thickness + 0.08],
              [0, -opening.height / 2 - 0.015, 0],
              trim,
            )
            // Test both sides: an interior window borrows light from the adjoining space.
            const sampleDistance = wall.thickness / 2 + 0.12
            const inhabitedSides = [1, -1].filter((side) =>
              model.rooms.some((room) =>
                inside(
                  frameGroup.position.x + Math.sin(angle) * sampleDistance * side,
                  frameGroup.position.z + Math.cos(angle) * sampleDistance * side,
                  room.polygon,
                ),
              ),
            )
            const roomSide = inhabitedSides[0] ?? 1
            if (inhabitedSides.length === 1) {
              // Daylight only, with no invented buildings or views beyond the glass.
              const lightPanel = new THREE.Mesh(
                new THREE.PlaneGeometry(opening.width, opening.height),
                skyMaterial,
              )
              lightPanel.rotation.y = angle
              lightPanel.position.copy(frameGroup.position)
              lightPanel.translateZ(-roomSide * 0.017)
              ceilingGroup.add(lightPanel)
              const span = Math.sqrt(opening.width * opening.height)
              const offset = -roomSide * Math.max(0.65, span * 0.6)
              const position = frameGroup.position.clone()
              position.x += Math.sin(angle) * offset
              position.z += Math.cos(angle) * offset
              windows.push({ position, span, weight: 0 })
            }
            if (opening.treatment === 'slatted') {
              const blindDepth = roomSide * (wall.thickness / 2 + 0.04)
              const raised = opening.raisedSide
                ? (opening.raisedSide === 'right' ? 1 : -1) * roomSide
                : 0
              const openWidth = raised ? opening.width / divisions : 0
              const center = (-raised * openWidth) / 2
              const width = opening.width - openWidth
              const slats = Math.ceil(opening.height / 0.048)
              for (let n = 0; n < slats; n++) {
                const slat = box(
                  frameGroup,
                  [width - 0.036, 0.005, 0.052],
                  [center, opening.height * (0.5 - (n + 0.5) / slats), blindDepth],
                  blinds,
                )
                slat.rotation.x = roomSide * 0.68
              }
              if (raised) {
                const edgeX = (raised * width) / 2
                for (let n = 0; n < 6; n++)
                  box(
                    frameGroup,
                    [openWidth - 0.04, 0.01, 0.054],
                    [edgeX, opening.height / 2 - 0.042 - n * 0.012, blindDepth],
                    blinds,
                  )
                for (const y of [-0.15, 0.13])
                  box(
                    frameGroup,
                    [openWidth, 0.032, 0.047],
                    [edgeX, opening.height * y, 0],
                    edgeMaterial,
                  )
              }
              for (const side of [-1, 1])
                box(
                  frameGroup,
                  [(side > 0 ? opening.width : width) - 0.035, 0.043, 0.055],
                  [side > 0 ? 0 : center, side * (opening.height / 2 - 0.022), blindDepth],
                  blinds,
                  0,
                  0.004,
                )
              const tapes = Math.max(2, Math.round(width / 0.52))
              for (let n = 0; n < tapes; n++)
                box(
                  frameGroup,
                  [0.022, opening.height - 0.045, 0.006],
                  [
                    center + (width - 0.16) * (n / (tapes - 1) - 0.5),
                    0,
                    blindDepth + roomSide * 0.025,
                  ],
                  blindTapes,
                )
            }
          } else {
            // Framed openings keep passages open; unconfirmed door swings are not fabricated.
            for (const x of [-opening.width / 2, opening.width / 2])
              box(frameGroup, [0.045, opening.height, wall.thickness + 0.025], [x, 0, 0], trim)
            box(
              frameGroup,
              [opening.width + 0.09, 0.045, wall.thickness + 0.025],
              [0, opening.height / 2, 0],
              trim,
            )
            box(
              frameGroup,
              [opening.width, 0.016, wall.thickness],
              [0, -opening.height / 2 + 0.008, 0],
              trim,
            )
          }
          batchStaticParts(frameGroup)
          last = opening.offset + opening.width
        }
        segment(last, length, 0, model.referenceHeight)
        let cursor = 0
        for (const door of [...wall.openings]
          .filter((o) => o.kind === 'door')
          .sort((a, b) => a.offset - b.offset)) {
          if (door.offset > cursor)
            barriers.push({
              a: [wall.from[0] + (dx * cursor) / length, wall.from[1] + (dz * cursor) / length],
              b: [
                wall.from[0] + (dx * door.offset) / length,
                wall.from[1] + (dz * door.offset) / length,
              ],
              radius: wall.thickness / 2,
            })
          cursor = door.offset + door.width
        }
        if (cursor < length)
          barriers.push({
            a: [wall.from[0] + (dx * cursor) / length, wall.from[1] + (dz * cursor) / length],
            b: wall.to,
            radius: wall.thickness / 2,
          })
      }

      for (const { group: wallRoot } of roomWalls)
        wallRoot.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const base = object.material as Three.Material
          object.userData.wallFinish = base
          if (!roomWallFinishes.has(base)) {
            const variants = [roomBackCut, roomFrontCut].map((plane) => {
              const value = base.clone()
              value.clippingPlanes = base === capMaterial ? [...roomSides] : [plane, ...roomSides]
              value.clipShadows = true
              materials.add(value)
              return value
            }) as [Three.Material, Three.Material]
            roomWallFinishes.set(base, variants)
          }
        })

      const sinkTop = (parent: Three.Group, w: number, d: number, top: number, kind: string) => {
        const metal = kind === 'counter',
          laundry = kind === 'laundry'
        const drop = metal ? 0.15 : laundry ? 0.112 : 0.133
        const x = laundry ? w * 0.093 : 0
        const { bowl, aperture } = basinGeometry(w * (metal ? 0.68 : 0.65), d * 0.66, drop)
        const worktop = new THREE.Shape()
        const halfW = w / 2 + 0.007,
          halfD = d / 2 + 0.016
        worktop.moveTo(-halfW, -halfD)
        worktop.lineTo(halfW, -halfD)
        worktop.lineTo(halfW, halfD)
        worktop.lineTo(-halfW, halfD)
        worktop.closePath()
        worktop.holes.push(
          new THREE.Path(aperture.getPoints().map((p) => new THREE.Vector2(p.x + x, p.y))),
        )
        const slab = shapeExtrusion(parent, worktop, 0.035, [0, top - 0.002, 0], pale, 0.002)
        slab.rotation.x = Math.PI / 2
        const basin = new THREE.Mesh(bowl, metal ? steel : pale)
        basin.position.set(x, top, 0)
        basin.receiveShadow = basin.castShadow = true
        parent.add(basin)
        const bottom = top - drop
        rod(parent, [x, bottom, 0], [x, bottom + 0.005, 0], 0.032, steel)
        rod(parent, [x, bottom + 0.005, 0], [x, bottom + 0.006, 0], 0.023, dark)
        const tap = metal ? steel : dark
        const faucetX = metal ? w * 0.15 : x,
          z = -d * 0.417
        const arch = laundry ? 0.32 : metal ? 0.22 : 0.16
        const tipX = faucetX + (metal ? -0.072 : 0.053)
        const spout = new THREE.CatmullRomCurve3([
          new THREE.Vector3(faucetX, top, z),
          new THREE.Vector3(faucetX, top + arch * 0.76, z),
          new THREE.Vector3(faucetX + (tipX - faucetX) * 0.42, top + arch, z + d * 0.13),
          new THREE.Vector3(tipX, top + arch * 0.88, z + d * 0.28),
          new THREE.Vector3(tipX, top + arch * 0.73, z + d * 0.3),
        ])
        const neck = new THREE.Mesh(new THREE.TubeGeometry(spout, 24, 0.011, 10, false), tap)
        neck.castShadow = true
        parent.add(neck)
        rod(parent, [faucetX, top, z], [faucetX, top + 0.08, z], 0.021, tap)
        rod(parent, [faucetX, top + 0.05, z], [faucetX + 0.041, top + 0.05, z], 0.011, tap)
        rod(parent, [faucetX + 0.041, top + 0.05, z], [faucetX + 0.041, top + 0.107, z], 0.005, tap)
      }
      const furnitureFootprints: { position: number[]; size: number[]; rotation: number }[] = []
      for (const [index, item] of model.furniture.entries()) {
        const g = new THREE.Group()
        g.position.set(item.position[0], item.elevation ?? 0, item.position[1])
        g.rotation.y = item.rotation ?? 0
        g.userData.selection = `furniture:${index}`
        furnitureGroup.add(g)
        furnitureMeshes.set(index, g)
        const [w, d, h] = item.size
        // Match wall-mounted finishes geometrically. Never attach a transverse wall
        // at a corner, or change the original footprint used for navigation.
        if (
          item.variant === 'wardrobe' ||
          [
            'curtain',
            'airConditioner',
            'hood',
            'waterHeater',
            'screen',
            'mirror',
            'door',
            'sideboard',
          ].includes(item.kind)
        ) {
          const support = supportingWall(roomWalls, ...item.position, g.rotation.y, w, d)
          if (support) {
            const unit = [index]
            // The appliances on a fitted sideboard must not hang in the cutaway.
            if (item.kind === 'sideboard') {
              const facing = new THREE.Vector2(Math.sin(g.rotation.y), Math.cos(g.rotation.y))
              for (const [i, other] of model.furniture.entries()) {
                if (other.room !== item.room || !['airFryer', 'soyMilkMaker'].includes(other.kind))
                  continue
                const delta = new THREE.Vector2(...other.position).sub(
                  new THREE.Vector2(...item.position),
                )
                if (Math.abs(delta.dot(facing)) < d / 2 && Math.abs(delta.cross(facing)) < w / 2)
                  unit.push(i)
              }
            }
            support.attached.push(unit)
          }
        }
        const elevation = item.elevation ?? 0,
          humanBottom = 0,
          humanTop = 1.82
        const intersectsWalkingHeight = elevation < humanTop && elevation + h > humanBottom
        if (
          intersectsWalkingHeight &&
          ![
            'rug',
            'ceiling',
            'chandelier',
            'fanLight',
            'pendant',
            'flushLight',
            'airConditioner',
            'hood',
          ].includes(item.kind)
        )
          furnitureFootprints.push({
            position: item.position,
            size: item.size,
            rotation: g.rotation.y,
          })
        const upholstery =
          item.finish === 'olive'
            ? olive
            : item.finish === 'pink'
              ? pink
              : item.finish === 'linen'
                ? linen
                : fabric
        const finish = item.finish === 'white' ? white : wood
        const legs = (top: number, parent = g, width = w, depth = d) => {
          for (const x of [-width / 2 + 0.07, width / 2 - 0.07])
            for (const z of [-depth / 2 + 0.07, depth / 2 - 0.07])
              rod(parent, [x, 0.003, z], [x * 0.92, top, z * 0.92], 0.022, wood)
        }
        if (item.kind === 'bed') {
          const low = item.variant === 'low'
          const base = low ? 0.012 : h * 0.16
          const mattressTop = h * 0.86
          legs(base + 0.015)
          box(g, [w, h * 0.48 - base, d], [0, (h * 0.48 + base) / 2, 0], wood, 0, 0.014)
          cushion(g, [w - 0.052, h * 0.4, d - 0.052], [0, h * 0.66, 0], upholstery, 12)
          const cover = bedding(item.variant === 'carved')
          const duvet = new THREE.Mesh(duvetGeometry(w, d, low ? 0.056 : 0.088), cover)
          duvet.position.y = mattressTop
          duvet.castShadow = duvet.receiveShadow = true
          g.add(duvet)
          if (item.variant !== 'low') {
            const headboardHeight = Math.max(0.95, h * 1.8)
            if (item.variant === 'carved') {
              const headboardShape = new THREE.Shape()
              headboardShape.moveTo(-w / 2, 0)
              headboardShape.lineTo(-w / 2, headboardHeight * 0.64)
              headboardShape.bezierCurveTo(
                -w * 0.39,
                headboardHeight * 0.65,
                -w * 0.39,
                headboardHeight * 0.93,
                -w * 0.266,
                headboardHeight * 0.82,
              )
              headboardShape.bezierCurveTo(
                -w * 0.12,
                headboardHeight * 1.1,
                w * 0.12,
                headboardHeight * 1.1,
                w * 0.266,
                headboardHeight * 0.82,
              )
              headboardShape.bezierCurveTo(
                w * 0.39,
                headboardHeight * 0.93,
                w * 0.39,
                headboardHeight * 0.65,
                w / 2,
                headboardHeight * 0.64,
              )
              headboardShape.lineTo(w / 2, 0)
              headboardShape.closePath()
              shapeExtrusion(g, headboardShape, 0.085, [0, 0, -d / 2 + 0.04], wood, 0.008)
              const inset = shapeExtrusion(
                g,
                headboardShape,
                0.012,
                [0, 0.02, -d / 2 + 0.132],
                wood,
                0.006,
              )
              inset.scale.set(0.952, 0.943, 1)
              for (const x of [-w / 2 + 0.032, w / 2 - 0.032]) {
                rod(
                  g,
                  [x, 0.1, -d / 2 + 0.087],
                  [x, headboardHeight * 0.91, -d / 2 + 0.087],
                  0.023,
                  wood,
                )
                sphere(g, [0.074, 0.095, 0.074], [x, headboardHeight * 0.92, -d / 2 + 0.087], wood)
                sphere(g, [0.08, 0.045, 0.08], [x, headboardHeight * 0.75, -d / 2 + 0.087], wood)
              }
            } else
              rounded(
                g,
                [w + 0.04, headboardHeight, 0.085],
                [0, headboardHeight / 2, -d / 2 + 0.04],
                wood,
              )
          }
          for (const side of [-1, 1]) {
            const pillow = new THREE.Mesh(pillowGeometry(w * 0.45, 0.155, d * 0.224), cover)
            pillow.position.set(
              side * w * 0.233,
              mattressTop + 0.063,
              -d * (side > 0 ? 0.312 : 0.322),
            )
            pillow.rotation.set(0.115, side * 0.042, 0)
            pillow.receiveShadow = pillow.castShadow = true
            g.add(pillow)
          }
        } else if (item.kind === 'sofa') {
          const clearance = item.clearance ?? 0.105,
            seat = item.seatHeight ?? h * 0.5,
            paddedArms = !!item.finish,
            arm = paddedArms ? Math.min(d * 0.24, w * 0.095) : 0.023,
            inner = w - arm * 2
          legs(clearance + 0.02)
          if (paddedArms) {
            const baseHeight = Math.min(0.085, (seat - clearance) * 0.32)
            box(
              g,
              [w - 0.023, baseHeight, d - 0.045],
              [0, clearance + baseHeight / 2, 0],
              wood,
              0,
              0.012,
            )
            const thickness = seat - clearance - baseHeight
            for (const side of [-1, 1]) {
              const x = (side * (w - arm)) / 2
              const armHeight = seat - clearance + (h - seat) * 0.26
              cushion(
                g,
                [arm - 0.008, armHeight, d * 0.98],
                [x, clearance + armHeight / 2, 0],
                upholstery,
                9,
              )
              box(
                g,
                [0.016, armHeight * 0.63, d * 0.77],
                [side * (w / 2 - 0.008), clearance + armHeight * 0.315, d * 0.03],
                wood,
                0,
                0.007,
              )
              cushion(
                g,
                [arm * 1.14, 0.13, d * 0.86],
                [x * 0.987, clearance + armHeight + 0.035, -d * 0.06],
                upholstery,
                4.5,
              )
              cushion(
                g,
                [inner / 2 - 0.004, thickness, d * 0.84],
                [(side * inner) / 4, seat - thickness / 2, -d * 0.08],
                upholstery,
                8,
              )
            }
          } else {
            // The convertible seat has a single upholstered nose and thin timber side panels.
            cushion(
              g,
              [w - 0.006, seat - clearance, d * 0.96],
              [0, (seat + clearance) / 2, -d * 0.02],
              upholstery,
              10,
            )
            for (const side of [-1, 1]) {
              const armHeight = (h - seat) * 0.65
              box(
                g,
                [arm, armHeight, d * 0.67],
                [(side * (w - arm)) / 2, seat + armHeight / 2 - 0.047, -d * 0.017],
                wood,
                0,
                0.011,
              )
              for (const z of [-d * 0.24, d * 0.22])
                sphere(g, [0.004, 0.011, 0.011], [(side * w) / 2, seat + 0.025, z], brass)
            }
          }
          const backTop = paddedArms ? h - 0.08 : h
          cushion(
            g,
            [w - 0.025, backTop - seat + 0.09, d * 0.17],
            [0, (backTop + seat - 0.09) / 2, d * 0.415],
            upholstery,
            9,
          )
          const count = Math.max(2, Math.round(w / 0.87))
          for (let n = 0; n < count; n++) {
            const x = inner * ((n + 0.5) / count - 0.5)
            const backHeight = (h - seat) * (paddedArms ? 0.88 : 0.61)
            if (!paddedArms) {
              const loose = new THREE.Mesh(
                pillowGeometry(inner / count - 0.006, d * 0.215, backHeight),
                upholstery,
              )
              loose.position.set(x, seat + backHeight * 0.45, d * 0.225)
              loose.rotation.set(-1.34, 0.032 * (n % 2 ? 1 : -1), 0)
              loose.castShadow = loose.receiveShadow = true
              g.add(loose)
              continue
            }
            const backCushion = cushion(
              g,
              [inner / count - 0.012, backHeight, d * 0.25],
              [x, seat + backHeight / 2 - 0.02, d * 0.216],
              upholstery,
              5.8,
            )
            backCushion.rotation.x = 0.19
            backCushion.rotation.z = (n % 2 ? 1 : -1) * 0.023
            cushion(
              g,
              [inner / count - 0.009, 0.115, d * 0.295],
              [x, h - 0.0575, d * 0.347],
              upholstery,
              5,
            )
          }
          if (paddedArms) {
            const pillow = new THREE.Mesh(pillowGeometry(0.38, 0.16, 0.365), linen)
            pillow.position.set(inner * 0.33, seat + 0.15, -0.028)
            pillow.rotation.set(-1.14, -0.21, 0.18)
            pillow.castShadow = pillow.receiveShadow = true
            g.add(pillow)
          }
        } else if (['desk', 'liftingDesk', 'table', 'dining'].includes(item.kind)) {
          const topMaterial = item.kind === 'dining' ? pale : wood
          const topThickness = item.kind === 'liftingDesk' ? 0.032 : 0.042
          box(g, [w, topThickness, d], [0, h - topThickness / 2, 0], topMaterial, 0, 0.006)
          if (item.kind === 'liftingDesk') {
            const spacing = item.legSpacing ?? w * 0.75
            for (const x of [-spacing / 2, spacing / 2]) {
              box(g, [0.085, h * 0.54, 0.078], [x, h * 0.27 + 0.029, 0], dark, 0, 0.006)
              box(g, [0.074, h * 0.48, 0.065], [x, h * 0.74 - topThickness, 0], dark, 0, 0.005)
              box(g, [0.095, 0.032, d * 0.8], [x, 0.016, 0], dark, 0, 0.01)
              box(g, [0.12, 0.027, d * 0.7], [x, h - topThickness - 0.0135, 0], dark, 0, 0.005)
            }
            box(g, [spacing, 0.054, 0.07], [0, h - topThickness - 0.027, 0], dark)
            const monitorX = w * 0.15,
              monitorZ = -d * 0.25
            box(g, [w * 0.36, 0.023, d * 0.24], [monitorX, h + 0.089, monitorZ], wood, 0, 0.005)
            for (const side of [-1, 1]) {
              box(
                g,
                [0.022, 0.078, d * 0.21],
                [monitorX + side * w * 0.163, h + 0.039, monitorZ],
                wood,
              )
            }
            box(g, [0.19, 0.012, 0.14], [monitorX, h + 0.106, monitorZ], dark, 0, 0.005)
            rod(g, [monitorX, h + 0.11, monitorZ], [monitorX, h + 0.32, monitorZ], 0.019, dark)
            box(g, [w * 0.36, 0.385, 0.033], [monitorX, h + 0.36, monitorZ + 0.014], dark, 0, 0.009)
            box(g, [w * 0.35, 0.356, 0.003], [monitorX, h + 0.365, monitorZ + 0.031], screen)
            const laptopX = -w * 0.32
            box(g, [0.31, 0.013, 0.22], [laptopX, h + 0.0065, 0], steel, 0, 0.004)
            const laptop = box(g, [0.31, 0.2, 0.009], [laptopX, h + 0.109, -0.124], dark, 0, 0.004)
            laptop.rotation.x = -0.18
            const display = box(g, [0.299, 0.183, 0.002], [laptopX, h + 0.112, -0.119], screen)
            display.rotation.x = laptop.rotation.x
            box(g, [0.105, 0.001, 0.067], [laptopX, h + 0.0135, 0.062], applianceDark)
            for (const x of [-w * 0.11, w * 0.41]) {
              const z = -d * 0.24
              box(g, [0.13, 0.24, 0.13], [x, h + 0.12, z], pale, 0, 0.012)
              for (const [y, radius] of [
                [0.091, 0.046],
                [0.19, 0.018],
              ]) {
                rod(g, [x, h + y, z + 0.064], [x, h + y, z + 0.07], radius, dark)
                sphere(g, [radius, radius, 0.014], [x, h + y, z + 0.072], screen)
              }
            }
            box(g, [0.31, 0.011, 0.115], [monitorX, h + 0.0055, d * 0.08], dark, 0, 0.004)
            for (const [x, y, z] of [
              [monitorX, 0.0135, d * 0.08],
              [laptopX, 0.014, -0.04],
            ]) {
              for (let row = 0; row < 5; row++)
                for (let col = 0; col < 14; col++) {
                  const spacebar = row === 4 && col === 4
                  box(
                    g,
                    [spacebar ? 0.118 : 0.018, 0.004, 0.016],
                    [x + (col - (spacebar ? 4 : 6.5)) * 0.02, h + y, z + (row - 2) * 0.019],
                    dark,
                  )
                  if (spacebar) col += 5
                }
            }
          } else {
            legs(h - topThickness + 0.005)
            if (item.kind === 'dining')
              for (const sign of [-1, 1])
                for (const along of [-0.28, 0.28]) {
                  const chair = new THREE.Group()
                  chair.position.set(
                    w > d ? w * along : sign * (w / 2 + 0.23),
                    0,
                    w > d ? sign * (d / 2 + 0.23) : d * along,
                  )
                  chair.rotation.y =
                    w > d ? (sign > 0 ? 0 : Math.PI) : sign > 0 ? Math.PI / 2 : -Math.PI / 2
                  cushion(chair, [0.36, 0.055, 0.36], [0, 0.43, 0], fabric, 10)
                  rounded(chair, [0.36, 0.38, 0.045], [0, 0.65, 0.15], wood)
                  legs(0.43, chair, 0.36, 0.36)
                  batchStaticParts(chair)
                  g.add(chair)
                  const cosine = Math.cos(g.rotation.y),
                    sine = Math.sin(g.rotation.y)
                  if (intersectsWalkingHeight)
                    furnitureFootprints.push({
                      position: [
                        item.position[0] + chair.position.x * cosine + chair.position.z * sine,
                        item.position[1] - chair.position.x * sine + chair.position.z * cosine,
                      ],
                      size: [0.36, 0.36],
                      rotation: g.rotation.y + chair.rotation.y,
                    })
                }
          }
        } else if (item.kind === 'shelf') {
          const [cols, rows] = item.compartments ?? [1, 3],
            base = 0.075,
            frame = Math.min(0.02, w * 0.035),
            backDepth = Math.min(0.018, d * 0.08),
            innerWidth = w - frame * 2,
            innerHeight = h - base - frame * 2
          box(
            g,
            [innerWidth, innerHeight, backDepth],
            [0, base + frame + innerHeight / 2, -d / 2 + backDepth / 2],
            wood,
          )
          rounded(g, [w, frame, d], [0, h - frame / 2, 0], wood)
          rounded(g, [w, frame, d], [0, base + frame / 2, 0], wood)
          for (const x of [-w / 2 + frame / 2, w / 2 - frame / 2])
            rounded(
              g,
              [frame, innerHeight, d - backDepth],
              [x, base + frame + innerHeight / 2, backDepth / 2],
              wood,
            )
          for (let n = 1; n < rows; n++)
            rounded(
              g,
              [innerWidth, frame, d - backDepth],
              [0, base + frame + (innerHeight * n) / rows, backDepth / 2],
              wood,
            )
          for (let n = 1; n < cols; n++)
            rounded(
              g,
              [frame, innerHeight, d - backDepth],
              [
                -innerWidth / 2 + (innerWidth * n) / cols,
                base + frame + innerHeight / 2,
                backDepth / 2,
              ],
              wood,
            )
          for (const x of [-w / 2 + 0.06, w / 2 - 0.06])
            for (const z of [-d / 2 + 0.04, d / 2 - 0.04]) {
              rod(g, [x, 0.04, z], [x, base + 0.005, z], 0.01, steel)
              sphere(g, [0.045, 0.055, 0.035], [x, 0.0275, z], dark)
            }
          if (item.shelfContents === 'books') {
            // Anonymous spines only. The changing contents are never separate assets.
            const colors = [rust, dark, linen, applianceDark, white, olive]
            const cell = innerWidth / cols
            for (let row = 0; row < Math.min(2, rows); row++)
              for (let col = row; col < cols; col++) {
                const left = -innerWidth / 2 + col * cell + frame / 2
                const y = base + frame + (row * innerHeight) / rows + (row ? frame / 2 : 0)
                const step = (cell - frame) / 10
                for (let i = 0; i < (row ? 7 : 9); i++) {
                  const n = i * 5 + col * 2 + row
                  const height = (innerHeight / rows - frame) * (0.72 + (n % 7) * 0.037)
                  const x = left + (i + 0.5) * step
                  const z = d * (0.04 + (n % 3) * 0.018)
                  box(
                    g,
                    [step - 0.002, height, d * 0.69],
                    [x, y + height / 2, z],
                    colors[n % colors.length],
                  )
                  if (i % 3 !== 1)
                    box(g, [step * 0.76, 0.006, 0.002], [x, y + height * 0.78, z + d * 0.345], pale)
                }
              }
          }
        } else if (item.kind === 'coffee') {
          // A softly asymmetric oval with a flat top and a bevel.
          const top = new THREE.Shape()
          const edge = 0.009
          for (let n = 0; n < 64; n++) {
            const t = (Math.PI * 2 * n) / 64
            const x = (w / 2 - edge) * Math.cos(t)
            const z = (d / 2 - edge) * Math.sin(t) * (1 + 0.16 * Math.cos(t))
            if (!n) top.moveTo(x, z)
            else top.lineTo(x, z)
          }
          top.closePath()
          const board = shapeExtrusion(g, top, 0.018, [0, h - 0.027, 0], wood, edge)
          board.rotation.x = -Math.PI / 2
          const shape = new THREE.Shape()
          shape.moveTo(-d * 0.38, edge)
          shape.quadraticCurveTo(-d * 0.32, h * 0.44, -d * 0.32, h - 0.04)
          shape.lineTo(d * 0.32, h - 0.04)
          shape.quadraticCurveTo(d * 0.31, h * 0.46, d * 0.38, edge)
          shape.closePath()
          const hole = new THREE.Path()
          hole.moveTo(-d * 0.19, h * 0.12)
          hole.quadraticCurveTo(-d * 0.31, h * 0.15, -d * 0.25, h * 0.52)
          hole.quadraticCurveTo(-d * 0.22, h * 0.81, -d * 0.18, h * 0.82)
          hole.lineTo(d * 0.22, h * 0.82)
          hole.quadraticCurveTo(d * 0.21, h * 0.62, d * 0.26, h * 0.44)
          hole.quadraticCurveTo(d * 0.28, h * 0.1, d * 0.18, h * 0.12)
          hole.closePath()
          shape.holes.push(hole)
          for (const side of [-1, 1]) {
            const support = shapeExtrusion(
              g,
              shape,
              0.038,
              [0, 0, side * d * 0.226 - 0.019],
              wood,
              edge,
            )
            support.scale.x = w / d
            support.rotation.y = side * 0.11
          }
        } else if (item.kind === 'rug') {
          rounded(g, [w, h, d], [0, h / 2 + 0.004, 0], fabric).userData.walkSurface = true
        } else if (item.kind === 'screen') {
          rounded(g, [w, h, d], [0, h / 2, 0], dark)
          box(g, [w - 0.025, h - 0.025, 0.004], [0, h / 2, d / 2 + 0.003], screen)
        } else if (item.kind === 'door') {
          box(g, [w, h, d], [0, h / 2, 0], wood)
          const handleX = w * 0.36,
            face = d / 2 + 0.014
          rounded(g, [0.07, h * 0.16, 0.018], [handleX, h * 0.46, face], dark)
          rod(
            g,
            [handleX, h * 0.49, face + 0.018],
            [handleX - w * 0.13, h * 0.49, face + 0.018],
            0.014,
            dark,
          )
          sphere(g, [0.024, 0.024, 0.01], [0, h * 0.71, face], brass)
        } else if (item.kind === 'chair') {
          const diningChair = item.finish === 'linen' || item.finish === 'white'
          if (diningChair) {
            const seatHeight = h * 0.45,
              seatWidth = w * 0.82,
              seatDepth = d * 0.72
            cushion(g, [seatWidth, h * 0.09, seatDepth], [0, seatHeight, 0], linen, 10)
            legs(seatHeight - h * 0.05, g, seatWidth, seatDepth)
            if (h > seatHeight * 1.45) {
              const backHeight = h - seatHeight
              rounded(
                g,
                [seatWidth * 0.86, backHeight * 0.44, d * 0.055],
                [0, seatHeight + backHeight * 0.55, d * 0.31],
                wood,
              )
              for (const x of [-seatWidth * 0.4, seatWidth * 0.4])
                rod(
                  g,
                  [x, seatHeight - h * 0.02, d * 0.27],
                  [x, h * 0.82, d * 0.27],
                  h * 0.018,
                  wood,
                )
            }
          } else {
            cushion(g, [w * 0.78, 0.085, d * 0.7], [0, h * 0.4, 0], dark, 5)
            const backFrame = new THREE.Group()
            backFrame.position.set(0, h * 0.65, d * 0.31)
            backFrame.rotation.x = 0.14
            g.add(backFrame)
            const backOutline = (width: number, height: number) => {
              const x = width / 2,
                y = height / 2,
                outline = new THREE.Shape()
              outline.moveTo(-x * 0.68, -y)
              outline.lineTo(x * 0.68, -y)
              outline.quadraticCurveTo(x * 0.82, -y, x * 0.86, -y * 0.75)
              outline.lineTo(x, y * 0.55)
              outline.quadraticCurveTo(x, y, x * 0.68, y)
              outline.lineTo(-x * 0.68, y)
              outline.quadraticCurveTo(-x, y, -x, y * 0.55)
              outline.lineTo(-x * 0.86, -y * 0.75)
              outline.quadraticCurveTo(-x * 0.82, -y, -x * 0.68, -y)
              return outline
            }
            const meshPanel = (width: number, height: number, y: number, rim: number) => {
              const frame = backOutline(width, height)
              const inset = backOutline(width - 2 * rim, height - 2 * rim)
              frame.holes.push(inset)
              shapeExtrusion(backFrame, frame, 0.022, [0, y, -0.011], dark, 0.004)
              const net = new THREE.Mesh(new THREE.ShapeGeometry(inset), meshFabric)
              net.position.y = y
              backFrame.add(net)
            }
            meshPanel(w * 0.78, h * 0.39, 0, 0.025)
            meshPanel(w * 0.54, h * 0.125, h * 0.282, 0.016)
            box(backFrame, [0.045, h * 0.085, 0.024], [0, h * 0.208, 0.008], dark, 0, 0.006)
            // Rear lumbar brace and seat mount, visible through the mesh.
            for (const side of [-1, 1]) {
              rod(
                backFrame,
                [0, -h * 0.22, 0.015],
                [side * w * 0.19, -h * 0.042, 0.024],
                0.014,
                dark,
              )
              rod(
                g,
                [side * w * 0.24, h * 0.37, 0.04],
                [side * w * 0.24, h * 0.54, d * 0.3],
                0.016,
                dark,
              )
              rod(g, [side * w * 0.32, h * 0.38, 0], [side * w * 0.43, h * 0.56, 0], 0.015, dark)
              rounded(g, [0.064, 0.031, d * 0.39], [side * w * 0.43, h * 0.56, 0], dark)
            }
            rounded(backFrame, [w * 0.59, 0.052, 0.038], [0, -h * 0.04, 0.024], dark)
            rod(g, [0, 0.1, 0], [0, h * 0.36, 0], 0.024, steel)
            rod(g, [0, h * 0.24, 0], [0, h * 0.4, 0], 0.032, dark)
            for (let n = 0; n < 5; n++) {
              const angle = (n * Math.PI * 2) / 5,
                x = Math.cos(angle) * w * 0.44,
                z = Math.sin(angle) * d * 0.42
              rod(g, [0, 0.13, 0], [x, 0.062, z], 0.014, steel)
              sphere(g, [0.05, 0.07, 0.05], [x, 0.035, z], dark)
            }
          }
        } else if (item.kind === 'computer' || item.kind === 'drawer') {
          rounded(g, [w, h, d - 0.025], [0, h / 2, -0.01], dark)
          if (item.kind === 'drawer')
            for (let n = 0; n < 5; n++) {
              const y = (h * (n + 0.5)) / 5
              box(g, [w - 0.02, h / 5 - 0.009, 0.016], [0, y, d / 2 - 0.018], dark)
              rod(g, [-w * 0.17, y + 0.02, d / 2], [w * 0.17, y + 0.02, d / 2], 0.004, pale)
            }
          else
            for (let n = 0; n < 10; n++)
              box(g, [w * 0.76, 0.005, 0.005], [0, h * 0.3 + n * 0.018, d / 2], screen)
        } else if (item.kind === 'waterHeater') {
          // The bounds include only the photographed casing, flue and exposed fittings.
          box(g, [w * 0.82, h * 0.52, d * 0.8], [0, h * 0.54, 0], applianceDark, 0, 0.014)
          box(g, [w * 0.78, h * 0.49, 0.008], [0, h * 0.54, d * 0.4], applianceDark, 0, 0.008)
          box(g, [w * 0.16, 0.035, 0.006], [0, h * 0.32, d * 0.43], screen, 0, 0.003)
          rod(
            g,
            [0, h * 0.8, -d * 0.12],
            [0, h * 0.99, -d * 0.12],
            Math.min(w * 0.11, d * 0.3),
            steel,
          )
          for (const side of [-1, 0, 1]) {
            const x = side * w * 0.24,
              points = [
                new THREE.Vector3(x, h * 0.28, 0),
                new THREE.Vector3(x, h * 0.21, d * 0.08),
                new THREE.Vector3(x + w * 0.05, h * 0.15, d * 0.08),
                new THREE.Vector3(x, h * 0.045, -d * 0.2),
                new THREE.Vector3(x, h * 0.035, -d * 0.35),
              ],
              hose = new THREE.Mesh(
                new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.009, 6, false),
                side === 0 ? yellowHose : steel,
              )
            hose.castShadow = hose.receiveShadow = true
            g.add(hose)
            box(g, [0.035, 0.035, 0.035], [x, h * 0.265, 0], brass, 0, 0.003)
            sphere(g, [0.045, 0.028, 0.04], [x, h * 0.035, -d * 0.35], steel)
            rod(g, [x, h * 0.035, -d * 0.35], [x, h * 0.035, -d * 0.46], 0.012, steel)
            const collar = new THREE.Mesh(
              new THREE.CylinderGeometry(0.022, 0.022, 0.009, 16),
              steel,
            )
            collar.rotation.x = Math.PI / 2
            collar.position.set(x, h * 0.035, -d * 0.36)
            collar.castShadow = collar.receiveShadow = true
            g.add(collar)
          }
        } else if (item.kind === 'dishRack') {
          box(g, [w, 0.025, d], [0, 0.0125, 0], dark, 0, 0.009)
          for (const x of [-w * 0.46, w * 0.46]) {
            for (const z of [-d * 0.43, d * 0.43])
              rod(g, [x, 0.035, z], [x, h * 0.95, z], 0.006, steel)
            for (const y of [h * 0.2, h * 0.95])
              rod(g, [x, y, -d * 0.43], [x, y, d * 0.43], 0.006, steel)
          }
          for (const z of [-d * 0.43, d * 0.43])
            for (const y of [h * 0.2, h * 0.62])
              rod(g, [-w * 0.46, y, z], [w * 0.46, y, z], 0.005, steel)
          for (let n = 0; n < 7; n++) {
            const x = w * (n / 6 - 0.5) * 0.82
            rod(g, [x, h * 0.2, -d * 0.4], [x, h * 0.2, d * 0.4], 0.004, steel)
            rod(g, [x, h * 0.2, -d * 0.4], [x, h * 0.68, -d * 0.4], 0.004, steel)
          }
        } else if (item.kind === 'hangingBin') {
          box(g, [w * 0.92, h * 0.88, d * 0.94], [0, h * 0.45, 0], pale, 0, 0.04)
          box(g, [w, h * 0.075, d], [0, h * 0.92, 0], dark, 0, 0.022)
          box(g, [w, h * 0.07, d], [0, h * 0.965, 0], pale, 0, 0.022)
          box(g, [w * 0.12, 0.009, d * 0.12], [0, h, d * 0.24], steel, 0, 0.003)
        } else if (item.kind === 'airConditioner') {
          rounded(g, [w, h, d], [0, h / 2, 0], white)
          box(g, [w * 0.82, 0.018, 0.012], [0, h * 0.2, d / 2 + 0.008], dark)
          for (let n = 0; n < 4; n++)
            box(g, [w * 0.68, 0.008, 0.008], [0, h * (0.34 + n * 0.07), d / 2 + 0.008], trim)
          sphere(g, [0.035, 0.035, 0.025], [-w * 0.36, h * 0.72, d / 2 + 0.012], pale)
        } else if (item.kind === 'laundry') {
          const counterHeight = h * 0.41,
            upperBottom = h * 0.71
          const leftWidth = w * 0.34,
            machineWidth = w * 0.62
          const leftX = (leftWidth - w) / 2,
            machineX = w * 0.17
          const machineHeight = counterHeight - 0.125
          box(g, [w, counterHeight, 0.025], [0, counterHeight / 2, -d / 2 + 0.0125], white)
          box(g, [leftWidth, machineHeight, d * 0.93], [leftX, machineHeight / 2, 0], white)
          box(
            g,
            [leftWidth - 0.019, machineHeight - 0.09, 0.018],
            [leftX, machineHeight / 2 + 0.031, d * 0.482],
            white,
            0,
            0.004,
          )
          box(g, [w, 0.085, 0.025], [0, counterHeight - 0.0795, d / 2], white)
          sinkTop(g, w, d, counterHeight, item.kind)
          box(
            g,
            [machineWidth, machineHeight, d * 0.952],
            [machineX, machineHeight / 2, 0],
            applianceDark,
            0,
            0.013,
          )
          const front = d * 0.477
          box(
            g,
            [machineWidth - 0.012, machineHeight * 0.128, 0.014],
            [machineX, machineHeight * 0.924, front],
            screen,
            0,
            0.005,
          )
          box(
            g,
            [machineWidth * 0.26, 0.004, 0.006],
            [machineX - machineWidth * 0.32, machineHeight * 0.91, front + 0.009],
            steel,
          )
          const drumRadius = Math.min(machineWidth * 0.39, machineHeight * 0.31),
            drumY = machineHeight * 0.47
          for (const [radius, thickness, surface] of [
            [1, 0.017, steel],
            [0.889, 0.036, dark],
            [0.746, 0.013, steel],
          ] as const) {
            const rim = new THREE.Mesh(
              new THREE.TorusGeometry(drumRadius * radius, thickness, 8, 48),
              surface,
            )
            rim.position.set(machineX, drumY, front + 0.026)
            rim.castShadow = rim.receiveShadow = true
            g.add(rim)
          }
          sphere(
            g,
            [drumRadius * 1.56, drumRadius * 1.56, 0.084],
            [machineX, drumY, front + 0.006],
            screen,
          )
          const upperHeight = h - upperBottom
          const upperUnit = new THREE.Group()
          g.add(upperUnit)
          overheadUnits.push({ group: upperUnit, top: h + elevation, index })
          box(
            upperUnit,
            [w, upperHeight, d * 0.77],
            [0, upperBottom + upperHeight / 2, -d * 0.115],
            white,
          )
          for (const x of [-w / 3, 0, w / 3])
            box(
              upperUnit,
              [w / 3 - 0.005, upperHeight, 0.019],
              [x, upperBottom + upperHeight / 2, d * 0.27 + 0.01],
              white,
            )
          const shelfY = upperBottom - h * 0.093
          box(upperUnit, [w, 0.021, d * 0.8], [0, shelfY, -d * 0.1], white)
          for (const side of [-1, 1])
            box(
              upperUnit,
              [0.022, upperBottom - shelfY, d * 0.8],
              [side * (w / 2 - 0.011), (upperBottom + shelfY) / 2, -d * 0.1],
              white,
            )
          const hangingY = shelfY - 0.069
          for (const x of [-w * 0.477, w * 0.477])
            rod(upperUnit, [x, hangingY, d * 0.26], [x, shelfY, d * 0.26], 0.011, steel)
          rod(
            upperUnit,
            [-w * 0.48, hangingY, d * 0.26],
            [w * 0.48, hangingY, d * 0.26],
            0.012,
            steel,
          )
          batchStaticParts(upperUnit)
        } else if (item.kind === 'mirror') {
          box(g, [w, h, d], [0, h / 2, 0], white)
          const front = d / 2 + 0.008
          // One planar reflection spans all three doors. Their joints are separate trim.
          box(g, [w, h - 0.024, 0.007], [0, h / 2, d / 2 + 0.0035], steel)
          const face = new Reflector(new THREE.PlaneGeometry(w, h - 0.024), {
            color: readColor('mirror'),
            textureWidth: 768,
            textureHeight: 768,
            multisample: 0,
          })
          face.position.set(0, h / 2, front)
          face.visible = false
          g.add(face)
          mirrors.push({ room: item.room, face })
          for (const x of [-w / 6, w / 6])
            box(g, [0.003, h - 0.024, 0.004], [x, h / 2, front + 0.002], dark)
          const strip = material(
            'ceramic',
            { emissive: readColor('light'), emissiveIntensity: 1.25 },
            false,
          )
          box(g, [w, 0.012, 0.016], [0, h - 0.007, front], strip)
        } else if (item.kind === 'shower') {
          box(g, [w, 0.035, d], [0, 0.018, 0], pale)
          box(g, [0.025, h, d * 0.9], [-w / 2 + 0.018, h / 2, 0], glassMaterial)
          box(g, [w * 0.85, h, 0.025], [0, h / 2, -d / 2 + 0.018], glassMaterial)
          const showerX = w * 0.24,
            showerBack = -d * 0.4
          rod(g, [showerX, 0.08, showerBack], [showerX, h * 0.72, showerBack], 0.012, dark)
          rod(
            g,
            [showerX, h * 0.72, showerBack],
            [showerX, h * 0.72, showerBack + d * 0.13],
            0.012,
            dark,
          )
          rod(
            g,
            [showerX, h * 0.72, showerBack + d * 0.13],
            [showerX, h * 0.72 - 0.04, showerBack + d * 0.13],
            0.012,
            dark,
          )
          const head = new THREE.Mesh(
            new THREE.CylinderGeometry(Math.min(w, d) * 0.16, Math.min(w, d) * 0.16, 0.025, 20),
            dark,
          )
          head.position.set(showerX, h * 0.72 - 0.04, showerBack + d * 0.13)
          g.add(head)
        } else if (item.kind === 'hood') {
          const hoodBottom = 0,
            hoodHeight = h * 0.2,
            upperBottom = hoodBottom + hoodHeight
          const upperHeight = h - upperBottom
          box(g, [w, upperHeight, d], [0, upperBottom + upperHeight / 2, 0], white)
          for (let n = 0; n < 3; n++) {
            const x = -w / 2 + (w * (n + 0.5)) / 3
            box(
              g,
              [w / 3 - 0.008, upperHeight - 0.04, 0.025],
              [x, upperBottom + upperHeight / 2, d / 2 + 0.014],
              white,
            )
          }
          box(g, [w * 0.9, hoodHeight, d * 0.9], [0, hoodBottom + hoodHeight / 2, 0], dark)
          box(
            g,
            [w * 0.82, 0.035, d * 0.8],
            [0, hoodBottom + hoodHeight * 0.24, d / 2 + 0.012],
            screen,
          )
          box(g, [w * 0.72, 0.025, d * 0.84], [0, hoodBottom - 0.014, 0], dark)
          box(g, [w * 0.3, 0.022, d * 0.25], [0, hoodBottom + hoodHeight * 0.72, -d * 0.22], dark)
        } else if (item.kind === 'curtain') {
          if (item.variant === 'roman') {
            box(g, [w, h * 0.54, d * 0.45], [0, h * 0.29, 0], linen)
            for (const y of [0.12, 0.2, 0.28, 0.36, 0.44, 0.52])
              rounded(g, [w, h * 0.035, d * 0.62], [0, h * y, 0], linen)
            const stripeCount = Math.max(5, Math.round(w / 0.18))
            for (let n = 0; n < stripeCount; n++) {
              const stripe = n % 2 ? rust : linen
              const stripeWidth = w / stripeCount,
                stripeHeight = h * 0.42,
                radius = stripeWidth / 2
              const scallop = new THREE.Shape()
              scallop.moveTo(-radius, stripeHeight)
              scallop.lineTo(-radius, radius)
              scallop.quadraticCurveTo(-radius, 0, 0, 0)
              scallop.quadraticCurveTo(radius, 0, radius, radius)
              scallop.lineTo(radius, stripeHeight)
              scallop.closePath()
              shapeExtrusion(
                g,
                scallop,
                d * 0.56,
                [-w / 2 + (w * (n + 0.5)) / stripeCount, h * 0.58, -d * 0.28],
                stripe,
              )
            }
            box(g, [w + 0.06, 0.025, 0.04], [0, h, 0], dark)
          } else {
            const layered = model.furniture.some((other) => {
              if (
                other === item ||
                other.kind !== 'curtain' ||
                other.room !== item.room ||
                (other.finish === 'linen') === (item.finish === 'linen') ||
                Math.abs(Math.sin((other.rotation ?? 0) - g.rotation.y)) > 0.001
              )
                return false
              const dx = other.position[0] - item.position[0],
                dz = other.position[1] - item.position[1],
                cosine = Math.cos(g.rotation.y),
                sine = Math.sin(g.rotation.y)
              return (
                Math.abs(dx * cosine - dz * sine) < (w + other.size[0]) / 2 &&
                Math.abs(dx * sine + dz * cosine) < (d + other.size[1]) / 2
              )
            })
            const pleats = Math.max(4, Math.round(w / 0.075)),
              segments = pleats * 12,
              foldDepth = d * (layered ? 0.4 : 0.7),
              layerOffset = layered ? d * (item.finish === 'linen' ? 0.27 : -0.27) : 0,
              thickness = Math.min(0.008, foldDepth * 0.16),
              frontOffset = -thickness / 2,
              backOffset = thickness / 2,
              positions: number[] = [],
              uvs: number[] = [],
              indices: number[] = []
            const rows = 12,
              stride = rows + 1,
              sideStride = (segments + 1) * stride
            for (const side of [frontOffset, backOffset])
              for (let n = 0; n <= segments; n++) {
                const across = n / segments
                for (let row = 0; row <= rows; row++) {
                  const up = row / rows,
                    relax = (1 - up) ** 2,
                    phase =
                      across * pleats * Math.PI * 2 +
                      (0.13 + 0.65 * relax) * Math.sin(across * 9 + 1.4 * up),
                    x =
                      -w / 2 +
                      w * across +
                      w * 0.02 * Math.sin(across * Math.PI) * Math.sin(up * Math.PI),
                    y = h * up + 0.014 * (1 - up) ** 6 * (0.5 + Math.cos(phase) / 2),
                    z =
                      ((Math.cos(phase) * (foldDepth - thickness)) / 2) *
                        (0.85 + 0.15 * Math.sin(13 * across + up)) +
                      side +
                      layerOffset
                  positions.push(x, y, z)
                  uvs.push(
                    (across * w) / (textileWorldSize * textileFallbackRepeat),
                    y / (textileWorldSize * textileFallbackRepeat),
                  )
                }
              }
            for (let n = 0; n < segments; n++) {
              for (let row = 0; row < rows; row++) {
                const front = n * stride + row,
                  nextFront = front + stride,
                  back = sideStride + front,
                  nextBack = sideStride + nextFront
                indices.push(front, front + 1, nextFront + 1, front, nextFront + 1, nextFront)
                indices.push(back, nextBack, nextBack + 1, back, nextBack + 1, back + 1)
              }
              const front = n * stride,
                nextFront = front + stride,
                back = sideStride + front,
                nextBack = sideStride + nextFront
              indices.push(front, nextFront, nextBack, front, nextBack, back)
              indices.push(
                front + rows,
                nextBack + rows,
                nextFront + rows,
                front + rows,
                back + rows,
                nextBack + rows,
              )
            }
            for (const n of [0, segments])
              for (let row = 0; row < rows; row++) {
                const front = n * stride + row,
                  back = sideStride + front
                if (n === 0) indices.push(front, back, back + 1, front, back + 1, front + 1)
                else indices.push(front, front + 1, back + 1, front, back + 1, back)
              }
            const pleatedGeometry = new THREE.BufferGeometry()
            pleatedGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
            pleatedGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
            pleatedGeometry.setIndex(indices)
            pleatedGeometry.computeVertexNormals()
            const pleatedCurtain = new THREE.Mesh(
              pleatedGeometry,
              item.finish === 'linen' ? sheer : drape,
            )
            pleatedCurtain.castShadow = item.finish !== 'linen'
            pleatedCurtain.receiveShadow = true
            g.add(pleatedCurtain)
            box(g, [w + 0.06, 0.02, 0.04], [0, h, 0], dark)
          }
        } else if (item.kind === 'ceiling') {
          const band = 0.26
          for (const x of [-w / 2 + band / 2, w / 2 - band / 2])
            box(g, [band, h, d], [x, h / 2, 0], white)
          for (const z of [-d / 2 + band / 2, d / 2 - band / 2])
            box(g, [w, h, band], [0, h / 2, z], white)
          box(g, [w, 0.06, d], [0, h + 0.03, 0], white)
          const lens = material(
            'ceramic',
            { emissive: readColor('downlight'), emissiveIntensity: 1.1 },
            false,
          )
          for (const z of [-d * 0.33, 0, d * 0.33])
            for (const x of [-w / 2 + band / 2, w / 2 - band / 2]) {
              sphere(g, [0.08, 0.008, 0.08], [x, -0.004, z], lens)
              const beam = new THREE.SpotLight(readColor('downlight'), 0.78, 2.6, 0.65, 0.85)
              beam.position.set(x, -0.018, z).applyEuler(g.rotation).add(g.position)
              beam.target.position.copy(beam.position)
              beam.target.position.y = 0
              downlights.add(beam, beam.target)
            }
          for (let n = 0; n < 5; n++)
            box(g, [w * 0.55, 0.005, 0.012], [0, -0.006, d / 2 - 0.18 + n * 0.024], dark)
        } else if (item.kind === 'pendant') {
          const mount = Math.max(h, model.referenceHeight - elevation - 0.018)
          rod(g, [0, mount, 0], [0, h * 0.15, 0], 0.006, dark)
          sphere(g, [0.138, 0.08, 0.138], [0, mount - 0.017, 0], dark)
          if (item.variant === 'amber') {
            sphere(g, [w * 0.52, h * 0.35, d * 0.52], [0, h * 0.2, 0], warmGlass)
            sphere(g, [w * 0.26, h * 0.14, d * 0.26], [0, h * 0.2, 0], pale)
          } else {
            // One continuous fluted glass shade. Twist each lobe toward the lower finial.
            const globe = new THREE.SphereGeometry(1, 80, 18)
            const points = globe.getAttribute('position')
            for (let n = 0; n < points.count; n++) {
              const x = points.getX(n),
                y = points.getY(n),
                z = points.getZ(n)
              const flute = Math.cos(10 * Math.atan2(z, x) + 2.3 * y)
              const radius = 0.459 + 0.04 * flute
              points.setXYZ(
                n,
                x * w * radius,
                y * w * (0.129 + 0.046 * flute * (1 - y * y)),
                z * d * radius,
              )
            }
            globe.computeVertexNormals()
            const shade = new THREE.Mesh(globe, pale)
            shade.position.y = w * 0.32
            shade.castShadow = shade.receiveShadow = true
            g.add(shade)
            rod(g, [0, w * 0.49, 0], [0, w * 0.066, 0], 0.009, dark)
            sphere(g, [0.06, 0.062, 0.06], [0, w * 0.5, 0], dark)
            sphere(g, [0.054, 0.08, 0.054], [0, w * 0.078, 0], dark)
          }
        } else if (item.kind === 'flushLight') {
          const square = item.variant === 'square'
          if (square) {
            box(g, [w, h, d], [0, h * 0.45, 0], dark)
            box(g, [w * 0.86, 0.012, d * 0.86], [0, -h * 0.12, 0], pale)
          } else {
            const radius = Math.min(w, d) * 0.42
            const disc = new THREE.Mesh(
              new THREE.CylinderGeometry(radius, radius, Math.max(0.025, h * 0.18), 32),
              white,
            )
            disc.position.set(0, h * 0.45, 0)
            disc.castShadow = true
            disc.receiveShadow = true
            g.add(disc)
            const lightDisc = new THREE.Mesh(
              new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, 0.014, 32),
              pale,
            )
            lightDisc.position.set(0, h * 0.33, 0)
            g.add(lightDisc)
          }
        } else if (item.kind === 'chandelier' || item.kind === 'fanLight') {
          rod(g, [0, h, 0], [0, h * 0.3, 0], 0.017, dark)
          sphere(g, [0.14, 0.024, 0.14], [0, h - 0.012, 0], dark)
          sphere(g, [0.21, 0.12, 0.21], [0, h * 0.3, 0], wood)
          if (item.kind === 'chandelier')
            for (let n = 0; n < 6; n++) {
              const angle = (n * Math.PI) / 3,
                x = Math.cos(angle) * w * 0.34,
                z = Math.sin(angle) * d * 0.34
              rod(g, [0, h * 0.3, 0], [x, h * 0.17, z], 0.008, dark)
              sphere(g, [0.19, 0.18, 0.19], [x, 0.1, z], pale)
            }
          else
            for (let n = 0; n < 3; n++) {
              const angle = (n * Math.PI * 2) / 3
              const blade = sphere(
                g,
                [w * 0.45, 0.018, d * 0.12],
                [Math.cos(angle) * w * 0.28, h * 0.31, Math.sin(angle) * d * 0.28],
                wood,
              )
              blade.rotation.y = -angle
            }
          if (item.kind === 'fanLight') sphere(g, [0.18, 0.07, 0.18], [0, h * 0.16, 0], pale)
        } else if (item.kind === 'toilet') {
          rounded(g, [w * 0.86, h * 1.15, d * 0.23], [0, h * 0.6, -d * 0.35], pale)
          sphere(g, [w * 0.65, h * 0.65, d * 0.67], [0, h * 0.33, d * 0.06], pale)
          sphere(g, [w, 0.08, d * 0.77], [0, h, d * 0.06], pale)
        } else if (item.kind === 'refrigerator') {
          const lowerTop = h * 0.35,
            front = d / 2 - 0.026
          box(g, [w, h, d - 0.052], [0, h / 2, -0.026], white, 0, 0.012)
          box(g, [w - 0.014, h - 0.02, 0.012], [0, h / 2, front - 0.025], steel)
          for (const side of [-1, 1])
            box(
              g,
              [w / 2 - 0.004, h - lowerTop - 0.012, 0.052],
              [(side * w) / 4, (lowerTop + h) / 2 + 0.006, front],
              pale,
              0,
              0.007,
            )
          for (const ratio of [0.25, 0.75])
            box(
              g,
              [w - 0.003, lowerTop / 2 - 0.021, 0.052],
              [0, lowerTop * ratio, front],
              pale,
              0,
              0.008,
            )
        } else if (item.kind === 'sideboard') {
          const baseTop = h * 0.28,
            topThickness = 0.026,
            nicheBottom = baseTop + topThickness,
            nicheTop = h * 0.55,
            middleTop = h * 0.72,
            front = d / 2 + 0.014
          box(g, [w, baseTop, d], [0, baseTop / 2, 0], white)
          box(g, [w, topThickness, d], [0, baseTop + topThickness / 2, 0], wood)
          for (let n = 0; n < 3; n++) {
            const x = -w / 2 + (w * (n + 0.5)) / 3
            box(g, [w / 3 - 0.008, baseTop - 0.04, 0.025], [x, baseTop / 2, front], white)
            sphere(
              g,
              [0.03, 0.03, 0.031],
              [x + (n === 2 ? -1 : 1) * (w / 6 - 0.043), baseTop - 0.061, front + 0.023],
              brass,
            )
          }
          box(
            g,
            [w - 0.05, nicheTop - nicheBottom, 0.025],
            [0, (nicheBottom + nicheTop) / 2, -d / 2 + 0.025],
            wood,
          )
          for (const x of [-w / 2 + 0.025, w / 2 - 0.025])
            box(
              g,
              [0.05, nicheTop - nicheBottom, d * 0.92],
              [x, (nicheBottom + nicheTop) / 2, 0],
              wood,
            )
          box(g, [w - 0.05, 0.026, d * 0.92], [0, nicheTop, 0], wood)
          box(g, [w, middleTop - nicheTop, d * 0.92], [0, (nicheTop + middleTop) / 2, 0], wood)
          for (let n = 0; n < 2; n++) {
            const x = -w / 4 + (w * n) / 2,
              y = (nicheTop + middleTop) / 2
            box(g, [w / 2 - 0.012, middleTop - nicheTop - 0.05, 0.026], [x, y, front + 0.014], wood)
          }
          box(g, [w, h - middleTop, d], [0, (middleTop + h) / 2, 0], white)
          for (let n = 0; n < 3; n++) {
            const x = -w / 2 + (w * (n + 0.5)) / 3
            box(
              g,
              [w / 3 - 0.008, h - middleTop - 0.04, 0.025],
              [x, (middleTop + h) / 2, front],
              white,
            )
          }
        } else if (item.kind === 'airFryer') {
          const bodyWidth = w * 0.88,
            bodyDepth = d * 0.9,
            bodyHeight = h * 0.75
          const radius = Math.min(w, d, h) * 0.1,
            front = bodyDepth / 2 + d * 0.012
          box(g, [bodyWidth, bodyHeight, bodyDepth], [0, bodyHeight / 2, 0], pale, 0, radius)
          box(
            g,
            [w * 0.78, h * 0.06, d * 0.72],
            [0, bodyHeight + h * 0.03, 0],
            white,
            0,
            radius * 0.45,
          )
          box(g, [w * 0.72, h * 0.24, d * 0.018], [0, h * 0.26, front], white, 0, radius * 0.25)
          box(g, [w * 0.72, h * 0.014, d * 0.01], [0, h * 0.395, front], dark)
          box(
            g,
            [w * 0.08, h * 0.22, d * 0.06],
            [0, h * 0.26, front + d * 0.028],
            pale,
            0,
            radius * 0.3,
          )
          const knobRadius = Math.min(w, d) * 0.065,
            knobHeight = h * 0.075
          for (const x of [-w * 0.2, w * 0.2]) {
            const knob = new THREE.Mesh(
              new THREE.CylinderGeometry(knobRadius, knobRadius * 0.92, knobHeight, 20),
              pale,
            )
            knob.position.set(x, bodyHeight + h * 0.06 + knobHeight / 2, 0)
            knob.castShadow = true
            knob.receiveShadow = true
            g.add(knob)
          }
        } else if (item.kind === 'soyMilkMaker') {
          const baseWidth = w * 0.82,
            baseDepth = d * 0.84,
            baseHeight = h * 0.26
          const radius = Math.min(w, d, h) * 0.055,
            front = baseDepth / 2 + d * 0.014
          box(g, [baseWidth, baseHeight, baseDepth], [0, baseHeight / 2, 0], pale, 0, radius)
          box(g, [w * 0.66, h * 0.09, d * 0.024], [0, h * 0.22, front], white, 0, radius * 0.25)
          box(g, [w * 0.16, h * 0.045, d * 0.012], [0, h * 0.235, front + d * 0.007], screen)
          const buttonRadius = Math.min(w, d, h) * 0.025
          sphere(
            g,
            [buttonRadius * 2, buttonRadius * 2, buttonRadius * 1.4],
            [w * 0.23, h * 0.235, front + d * 0.012],
            dark,
          )
          const cupWidth = w * 0.6,
            cupDepth = d * 0.6,
            cupBottom = h * 0.3,
            cupHeight = h * 0.52
          box(g, [cupWidth, h * 0.06, cupDepth], [0, h * 0.285, 0], pale, 0, radius * 0.5)
          const cup = new THREE.Mesh(
            new THREE.CylinderGeometry(cupWidth / 2, cupWidth * 0.46, cupHeight, 16),
            glassMaterial,
          )
          cup.position.y = cupBottom + cupHeight / 2
          cup.scale.z = cupDepth / cupWidth
          g.add(cup)
          const lid = new THREE.Mesh(
            new THREE.CylinderGeometry(cupWidth * 0.51, cupWidth * 0.51, h * 0.06, 16),
            white,
          )
          lid.position.y = cupBottom + cupHeight + h * 0.03
          lid.scale.z = cupDepth / cupWidth
          g.add(lid)
          sphere(g, [w * 0.16, h * 0.045, d * 0.12], [0, h * 0.9, 0], pale)
          const handleRadius = Math.min(w, d, h) * 0.014,
            handleStart = cupWidth / 2 - w * 0.01,
            handleEnd = cupWidth / 2 + w * 0.09
          rod(g, [handleStart, h * 0.5, 0], [handleEnd, h * 0.5, 0], handleRadius, pale)
          rod(g, [handleEnd, h * 0.5, 0], [handleEnd, h * 0.68, 0], handleRadius, pale)
          rod(g, [handleEnd, h * 0.68, 0], [handleStart, h * 0.68, 0], handleRadius, pale)
        } else if (item.kind === 'cabinet' && item.variant === 'wardrobe') {
          const base = 0.068,
            front = d / 2 + 0.012
          const corner = model.furniture.some(
            (other) =>
              other.room === item.room &&
              other.variant === 'wardrobe' &&
              Math.abs(Math.sin((other.rotation ?? 0) - g.rotation.y)) > 0.99,
          )
          const doors = corner
            ? Math.max(2, Math.round(w / 0.46))
            : 2 * Math.max(1, Math.round(w / 0.82))
          const width = w / doors
          const drawerTop = h * (corner ? 0.36 : 0.26),
            upper = corner ? h : h * 0.8
          const knob = (x: number, y: number) =>
            sphere(g, [0.028, 0.028, 0.03], [x, y, front + 0.021], brass)
          box(g, [w, h, d], [0, h / 2, 0], white)
          box(g, [w - 0.005, h - base, 0.002], [0, (h + base) / 2, d / 2 + 0.001], cabinetRecess)
          for (let n = 0; n < doors; n++) {
            const x = width * (n + 0.5) - w / 2
            const handle = x + (n % 2 || n === doors - 1 ? -1 : 1) * (width / 2 - 0.038)
            const drawers = n >= doors - 2 && doors % 2 === 0
            const bottom = drawers || corner ? drawerTop : base
            const panel = (from: number, to: number) =>
              box(g, [width - 0.004, to - from - 0.004, 0.021], [x, (from + to) / 2, front], white)
            panel(bottom, upper)
            knob(handle, corner ? drawerTop + 0.045 : h * 0.46)
            if (upper !== h) {
              panel(upper, h)
              knob(handle, upper + 0.045)
            }
            if (!drawers && corner) {
              panel(base, bottom)
              knob(handle, bottom - 0.045)
            }
            if (drawers && n === doors - 1) {
              for (const ratio of [0.25, 0.75]) {
                const y = base + (drawerTop - base) * ratio
                box(
                  g,
                  [width * 2 - 0.005, (drawerTop - base) / 2 - 0.005, 0.021],
                  [x - width / 2, y, front],
                  white,
                )
                knob(x - width / 2, y)
              }
            }
          }
        } else if (item.kind === 'cabinet' && item.variant === 'shoe') {
          const base = h * 0.08,
            front = d / 2 + 0.014,
            usable = h - base
          const nicheWidth = w * 0.48,
            nicheX = w * 0.25,
            doorX = -w * 0.25
          const nicheBottom = h * 0.43,
            nicheTop = h * 0.61
          box(g, [w, usable, 0.025], [0, base + usable / 2, -d / 2 + 0.025], white)
          box(
            g,
            [nicheWidth, nicheTop - nicheBottom, 0.028],
            [nicheX, (nicheTop + nicheBottom) / 2, -d / 2 + 0.045],
            wood,
          )
          for (const y of [nicheBottom, nicheTop])
            box(g, [nicheWidth, 0.025, d], [nicheX, y, 0], wood)
          for (const x of [-w / 2 + 0.02, 0, w / 2 - 0.02])
            box(g, [0.04, usable - 0.04, d], [x, base + usable / 2, 0], white)
          for (const y of [base + 0.01, h - 0.01]) box(g, [w, 0.02, d], [0, y, 0], white)
          for (const [x, bottom, top] of [
            [doorX, base, nicheTop],
            [doorX, nicheTop, h],
            [nicheX, base, nicheBottom],
            [nicheX, nicheTop, h],
          ]) {
            box(g, [nicheWidth, top - bottom - 0.01, 0.025], [x, (top + bottom) / 2, front], white)
            const handleY = bottom === base ? top - 0.045 : bottom + 0.045
            for (const sign of [-1, 1])
              sphere(
                g,
                [0.035, 0.04, 0.035],
                [x + sign * nicheWidth * 0.09, handleY, front + 0.025],
                brass,
              )
          }
          for (const x of [-w / 2 + 0.05, w / 2 - 0.05])
            box(g, [0.05, base, d], [x, base / 2, 0], white)
        } else {
          const sink = item.fixture === 'sink' || item.kind === 'basin'
          const bottom = item.kind === 'basin' ? h * 0.27 : 0
          const bodyHeight = h - bottom - 0.039
          const center = bottom + bodyHeight / 2
          if (sink) {
            // Keep the carcass open under the worktop so the bowl can drop into it.
            const panel = Math.min(0.03, w * 0.04)
            for (const side of [-1, 1])
              box(g, [panel, bodyHeight, d], [(side * (w - panel)) / 2, center, 0], finish)
            box(g, [w - panel * 2, bodyHeight, panel], [0, center, -d / 2 + panel / 2], finish)
            box(g, [w - panel * 2, panel, d - panel], [0, bottom + panel / 2, 0], finish)
            sinkTop(g, w, d, h, item.kind)
          } else {
            box(g, [w, bodyHeight, d], [0, center, 0], finish)
            box(
              g,
              [w + 0.012, 0.039, d + 0.022],
              [0, h - 0.0195, 0.009],
              item.kind === 'cabinet' ? finish : pale,
              0,
              0.006,
            )
          }
          const doors = Math.max(2, Math.round(w / 0.48))
          const recessed = item.kind === 'counter' && d > 0.35
          for (let n = 0; n < doors; n++) {
            const x = w * ((n + 0.5) / doors - 0.5)
            box(
              g,
              [w / doors - 0.005, bodyHeight - (recessed ? 0.046 : 0.01), 0.019],
              [x, center, d / 2 + 0.0095],
              finish,
              0,
              0.002,
            )
          }
          if (recessed) {
            box(g, [w - 0.01, 0.021, 0.013], [0, h - 0.05, d / 2 + 0.007], dark)
          }
          if (item.fixture === 'cooktop') {
            box(g, [w * 0.4, 0.022, d * 0.69], [0, h + 0.011, 0], screen, 0, 0.006)
            for (const x of [-w * 0.105, w * 0.105]) {
              const ring = new THREE.Mesh(new THREE.TorusGeometry(0.103, 0.008, 8, 32), dark)
              ring.rotation.x = Math.PI / 2
              ring.position.set(x, h + 0.047, 0)
              g.add(ring)
              rod(g, [x, h + 0.02, 0], [x, h + 0.049, 0], 0.058, dark)
              for (let n = 0; n < 4; n++) {
                const a = (n * Math.PI) / 2
                box(
                  g,
                  [0.076, 0.043, 0.009],
                  [x + 0.112 * Math.cos(a), h + 0.043, -0.112 * Math.sin(a)],
                  dark,
                  a,
                )
              }
            }
          }
        }
        batchStaticParts(g)
        g.traverse((node) => {
          if ((node as Three.Mesh).isMesh) pickable.push(node)
        })
      }
      const selectionOutline = new THREE.Box3Helper(new THREE.Box3(), readColor('highlight'))
      selectionOutline.visible = false
      scene.add(selectionOutline)
      for (const mat of Array.isArray(selectionOutline.material)
        ? selectionOutline.material
        : [selectionOutline.material]) {
        materials.add(mat)
        roleMaterials.push({
          material: mat as Three.Material & { color: Three.Color },
          role: 'highlight',
        })
      }

      const roleName = {
        greenPipe: 'green-pipe',
        orangePipe: 'orange-pipe',
        network: 'network',
        fiber: 'fiber',
        lighting: 'lighting',
        switch: 'outlet',
        waterPipe: 'water-pipe',
        drainPipe: 'drain-pipe',
        outlet: 'outlet',
        cableDuct: 'gray-pipe',
      }
      const objectColor = (object: SceneObject) =>
        object.kind === 'guide'
          ? 'water-guide'
          : object.signal === 'tv'
            ? 'tv'
            : object.signal === 'unidentified'
              ? 'gray-pipe'
              : object.surfaceColor
                ? `${object.surfaceColor}-pipe`
                : roleName[object.role]
      const routeColor = (object: SceneObject) =>
        object.surfaceColor
          ? `${object.surfaceColor}-pipe`
          : object.category === 'network' || object.category === 'diagramNetwork'
            ? 'green-pipe'
            : object.category === 'outlets' ||
                object.category === 'switches' ||
                object.category === 'lighting'
              ? 'orange-pipe'
              : object.category === 'water'
                ? 'blue-pipe'
                : objectColor(object)
      const routeDiameter = (object: SceneObject) => {
        const route = object.route
        const fallback = object.category === 'water' ? 0.04 : 0.025
        const targetId = route?.to?.object
        if (object.kind === 'region' && targetId) {
          const target = model.objects.find((item) => item.id === targetId)
          return Math.min(object.displayDiameter ?? fallback, target?.displayDiameter ?? fallback)
        }
        const reference = (route?.references ?? [])
          .map((id) => model.objects.find((item) => item.id === id))
          .find(
            (item) =>
              item?.kind === 'region' &&
              (item.category === object.category || item.role === object.role) &&
              item.displayDiameter !== undefined,
          )
        return reference?.displayDiameter ?? fallback
      }
      const pickMaterial = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
      materials.add(pickMaterial)
      const highlightMaterial = material('highlight', {
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.BackSide,
      })
      const addPipe = (
        g: Three.Group,
        points: Three.Vector3[],
        radius: number,
        mat: Three.Material,
      ) => {
        const curve = new THREE.CurvePath<Three.Vector3>()
        let from = points[0]
        for (let i = 1; i < points.length; i++) {
          if (i === points.length - 1) {
            curve.add(new THREE.LineCurve3(from, points[i]))
            break
          }
          const corner = points[i],
            next = points[i + 1]
          const inset = Math.min(
            radius * 2.5,
            from.distanceTo(corner) * 0.25,
            next.distanceTo(corner) * 0.25,
          )
          const before = corner
            .clone()
            .lerp(from, inset / Math.max(0.000001, from.distanceTo(corner)))
          const after = corner
            .clone()
            .lerp(next, inset / Math.max(0.000001, next.distanceTo(corner)))
          curve.add(new THREE.LineCurve3(from, before))
          curve.add(new THREE.QuadraticBezierCurve3(before, corner, after))
          from = after
        }
        const segments = Math.max(24, points.length * 12)
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 10, false), mat)
        g.add(mesh)
        pickable.push(mesh)
        // Wider invisible picking geometry keeps fine conduit readable at its display diameter.
        const pick = new THREE.Mesh(
          new THREE.TubeGeometry(curve, segments, Math.max(radius + 0.025, 0.045), 6, false),
          pickMaterial,
        )
        pick.userData.pickProxy = true
        g.add(pick)
        pickable.push(pick)
        const highlight = new THREE.Group()
        const halo = new THREE.Mesh(
          new THREE.TubeGeometry(curve, segments, radius + 0.012, 8, false),
          highlightMaterial,
        )
        halo.userData.fixedColor = true
        halo.userData.pickProxy = true
        highlight.add(halo)
        for (const point of [points[0], points[points.length - 1]]) {
          const marker = new THREE.Mesh(
            new THREE.SphereGeometry(Math.max(radius * 1.35, 0.04), 12, 8),
            highlightMaterial,
          )
          marker.position.copy(point)
          marker.userData.fixedColor = true
          marker.userData.pickProxy = true
          highlight.add(marker)
        }
        highlight.visible = false
        g.add(highlight)
        return { mesh, pick, highlight }
      }
      for (const object of model.objects) {
        const g = new THREE.Group()
        g.userData.selection = `object:${object.id}`
        const points = object.path.map((point) => new THREE.Vector3(...point))
        if (object.kind === 'region') {
          const radius = (object.displayDiameter ?? (object.role === 'drainPipe' ? 0.1 : 0.025)) / 2
          const { highlight } = addPipe(
            g,
            points,
            radius,
            material(objectColor(object), { roughness: 0.48 }),
          )
          objectHighlights.set(object.id, highlight)
        } else if (object.kind === 'relationship' || object.kind === 'guide') {
          const mat = new LineMaterial({
            color: readColor(objectColor(object)),
            linewidth: 2.5,
            dashed: true,
            dashSize: object.kind === 'guide' ? 0.24 : 0.16,
            gapSize: 0.11,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
          })
          materials.add(mat)
          const line = new Line2(new LineGeometry().setPositions(object.path.flat()), mat)
          // CSS-pixel width keeps functional guides legible at every zoom level above the scan context.
          line.renderOrder = 10
          line.computeLineDistances()
          g.add(line)
          pickable.push(line)
          const markerMat = material(objectColor(object), { depthTest: false })
          for (const [index, p] of points.entries()) {
            // Referenced boxes already mark this endpoint and must stay directly selectable.
            if (object.endpointBoxes?.[index] || object.links?.[index]) continue
            const marker = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), markerMat)
            marker.position.copy(p)
            g.add(marker)
            pickable.push(marker)
          }
        } else {
          const point = points[0]
          if (object.category === 'network') {
            // Functional endpoints do not assert separate installed socket plates.
            const marker = new THREE.Mesh(
              new THREE.SphereGeometry(0.04, 16, 12),
              material(objectColor(object)),
            )
            marker.position.copy(point)
            marker.userData.selection = `object:${object.id}`
            g.add(marker)
            pickable.push(marker)
          } else if (object.category === 'lighting' && !object.trace) {
            const markerMaterial = material(roleName[object.role], {
              transparent: true,
              opacity: 0.92,
              side: THREE.DoubleSide,
            })
            const marker = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.14, 24), markerMaterial)
            marker.rotation.x = -Math.PI / 2
            marker.position.copy(point)
            marker.position.y += 0.012
            marker.userData.selection = `object:${object.id}`
            g.add(marker)
            pickable.push(marker)
            const center = new THREE.Mesh(new THREE.CircleGeometry(0.035, 20), markerMaterial)
            center.rotation.x = -Math.PI / 2
            center.position.copy(point)
            center.position.y += 0.014
            g.add(center)
            pickable.push(center)
          } else if (object.category === 'outlets' || object.category === 'switches') {
            const panelCount = object.category === 'switches' ? object.keyCount : object.outletCount
            if (panelCount && panelCount > 0) {
              const physical = new THREE.Group()
              physical.position.copy(point)
              physical.rotation.y = object.rotation ?? 0
              g.add(physical)
              const highlight = new THREE.Group()
              const [displayWidth, displayHeight, displayDepth] = object.displaySize ?? [
                0.12, 0.12, 0.025,
              ]
              const panelSize = object.category === 'switches' ? displayWidth : 0.086
              const panelHeight = object.category === 'switches' ? displayHeight : panelSize
              const panelDepth = object.category === 'switches' ? displayDepth : 0.018
              if (object.category === 'outlets')
                supportingWall(
                  roomWalls,
                  point.x,
                  point.z,
                  physical.rotation.y,
                  panelSize * panelCount,
                  panelDepth,
                )?.outlets.push(object)
              const panelSpacing = object.category === 'switches' ? 0 : 0.094
              const offset = ((panelCount - 1) * panelSpacing) / 2
              if (object.category === 'switches') {
                const keyGap = Math.min(0.006, panelSize / (panelCount * 4), panelHeight / 8)
                const keyWidth = (panelSize - (panelCount + 1) * keyGap) / panelCount
                const keyHeight = panelHeight - keyGap * 2
                const firstKeyX = -panelSize / 2 + keyGap + keyWidth / 2
                const keyDepth = Math.min(0.008, panelDepth * 0.4)
                const keyZ = (panelDepth - keyDepth) / 2
                const plate = box(
                  physical,
                  [panelSize, panelHeight, panelDepth - keyDepth],
                  [0, 0, -keyDepth / 2],
                  white,
                )
                plate.userData.fixedColor = true
                plate.userData.selection = `object:${object.id}`
                pickable.push(plate)
                for (let index = 0; index < panelCount; index++) {
                  const x = firstKeyX + index * (keyWidth + keyGap)
                  const key = box(physical, [keyWidth, keyHeight, keyDepth], [x, 0, keyZ], white)
                  key.userData.fixedColor = true
                  key.userData.selection = `object:${object.id}`
                  pickable.push(key)
                  if (index > 0) {
                    const separator = box(
                      physical,
                      [keyGap, keyHeight * 0.82, keyDepth],
                      [x - keyWidth / 2 - keyGap / 2, 0, keyZ],
                      dark,
                    )
                    separator.userData.fixedColor = true
                    separator.userData.selection = `object:${object.id}`
                    pickable.push(separator)
                  }
                }
              } else
                for (let index = 0; index < panelCount; index++) {
                  const x = index * panelSpacing - offset
                  const panel = box(physical, [panelSize, panelSize, panelDepth], [x, 0, 0], white)
                  panel.userData.fixedColor = true
                  panel.userData.selection = `object:${object.id}`
                  pickable.push(panel)
                }
              const outlineWidth =
                object.category === 'switches'
                  ? panelSize + 0.012
                  : panelSize + (panelCount - 1) * panelSpacing + 0.012
              const outlineHeight = panelHeight + 0.012
              const outlineMaterial = material('highlight', { depthWrite: false })
              for (const sign of [-1, 1]) {
                box(
                  highlight,
                  [outlineWidth, 0.004, 0.004],
                  [0, (sign * outlineHeight) / 2, panelDepth / 2 + 0.004],
                  outlineMaterial,
                ).userData.fixedColor = true
                box(
                  highlight,
                  [0.004, outlineHeight, 0.004],
                  [(sign * outlineWidth) / 2, 0, panelDepth / 2 + 0.004],
                  outlineMaterial,
                ).userData.fixedColor = true
              }
              highlight.visible = false
              physical.add(highlight)
              objectHighlights.set(object.id, highlight)
            } else {
              // A point marker does not assert an unconfirmed socket or switch type.
              const panel = box(
                g,
                object.displaySize ?? [0.12, 0.12, 0.025],
                point.toArray(),
                material(roleName[object.role]),
                object.rotation ?? 0,
              )
              if (object.mount === 'ceiling' || object.mount === 'floor')
                panel.rotation.x = Math.PI / 2
              panel.userData.selection = `object:${object.id}`
              pickable.push(panel)
            }
          } else {
            const physical = new THREE.Group()
            physical.position.copy(point)
            physical.rotation.y = object.rotation ?? 0
            if (object.mount === 'ceiling' || object.mount === 'floor')
              physical.rotation.x = Math.PI / 2
            g.add(physical)
            const [width, height, depth] = object.displaySize ?? [0.1, 0.1, 0.035]
            const casing = material(objectColor(object), { roughness: 0.62 })
            if (object.boxStyle === 'open') {
              const rim = Math.min(0.008, width * 0.08, height * 0.08)
              for (const x of [-1, 1])
                pickable.push(
                  box(physical, [rim, height, depth], [(x * (width - rim)) / 2, 0, 0], casing),
                )
              for (const y of [-1, 1])
                pickable.push(
                  box(
                    physical,
                    [width - rim * 2, rim, depth],
                    [0, (y * (height - rim)) / 2, 0],
                    casing,
                  ),
                )
              const back = box(
                physical,
                [width - rim * 2, height - rim * 2, 0.005],
                [0, 0, -depth / 2],
                dark,
              )
              back.userData.fixedColor = true
              pickable.push(back)
            } else if (object.boxStyle === 'roundOpen') {
              const radius = width / 2,
                rim = Math.min(0.008, radius * 0.2)
              const shape = new THREE.Shape()
              shape.absarc(0, 0, radius, 0, Math.PI * 2, false)
              const hole = new THREE.Path()
              hole.absarc(0, 0, radius - rim, 0, Math.PI * 2, true)
              shape.holes.push(hole)
              pickable.push(shapeExtrusion(physical, shape, depth, [0, 0, -depth / 2], casing))
              const opening = new THREE.Mesh(
                new THREE.CircleGeometry(radius - rim, 24),
                material(
                  'metal',
                  { metalness: 0.35, roughness: 0.4, side: THREE.DoubleSide },
                  false,
                ),
              )
              opening.position.z = -depth / 2
              opening.userData.fixedColor = true
              physical.add(opening)
              pickable.push(opening)
            } else if (object.boxStyle === 'roundCap') {
              const cap = new THREE.Mesh(
                new THREE.CylinderGeometry(width / 2, width / 2, depth, 24),
                casing,
              )
              cap.rotation.x = Math.PI / 2
              physical.add(cap)
              pickable.push(cap)
            } else pickable.push(box(physical, [width, height, depth], [0, 0, 0], casing))
          }
        }
        const display = new THREE.Group()
        display.userData.selection = `object:${object.id}`
        display.add(g)
        baseGroups.set(object.id, g)
        if (object.route) {
          const route = new THREE.Group()
          const routePoints = object.route.path.map((point) => new THREE.Vector3(...point))
          const radius = routeDiameter(object) / 2
          const {
            mesh: routeMesh,
            pick: routePick,
            highlight: routeHighlight,
          } = addPipe(route, routePoints, radius, material(routeColor(object), { roughness: 0.48 }))
          routeMesh.userData.selection = `object:${object.id}`
          routeMesh.userData.fixedColor = true
          routePick.userData.selection = `object:${object.id}`
          display.add(route)
          routeGroups.set(object.id, { group: route, highlight: routeHighlight })
        }
        group.add(display)
        objectGroups.set(object.id, display)
      }
      // Only source-confirmed exterior continuations close short projection seams.
      const continuationGroups = (model.observedContinuations ?? [])
        .filter((connection) => connection.bridge !== false)
        .map((connection) => {
          const members = connection.objects.map((id) =>
            model.objects.find((item) => item.id === id)!,
          )
          const g = new THREE.Group()
          const mat = material(objectColor(members[0]), { roughness: 0.48 })
          const [a, b] = members.map((item, index) => item.path[connection.ends[index]])
          if (a.some((value, index) => value !== b[index]))
            rod(g, a, b, Math.min(...members.map((item) => item.displayDiameter ?? 0.025)) / 2, mat)
          group.add(g)
          return { g, mat, members }
        })
      const supplyBox = model.objects.find((item) => item.id === model.powerSupply?.box)
      const powerRoot = new THREE.Group()
      const powerMaterial = new LineMaterial({
        color: readColor('highlight'),
        linewidth: 3,
        dashed: true,
        dashSize: 0.2,
        gapSize: 0.12,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      })
      materials.add(powerMaterial)
      roleMaterials.push({ material: powerMaterial, role: 'highlight' })
      const powerLine = new Line2(
        new LineGeometry().setPositions([0, 0, 0, 0, 0, 0]),
        powerMaterial,
      )
      powerLine.renderOrder = 10
      powerRoot.add(powerLine)
      group.add(powerRoot)
      const powerSummaryRoot = new THREE.Group()
      const powerSummaryLines = supplyBox
        ? model.objects
            .filter((object) => object.powerEndpoint && object.id !== supplyBox.id)
            .map((endpoint) => {
              const geometry = new LineGeometry().setPositions([
                ...supplyBox.path[0],
                ...endpoint.path[0],
              ])
              const role = objectColor(endpoint)
              const material = new LineMaterial({
                color: readColor(role),
                linewidth: 2.5,
                dashed: true,
                dashSize: 0.18,
                gapSize: 0.12,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
              })
              materials.add(material)
              roleMaterials.push({ material, role })
              const line = new Line2(geometry, material)
              line.renderOrder = 10
              line.computeLineDistances()
              powerSummaryRoot.add(line)
              return { endpoint, line }
            })
        : []
      group.add(powerSummaryRoot)
      const ambient = new THREE.AmbientLight(readColor('light'), 0.5)
      scene.add(ambient)
      const hemisphere = new THREE.HemisphereLight(readColor('light'), readColor('trim'), 1.4)
      scene.add(hemisphere)
      // A broad, unshadowed bounce lifts the shaded faces without another shadow pass.
      const bounce = new THREE.DirectionalLight(readColor('light'), 0)
      bounce.position.set(6, 5, -4)
      scene.add(bounce)
      const sun = new THREE.DirectionalLight(readColor('light'), 2.2)
      shadowLight = sun
      sun.position.set(-6, 10, 7)
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.camera.left = sun.shadow.camera.bottom = -10
      sun.shadow.camera.right = sun.shadow.camera.top = 10
      sun.shadow.normalBias = 0.04
      scene.add(sun)
      // Fit the existing shadow map to the model, independently of the viewing camera.
      scene.updateMatrixWorld(true)
      sun.shadow.updateMatrices(sun)
      const shadowBounds = new THREE.Box3()
      const margin = Math.max(...model.walls.map((wall) => wall.thickness), 0.1)
      for (const x of [-model.extent[0] / 2 - margin, model.extent[0] / 2 + margin])
        for (const y of [-0.12, model.referenceHeight])
          for (const z of [-model.extent[1] / 2 - margin, model.extent[1] / 2 + margin])
            shadowBounds.expandByPoint(
              new THREE.Vector3(x, y, z).applyMatrix4(sun.shadow.camera.matrixWorldInverse),
            )
      // This receiver is presentation only: outside group, framing, picking and walk geometry.
      const groundingMaterial = new THREE.ShadowMaterial({
        color: readColor('furniture'),
        opacity: 0.16,
        depthWrite: false,
      })
      materials.add(groundingMaterial)
      const grounding = new THREE.Mesh(
        new THREE.PlaneGeometry(model.extent[0] + 6, model.extent[1] + 6),
        groundingMaterial,
      )
      grounding.rotation.x = -Math.PI / 2
      grounding.position.y = -0.135
      grounding.receiveShadow = true
      scene.add(grounding)

      const projected = new THREE.Vector3()
      const keys = new Set<string>()
      let walking = false,
        yaw = 0,
        pitch = 0,
        previousTime = 0,
        wasBlocked = false,
        currentRoom = ''
      const activePointers = new Set<number>()
      let pointerStart: { id: number; x: number; y: number } | null = null
      let lookLast: { x: number; y: number } | null = null,
        dragged = false
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
      const landingMaterial = new THREE.MeshBasicMaterial({
        color: readColor('highlight'),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
      materials.add(landingMaterial)
      roleMaterials.push({ material: landingMaterial, role: 'highlight' })
      const landingMarker = new THREE.Group()
      landingMarker.add(
        new THREE.Mesh(new THREE.RingGeometry(0.17, 0.21, 48), landingMaterial),
        new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), landingMaterial),
      )
      landingMarker.rotation.x = -Math.PI / 2
      landingMarker.visible = false
      group.add(landingMarker)
      const clearLanding = () => {
        const wasVisible = landingMarker.visible
        landingMarker.visible = false
        renderer.domElement.style.cursor = walking && latest.current.mode === 'home' ? 'grab' : ''
        return wasVisible
      }
      const cancel = () => {
        const pointerId = pointerStart?.id
        pointerStart = lookLast = null
        dragged = false
        const changed = clearLanding()
        if (walking && pointerId !== undefined && renderer.domElement.hasPointerCapture(pointerId))
          renderer.domElement.releasePointerCapture(pointerId)
        if (changed) schedule()
      }
      const distanceToSegment = (x: number, z: number, a: number[], b: number[]) => {
        const dx = b[0] - a[0],
          dz = b[1] - a[1]
        const t = Math.max(
          0,
          Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)),
        )
        return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)
      }
      const passable = (x: number, z: number) => {
        const onFloor = model.rooms.some(
          (room) =>
            inside(x, z, room.polygon) ||
            room.polygon.some(
              (p, i) =>
                distanceToSegment(x, z, p, room.polygon[(i + 1) % room.polygon.length]) < 0.22,
            ),
        )
        if (
          !onFloor ||
          barriers.some((wall) => distanceToSegment(x, z, wall.a, wall.b) < wall.radius + 0.15)
        )
          return false
        if (
          latest.current.mode === 'home' &&
          latest.current.furniture &&
          furnitureFootprints.some((item) => {
            const rotation = item.rotation,
              dx = x - item.position[0],
              dz = z - item.position[1]
            return (
              Math.abs(dx * Math.cos(rotation) - dz * Math.sin(rotation)) <
                item.size[0] / 2 + 0.15 &&
              Math.abs(dx * Math.sin(rotation) + dz * Math.cos(rotation)) < item.size[1] / 2 + 0.15
            )
          })
        )
          return false
        return true
      }
      const updateWallCut = (wall: (typeof roomWalls)[number], front?: boolean) => {
        wall.front = front
        const height =
          front === undefined ? cut.constant : front ? roomFrontCut.constant : roomBackCut.constant
        for (const cap of wall.caps) {
          cap.mesh.visible =
            latest.current.mode === 'home' && height > cap.bottom && height < cap.top - 0.001
          cap.mesh.position.y = Math.min(height, cap.top) - 0.007
        }
        wall.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const base = object.userData.wallFinish as Three.Material
          object.material = front === undefined ? base : roomWallFinishes.get(base)![front ? 1 : 0]
        })
        if (focusedRoom) {
          const state = latest.current
          const selectedOutlet = wall.outlets.some(({ id }) => state.selected === `object:${id}`)
          for (const outlet of wall.outlets)
            if (outlet.rooms.includes(focusedRoom.id))
              objectGroups.get(outlet.id)!.visible = state.furniture && (!front || selectedOutlet)
          for (const unit of wall.attached) {
            if (model.furniture[unit[0]].room !== focusedRoom.id) continue
            const selected = unit.some((i) => state.selected === `furniture:${i}`)
            for (const i of unit)
              furnitureMeshes.get(i)!.visible = !front || selected || selectedOutlet
          }
        }
      }
      const render = () => {
        frame = 0
        if (stopped || disposed) return
        const now = performance.now(),
          dt = Math.min((now - previousTime) / 1000 || 0.016, 0.04)
        previousTime = now
        const forward =
          Number(keys.has('w') || keys.has('arrowup') || latest.current.motion === 'forward') -
          Number(keys.has('s') || keys.has('arrowdown') || latest.current.motion === 'back')
        const sideways =
          Number(keys.has('d') || keys.has('arrowright') || latest.current.motion === 'right') -
          Number(keys.has('a') || keys.has('arrowleft') || latest.current.motion === 'left')
        if (walking && (forward || sideways)) {
          clearLanding()
          const normal = Math.hypot(forward, sideways),
            speed = (dt * 1.65) / normal
          const dx = (-Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * speed
          const dz = (-Math.cos(yaw) * forward - Math.sin(yaw) * sideways) * speed
          const x = camera.position.x - group.position.x,
            z = camera.position.z - group.position.z
          const allowX = passable(x + dx, z),
            allowZ = passable(x + (allowX ? dx : 0), z + dz)
          if (allowX) camera.position.x += dx
          if (allowZ) camera.position.z += dz
          const nextRoom = model.rooms.find((room) =>
            inside(
              camera.position.x - group.position.x,
              camera.position.z - group.position.z,
              room.polygon,
            ),
          )
          if (nextRoom && nextRoom.id !== currentRoom) {
            currentRoom = nextRoom.id
            latest.current.onRoomChange(currentRoom)
          }
          const blocked = Math.hypot(allowX ? dx : 0, allowZ ? dz : 0) < speed * 0.25
          if (blocked !== wasBlocked) {
            wasBlocked = blocked
            latest.current.onBlocked(blocked)
          }
          frame = requestAnimationFrame(render)
        }
        if (focusedRoom) {
          for (const wall of roomWalls) {
            if (!wall.group.visible) continue
            const front = isFrontWall(
              camera.position.x - group.position.x,
              camera.position.z - group.position.z,
              wall,
              focusedRoom.label,
            )
            if (front === wall.front) continue
            updateWallCut(wall, front)
            sun.shadow.needsUpdate = true
          }
        }
        if (walking) {
          // Only shade from the two strongest nearby openings. Taper the weaker
          // light at a tie so switching rooms cannot pop a distant light on/off.
          const eye = projected.copy(camera.position).sub(group.position)
          for (const source of windows)
            source.weight = source.span / (1 + source.position.distanceToSquared(eye))
          windows.sort((a, b) => b.weight - a.weight)
          skylights.forEach((light, i) => {
            const source = windows[i]
            light.intensity = 0
            if (!source) return
            const cutoff = windows[skylights.length]?.weight ?? 0
            light.position.copy(source.position)
            light.intensity = source.span * 3.7 * Math.min(1, (1 - cutoff / source.weight) * 2)
            light.distance = source.span * 3.2
          })
        }
        // Bound the reflection cost to a single visible mirror and prevent recursion.
        const activeMirror =
          walking && latest.current.mode === 'home'
            ? mirrors.find(({ room }) => room === currentRoom)
            : undefined
        for (const mirror of mirrors) mirror.face.visible = mirror === activeMirror
        if (latest.current.mode === 'home') homeOcclusion.render(walking)
        else renderer.render(scene, camera)
        if (!readyReported) {
          readyReported = true
          latest.current.onStatus('ready')
        }
        const { width, height } = element.getBoundingClientRect()
        const guideBounds: { x: number; y: number; w: number; h: number }[] = []
        for (const object of latest.current.primaryObjects.filter((item) => item.landmarks))
          for (const landmark of object.landmarks!) {
            const label = guideLabels.current.get(object.id + ':' + landmark.index)
            if (!label) continue
            projected
              .set(...object.path[landmark.index])
              .add(group.position)
              .project(camera)
            const x = ((projected.x + 1) * width) / 2,
              y = ((1 - projected.y) * height) / 2
            label.style.display =
              latest.current.mode === 'pipes' &&
              projected.z > -1 &&
              projected.z < 1 &&
              x > 12 &&
              x < width - 12 &&
              y > 180 &&
              y < height - 60
                ? ''
                : 'none'
            if (label.style.display === 'none') continue
            const w = label.offsetWidth,
              h = label.offsetHeight
            const left = Math.min(width - w / 2 - 8, Math.max(w / 2 + 8, x)),
              top = y - h / 2 - 12
            if (
              guideBounds.some(
                (b) =>
                  Math.abs(left - b.x) < (w + b.w) / 2 + 6 &&
                  Math.abs(top - b.y) < (h + b.h) / 2 + 6,
              )
            ) {
              label.style.display = 'none'
              continue
            }
            guideBounds.push({ x: left, y: top, w, h })
            label.style.left = `${left}px`
            label.style.top = `${top}px`
          }
        const targetLabel = powerTargetLabel.current
        const powerTarget = model.objects.find((item) => item.id === latest.current.powerTarget)
        if (targetLabel) {
          if (!powerTarget || latest.current.mode !== 'pipes' || !latest.current.showPowerSupply)
            targetLabel.style.display = 'none'
          else {
            projected
              .set(...powerTarget.path[0])
              .add(group.position)
              .project(camera)
            const x = ((projected.x + 1) * width) / 2,
              y = ((1 - projected.y) * height) / 2
            targetLabel.style.display =
              projected.z > -1 &&
              projected.z < 1 &&
              x > 24 &&
              x < width - 24 &&
              y > 24 &&
              y < height - 24
                ? ''
                : 'none'
            targetLabel.style.left = `${Math.min(width - 110, Math.max(110, x))}px`
            targetLabel.style.top = `${y - 28}px`
          }
        }
        const endpointObject = latest.current.visibleObjects.find(
          (item) => latest.current.selected === 'object:' + item.id && item.endpoints,
        )
        endpointLabels.current.forEach((label, index) => {
          if (!label) return
          if (!endpointObject || latest.current.mode !== 'pipes') {
            label.style.display = 'none'
            return
          }
          projected
            .set(...endpointObject.path[index])
            .add(group.position)
            .project(camera)
          const x = ((projected.x + 1) * width) / 2,
            y = ((1 - projected.y) * height) / 2
          label.style.display =
            projected.z > -1 &&
            projected.z < 1 &&
            x > 12 &&
            x < width - 12 &&
            y > 24 &&
            y < height - 24
              ? ''
              : 'none'
          label.style.left = `${Math.min(width - 60, Math.max(60, x))}px`
          label.style.top = `${y - 28}px`
        })
        const supplyLabel = powerLabel.current
        if (supplyLabel && supplyBox) {
          projected
            .copy(new THREE.Vector3(...supplyBox.path[0]).add(group.position))
            .project(camera)
          const x = ((projected.x + 1) * width) / 2,
            y = ((1 - projected.y) * height) / 2
          supplyLabel.style.display =
            latest.current.mode === 'pipes' &&
            latest.current.showPowerSupply &&
            projected.z > -1 &&
            projected.z < 1 &&
            x > 24 &&
            x < width - 24 &&
            y > 24 &&
            y < height - 24
              ? ''
              : 'none'
          supplyLabel.style.left = `${Math.min(width - 60, Math.max(60, x))}px`
          supplyLabel.style.top = `${y - 24}px`
        }
        placeRoomLabels(width, height)
      }
      const placeRoomLabels = (width: number, height: number) => {
        const occupied: { left: number; right: number; top: number; bottom: number }[] = []
        // Keep the selected room first; small rooms remain reachable in the room list.
        const relatedRooms = new Set(
          model.objects.find((object) => latest.current.selected === `object:${object.id}`)
            ?.rooms ??
            model.rooms
              .filter((room) => latest.current.selected === `room:${room.id}`)
              .map((room) => room.id),
        )
        const ordered = [...model.rooms].sort(
          (a, b) => Number(relatedRooms.has(b.id)) - Number(relatedRooms.has(a.id)),
        )
        for (const room of ordered) {
          const button = labels.current.get(room.id)
          if (!button) continue
          projected
            .set(room.label[0] + group.position.x, 0.3, room.label[1] + group.position.z)
            .project(camera)
          const x = ((projected.x + 1) * width) / 2,
            y = ((1 - projected.y) * height) / 2
          const show =
            latest.current.roomLabels &&
            (!focusedRoom || room.id === focusedRoom.id) &&
            !walking &&
            projected.z > -1 &&
            projected.z < 1 &&
            x > 0 &&
            x < width &&
            y > 0 &&
            y < height &&
            (width > 560 || latest.current.showNarrowRoomLabels || relatedRooms.has(room.id))
          button.style.display = show ? '' : 'none'
          if (!show) continue
          const halfWidth = button.offsetWidth / 2,
            halfHeight = button.offsetHeight / 2
          const left = Math.min(width - halfWidth - 4, Math.max(halfWidth + 4, x))
          const top = Math.min(height - halfHeight - 4, Math.max(halfHeight + 4, y))
          const bounds = {
            left: left - halfWidth,
            right: left + halfWidth,
            top: top - halfHeight,
            bottom: top + halfHeight,
          }
          if (
            occupied.some(
              (other) =>
                bounds.left < other.right + 4 &&
                bounds.right + 4 > other.left &&
                bounds.top < other.bottom + 4 &&
                bounds.bottom + 4 > other.top,
            )
          ) {
            button.style.display = 'none'
            continue
          }
          occupied.push(bounds)
          button.style.left = `${left}px`
          button.style.top = `${top}px`
        }
      }
      const schedule = () => {
        if (!stopped && !disposed && !frame) frame = requestAnimationFrame(render)
      }
      const framingPoints = (nodes: Three.Object3D[] = [group]) => {
        const points: Three.Vector3[] = []
        group.updateWorldMatrix(true, true)
        for (const node of nodes)
          node.traverseVisible((child) => {
            const mesh = child as Three.Mesh
            if (
              !mesh.geometry ||
              child.userData.pickProxy ||
              child === landingMarker ||
              child.parent === landingMarker
            )
              return
            mesh.geometry.computeBoundingBox()
            const bounds = mesh.geometry.boundingBox!
            const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
            const clipped = mat?.clippingPlanes?.includes(cut)
            const corners: Three.Vector3[] = []
            for (const x of [bounds.min.x, bounds.max.x])
              for (const y of [bounds.min.y, bounds.max.y])
                for (const z of [bounds.min.z, bounds.max.z])
                  corners.push(new THREE.Vector3(x, y, z).applyMatrix4(mesh.matrixWorld))
            if (clipped && corners.every((point) => point.y > cut.constant)) return
            for (const point of corners) {
              if (clipped) point.y = Math.min(point.y, cut.constant)
              points.push(point)
            }
          })
        return points
      }
      const fitCamera = (points: Three.Vector3[], top = false, reverse = false) => {
        if (!points.length) return
        // A group inspected on its own faces the camera; whole-house and two-end views retain their orientation.
        const panelGroup =
          latest.current.view.kind === 'object'
            ? model.objects.find(
                (item) =>
                  item.id === latest.current.view.object &&
                  (item.keyCount !== undefined ||
                    (item.outletCount !== undefined && !latest.current.showPowerSupply)),
              )
            : undefined
        const angle = panelGroup
          ? [Math.sin(panelGroup.rotation ?? 0), 0.22, Math.cos(panelGroup.rotation ?? 0)]
          : camera.aspect < 0.8
            ? latest.current.mode === 'home' && latest.current.view.kind === 'focus'
              ? [0.5, 1.05, 1.4]
              : [0.18, 2.1, 1.25]
            : [
                0.75,
                latest.current.mode === 'home' && latest.current.view.kind === 'focus'
                  ? 0.95
                  : 1.05,
                1.15,
              ]
        if (focusedRoom) {
          const [x, z] = roomViewCorner(model.furniture, focusedRoom.id)
          angle[0] *= x
          angle[2] *= z
        }
        const direction = new THREE.Vector3(
          ...((top ? [0, 1, 0.028] : reverse ? angle.map((n, i) => (i === 1 ? n : -n)) : angle) as [
            number,
            number,
            number,
          ]),
        ).normalize()
        const right = new THREE.Vector3(direction.z, 0, -direction.x).normalize()
        const up = new THREE.Vector3().crossVectors(direction, right).normalize()
        const bounds = new THREE.Box3().setFromPoints(points)
        controls.target.copy(bounds.getCenter(new THREE.Vector3()))
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        const projected = points.map((point) => point.clone().sub(controls.target))
        const horizontal = projected.map((point) => point.dot(right)),
          vertical = projected.map((point) => point.dot(up))
        controls.target
          .addScaledVector(right, (Math.min(...horizontal) + Math.max(...horizontal)) / 2)
          .addScaledVector(up, (Math.min(...vertical) + Math.max(...vertical)) / 2)
        // Only permanent controls affect a requested fit. Panels never resize the canvas.
        const objectRoute = latest.current.mode === 'pipes' && latest.current.view.kind === 'object'
        const dock = root.querySelector('[data-model-actions]')
        const categories = root.querySelector('[aria-label="预埋类别快速入口"]')
        const toolbar =
          categories ?? (dock || focusedRoom ? root.querySelector('[aria-label="查看模式"]') : null)
        const centerScene = !!dock || (!!categories && !objectRoute)
        const narrowPipes = !!categories && getComputedStyle(categories).display === 'grid'
        const narrowRoute = objectRoute && narrowPipes
        const height = element.clientHeight
        const topSpace = Math.max(
          narrowRoute ? Math.min(252, height * 0.34) : 0,
          toolbar
            ? toolbar.getBoundingClientRect().bottom - element.getBoundingClientRect().top + 12
            : 0,
        )
        const bottomSpace = dock
          ? element.getBoundingClientRect().bottom - dock.getBoundingClientRect().top
          : categories || objectRoute || focusedRoom
            ? Math.min(narrowRoute ? 116 : narrowPipes ? 76 : 64, height * 0.16)
            : 0
        const verticalSpace = Math.max(0.35, (height - topSpace - bottomSpace) / height)
        const horizontalSpace = narrowRoute
          ? Math.max(0.5, (element.clientWidth - 64) / element.clientWidth)
          : focusedRoom && camera.aspect < 0.8
            ? 0.84
            : 0.94
        let distance = controls.minDistance
        const cameraPoints = points.map((source) => {
          const point = source.clone().sub(controls.target)
          const x = point.dot(right) / (tangent * camera.aspect)
          const y = point.dot(up) / tangent
          const z = point.dot(direction)
          distance = Math.max(
            distance,
            z +
              Math.max(
                Math.abs(x) / horizontalSpace,
                Math.abs(y) / (centerScene ? 0.9 : 0.9 * verticalSpace),
              ),
          )
          return { y, z }
        })
        let offsetY = (bottomSpace - topSpace) / 2
        if (centerScene) {
          // Perspective pulls the near edge down. Center the projected silhouette
          // between the header and dock, without adding unnecessary margins.
          const midY = () => {
            const heights = cameraPoints.map(({ y, z }) => y / (distance - z))
            return (Math.max(...heights) + Math.min(...heights)) / 2
          }
          const limit = verticalSpace * (focusedRoom ? 0.87 : 0.94)
          const center = THREE.MathUtils.clamp(midY(), -limit / 2, limit / 2)
          for (const { y, z } of cameraPoints)
            distance = Math.max(distance, z + Math.abs(y) / (limit + Math.sign(y) * center))
          offsetY -= (midY() * height) / 2
        }
        if (objectRoute || focusedRoom || centerScene)
          camera.setViewOffset(element.clientWidth, height, 0, offsetY, element.clientWidth, height)
        camera.position.copy(controls.target).addScaledVector(direction, distance)
      }
      const loadScanBase = async () => {
        const registration = model.constructionRegistration
        if (scanAttempted || !registration || !model.constructionModel) return
        scanAttempted = true
        latest.current.onStructureBase('loading')
        try {
          const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
          const gltf = await new GLTFLoader().loadAsync(
            `/private-vr/${model.constructionModel.file}`,
          )
          const originalMaterials = new Set<Three.Material>(),
            originalTextures = new Set<Three.Texture>()
          gltf.scene.traverse((node) => {
            const mesh = node as Three.Mesh
            for (const mat of Array.isArray(mesh.material)
              ? mesh.material
              : mesh.material
                ? [mesh.material]
                : []) {
              originalMaterials.add(mat)
              for (const value of Object.values(mat))
                if (value && typeof value === 'object' && (value as Three.Texture).isTexture)
                  originalTextures.add(value as Three.Texture)
            }
            if (stopped || disposed) mesh.geometry?.dispose()
          })
          for (const mat of originalMaterials) mat.dispose()
          const originalBitmaps = new Set<ImageBitmap>()
          for (const texture of originalTextures) {
            texture.dispose()
            const bitmap = texture.source.data
            if (typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap)
              originalBitmaps.add(bitmap)
          }
          for (const bitmap of originalBitmaps) bitmap.close()
          if (stopped || disposed) return
          // The scan and traced paths share one rigid registration; the source mesh is never stretched to fit a guessed wall.
          gltf.scene.matrixAutoUpdate = false
          gltf.scene.matrix
            .makeScale(...registration.scale)
            .multiply(new THREE.Matrix4().makeRotationY(registration.rotation))
            .setPosition(...registration.translation)
          const roof = new THREE.Plane(
            new THREE.Vector3(0, -1, 0),
            registration.bounds[0][1] +
              (registration.bounds[1][1] - registration.bounds[0][1]) * 0.85,
          )
          const scanMaterial = material('wall', {
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
            side: THREE.DoubleSide,
            clippingPlanes: [roof],
            roughness: 1,
          })
          gltf.scene.traverse((node) => {
            const mesh = node as Three.Mesh
            if (mesh.isMesh) {
              mesh.material = scanMaterial
              mesh.castShadow = false
              mesh.receiveShadow = false
            }
          })
          scanBase = gltf.scene
          group.add(scanBase)
          latest.current.onStructureBase('scan')
          update()
          if (!walking && currentFraming) {
            currentFraming()
            controls.update()
            schedule()
          }
        } catch {
          if (!stopped && !disposed) latest.current.onStructureBase('model')
        }
      }
      const update = () => {
        const state = latest.current
        const indoor = state.view.kind === 'walk' || state.view.kind === 'photo'
        const home = state.mode === 'home'
        // Changing the indoor viewpoint only moves the eye. The full-height walls
        // and the directional light are stationary across rooms and photo resets.
        const stayingIndoors = home && indoor && walking && ceilingGroup.visible
        const furnitureChanged = furnitureGroup.visible !== state.furniture
        let blockedFooting: [number, number] | undefined
        if (stayingIndoors && furnitureChanged && state.view.serial === viewSerial) {
          wasBlocked = false
          state.onBlocked(false)
          const x = camera.position.x - group.position.x
          const z = camera.position.z - group.position.z
          if (state.furniture && !passable(x, z)) blockedFooting = [x, z]
        }
        cut.constant = indoor || !home ? model.referenceHeight : state.wallCut
        focusedRoom =
          home && state.view.kind === 'focus'
            ? model.rooms.find((room) => room.id === state.view.room)
            : undefined
        updateProjection()
        if (focusedRoom) {
          roomBackCut.constant = state.wallCut + 0.001
          const xs = focusedRoom.polygon.map(([x]) => x),
            zs = focusedRoom.polygon.map(([, z]) => z)
          // Room outlines describe the inner faces. Preserve the full wall and skirting.
          const margin = Math.max(...model.walls.map((wall) => wall.thickness)) + 0.025
          roomSides[0].constant = -(Math.min(...xs) + group.position.x - margin)
          roomSides[1].constant = Math.max(...xs) + group.position.x + margin
          roomSides[2].constant = -(Math.min(...zs) + group.position.z - margin)
          roomSides[3].constant = Math.max(...zs) + group.position.z + margin
        }
        for (const [base, variants] of roomWallFinishes)
          for (const value of variants)
            if ('color' in base && 'color' in value)
              (value.color as Three.Color).copy(base.color as Three.Color)
        for (const wall of roomWalls) {
          wall.group.visible = true
          if (focusedRoom) {
            // Exclude neighbouring walls that merely touch the cutaway bounds.
            // Probe intervals split by polygon vertices, including concave rooms.
            const polygon = focusedRoom.polygon
            const tangent = new THREE.Vector2(-wall.normal.y, wall.normal.x)
            const breaks = [
              -wall.length / 2,
              wall.length / 2,
              ...polygon.map(([x, z]) =>
                THREE.MathUtils.clamp(
                  new THREE.Vector2(x, z).sub(wall.midpoint).dot(tangent),
                  -wall.length / 2,
                  wall.length / 2,
                ),
              ),
            ].sort((a, b) => a - b)
            const distance = wall.thickness / 2 + 0.08
            wall.group.visible = breaks.slice(1).some((end, i) => {
              if (end - breaks[i] < 0.0001) return false
              const point = wall.midpoint.clone().addScaledVector(tangent, (breaks[i] + end) / 2)
              return [-1, 1].some((side) =>
                inside(
                  point.x + wall.normal.x * distance * side,
                  point.y + wall.normal.y * distance * side,
                  polygon,
                ),
              )
            })
          }
          // Resolve front/back only after the camera has been positioned.
          if (focusedRoom) wall.front = undefined
          else updateWallCut(wall)
        }
        scene.environment = home ? studioLight.texture : null
        scene.background = new THREE.Color(readColor(home && indoor ? 'sky' : 'background'))
        scene.environmentIntensity = home && indoor ? 0.21 : 0.18
        renderer.toneMappingExposure = home ? 1 : 1.05
        ambient.intensity = home ? (indoor ? 0.26 : 0.18) : 0.5
        hemisphere.intensity = home ? (indoor ? 0.7 : 0.8) : 1.4
        hemisphere.groundColor.set(readColor(home ? 'ground-light' : 'trim'))
        bounce.intensity = home ? (indoor ? 0.15 : 0.3) : 0
        sun.position.set(...((home ? [-6, 10, 7] : [-5, 14, 7]) as [number, number, number]))
        sun.intensity = home ? (indoor ? 1.8 : 2.3) : 2.2
        sun.shadow.radius = home ? (focusedRoom ? 16 : 8) : 1
        sun.shadow.intensity = home ? (indoor ? 0.92 : 0.7) : 1
        sun.shadow.bias = home ? -0.00012 : 0
        sun.shadow.normalBias = home ? 0.009 : 0.04
        sun.updateMatrixWorld(true)
        sun.shadow.updateMatrices(sun)
        const shadowCamera = sun.shadow.camera
        const visibleShadowBounds = shadowBounds.clone()
        if (focusedRoom) {
          visibleShadowBounds.makeEmpty()
          for (const [x, z] of focusedRoom.polygon)
            for (const y of [-0.12, model.referenceHeight])
              visibleShadowBounds.expandByPoint(
                new THREE.Vector3(x + group.position.x, y, z + group.position.z).applyMatrix4(
                  shadowCamera.matrixWorldInverse,
                ),
              )
        }
        shadowCamera.left = home ? visibleShadowBounds.min.x - 0.25 : -10
        shadowCamera.right = home ? visibleShadowBounds.max.x + 0.25 : 10
        shadowCamera.bottom = home ? visibleShadowBounds.min.y - 0.25 : -10
        shadowCamera.top = home ? visibleShadowBounds.max.y + 0.25 : 10
        shadowCamera.near = home ? Math.max(0.1, -visibleShadowBounds.max.z - 0.5) : 0.5
        shadowCamera.far = home ? -visibleShadowBounds.min.z + 0.5 : 500
        shadowCamera.updateProjectionMatrix()
        // Orbiting does not move the house or its light; update shadows only on scene changes.
        sun.shadow.autoUpdate = !home
        if (!stayingIndoors || furnitureChanged) sun.shadow.needsUpdate = true
        grounding.visible = home && !indoor
        clearLanding()
        if (state.mode !== 'home' || !indoor) relocationAnimation?.cancel()
        renderer.domElement.setAttribute(
          'aria-label',
          indoor && state.mode === 'home'
            ? '三维室内场景，单击地面移动，拖动转头，也可使用 WASD、方向键或屏幕方向按钮移动'
            : '三维房屋场景，可拖动旋转、缩放或选择房间',
        )
        if (state.mode === 'pipes' && !scanAttempted) void loadScanBase()
        if (scanBase) scanBase.visible = state.mode === 'pipes' && state.structure
        wallGroup.visible = state.mode === 'home' || (state.structure && !scanBase)
        ceilingGroup.visible = state.mode === 'home' && indoor
        downlights.visible = state.furniture
        for (const surface of [
          wallMaterial,
          edgeMaterial,
          trim,
          blinds,
          blindTapes,
          wallTileMaterial,
        ]) {
          surface.opacity = home ? 1 : 0.12
          surface.depthWrite = home
          surface.transparent = !home
        }
        furnitureGroup.visible = state.mode === 'home' && state.furniture
        for (const [index, g] of furnitureMeshes) {
          const item = model.furniture[index]
          const topFixture =
            [
              'ceiling',
              'chandelier',
              'fanLight',
              'pendant',
              'flushLight',
              'airConditioner',
              'hood',
            ].includes(item.kind) || (item.elevation ?? 0) >= 1.82
          const aboveCut =
            ['waterHeater', 'mirror', 'curtain'].includes(item.kind) &&
            (item.elevation ?? 0) + item.size[2] > cut.constant
          const active = state.selected === `furniture:${index}`
          g.visible =
            (!focusedRoom || item.room === focusedRoom.id) &&
            (indoor ||
              (item.kind !== 'ceiling' && (active || !!focusedRoom || (!topFixture && !aboveCut))))
        }
        for (const unit of overheadUnits) {
          const active = state.selected === `furniture:${unit.index}`
          unit.group.visible = indoor || !!focusedRoom || active || unit.top <= cut.constant
        }
        const selectedGroup = [...furnitureMeshes].find(
          ([index]) => state.selected === `furniture:${index}`,
        )?.[1]
        selectionOutline.visible = !!selectedGroup?.visible && furnitureGroup.visible
        if (selectionOutline.visible && selectedGroup) {
          group.updateMatrixWorld(true)
          selectionOutline.box.setFromObject(selectedGroup)
          selectionOutline.updateMatrixWorld(true)
        }
        for (const [id, mesh] of floorMeshes) {
          mesh.castShadow = home
          mesh.visible = home ? !focusedRoom || id === focusedRoom.id : !scanBase
          mesh.material.opacity = state.mode === 'pipes' ? 0.28 : 1
          mesh.material.transparent = !home
          mesh.material.depthWrite = state.mode === 'home'
          mesh.material.emissive.set(
            state.selected === `room:${id}` ? readColor('highlight') : readColor('background'),
          )
          mesh.material.emissiveIntensity =
            state.selected === `room:${id}` ? (indoor || focusedRoom ? 0.025 : 0.12) : 0
        }
        const visibleIds = new Set(state.visibleObjects.map((item) => item.id))
        const primaryIds = new Set(
          state.primaryObjects.flatMap((item) => [
            item.id,
            ...(item.links ?? []),
            ...(item.endpointBoxes ?? []).filter((id): id is string => id !== null),
          ]),
        )
        const adjacentIds = new Set<string>()
        const selectedObjectId =
          state.mode === 'pipes' && state.selected.startsWith('object:')
            ? state.selected.slice(7)
            : undefined
        if (selectedObjectId && visibleIds.has(selectedObjectId))
          for (const connection of model.observedContinuations ?? []) {
            const otherId =
              connection.objects[0] === selectedObjectId
                ? connection.objects[1]
                : connection.objects[1] === selectedObjectId
                  ? connection.objects[0]
                  : undefined
            if (otherId && visibleIds.has(otherId)) adjacentIds.add(otherId)
          }
        const target = model.objects.find((item) => item.id === state.powerTarget)
        const powerVisible = state.mode === 'pipes' && state.showPowerSupply && !!supplyBox
        powerRoot.visible =
          powerVisible &&
          !!target &&
          primaryIds.has(target.id) &&
          !(state.showRoutes && target.route)
        powerLine.visible = powerRoot.visible
        if (supplyBox && target && powerLine.userData.target !== target.id) {
          powerLine.geometry.dispose()
          powerLine.geometry = new LineGeometry().setPositions([
            ...supplyBox.path[0],
            ...target.path[0],
          ])
          powerLine.computeLineDistances()
          powerLine.userData.target = target.id
        }
        powerSummaryRoot.visible = powerVisible
        for (const { endpoint, line } of powerSummaryLines)
          line.visible =
            powerVisible &&
            state.primaryObjects.includes(endpoint) &&
            endpoint.id !== target?.id &&
            !(state.showRoutes && endpoint.route)
        for (const object of model.objects) {
          const g = objectGroups.get(object.id)!
          const homeOutletVisible =
            state.mode === 'home' &&
            state.furniture &&
            object.category === 'outlets' &&
            (!focusedRoom || object.rooms.includes(focusedRoom.id)) &&
            !!object.outletCount
          g.visible =
            homeOutletVisible ||
            (state.mode === 'pipes' &&
              (visibleIds.has(object.id) || (state.showPowerSupply && object.id === supplyBox?.id)))
          const highlighted = state.selected === `object:${object.id}`
          const route = routeGroups.get(object.id)
          const routeVisible =
            state.mode === 'pipes' &&
            state.showRoutes &&
            !!route &&
            state.primaryObjects.includes(object) &&
            (!object.powerEndpoint || state.showPowerSupply)
          if (route) {
            route.group.visible = routeVisible
            route.highlight.visible = routeVisible && (highlighted || adjacentIds.has(object.id))
          }
          baseGroups.get(object.id)!.visible =
            !routeVisible || (object.kind !== 'relationship' && object.kind !== 'guide')
          const highlight = objectHighlights.get(object.id)
          if (highlight) highlight.visible = highlighted || adjacentIds.has(object.id)
          g.traverse((child) => {
            const mat = (child as Three.Mesh).material as
              (Three.Material & { color: Three.Color }) | undefined
            if (mat && 'color' in mat && !child.userData.fixedColor && !child.userData.pickProxy) {
              mat.color.set(
                readColor(
                  highlighted && object.kind !== 'region' && object.kind !== 'guide'
                    ? 'highlight'
                    : objectColor(object),
                ),
              )
              const context =
                !primaryIds.has(object.id) &&
                !adjacentIds.has(object.id) &&
                object.id !== supplyBox?.id &&
                !highlighted
              updateMaterialContext(
                child as Three.Mesh<Three.BufferGeometry, Three.Material>,
                context,
              )
            }
          })
        }
        updateContinuationVisibility(continuationGroups, {
          mode: state.mode,
          showRoutes: state.showRoutes,
          visibleIds,
        })
        for (const { mat, members } of continuationGroups) {
          const context = members.every(
            (item) =>
              !primaryIds.has(item.id) &&
              !adjacentIds.has(item.id) &&
              state.selected !== `object:${item.id}`,
          )
          mat.transparent = context
          mat.opacity = context ? 0.2 : 1
          mat.depthWrite = !context
        }
        if (state.view.serial !== viewSerial || blockedFooting) {
          cancel()
          activePointers.clear()
          relocationAnimation?.cancel()
          viewSerial = state.view.serial
          const room = model.rooms.find(
            (item) => item.id === (blockedFooting ? currentRoom : state.view.room),
          )
          const entering = indoor && !walking
          walking = indoor
          controls.enabled = !walking
          keys.clear()
          wasBlocked = false
          latest.current.onBlocked(false)
          previousTime = performance.now()
          camera.clearViewOffset()
          camera.updateProjectionMatrix()
          if (walking) {
            const photo =
              state.view.kind === 'photo'
                ? model.viewpoints?.find((item) => item.id === state.view.viewpoint)
                : undefined
            const target =
              room ??
              (photo ? model.rooms.find((item) => item.id === photo.room) : undefined) ??
              model.rooms[0]
            const viewpoint =
              !blockedFooting && state.view.kind === 'walk' && home
                ? walkEntry(target, state.furniture ? model.furniture : [], passable)
                : photo
            currentRoom = target.id
            let location: [number, number] | null = null
            const findLocation = (origin: [number, number]) => {
              for (let radius = 0; radius <= 3 && !location; radius += 0.2) {
                for (let angle = 0; angle < Math.PI * 2 && !location; angle += Math.PI / 8) {
                  const x = origin[0] + Math.cos(angle) * radius,
                    z = origin[1] + Math.sin(angle) * radius
                  if (inside(x, z, target.polygon) && passable(x, z)) location = [x, z]
                }
              }
            }
            if (blockedFooting) findLocation(blockedFooting)
            else if (viewpoint && viewpoint.room === target.id)
              findLocation([viewpoint.position[0], viewpoint.position[2]])
            if (!location) findLocation(target.label)
            if (blockedFooting && location) {
              // Restore furniture around the visitor, keeping eye height and orientation.
              camera.position.x = location[0] + group.position.x
              camera.position.z = location[1] + group.position.z
            } else if (viewpoint && viewpoint.room === target.id && location) {
              const cameraY = Math.min(
                model.referenceHeight - 0.08,
                Math.max(1.2, viewpoint.position[1]),
              )
              camera.position.set(
                location[0] + group.position.x,
                cameraY,
                location[1] + group.position.z,
              )
              const dx = viewpoint.target[0] - location[0],
                dy = viewpoint.target[1] - cameraY,
                dz = viewpoint.target[2] - location[1]
              yaw = Math.atan2(-dx, -dz)
              pitch = Math.max(-1.25, Math.min(1.25, Math.atan2(dy, Math.hypot(dx, dz))))
            } else if (location) {
              camera.position.set(
                location[0] + group.position.x,
                1.55,
                location[1] + group.position.z,
              )
              yaw = pitch = 0
            } else {
              latest.current.onBlocked(true)
              walking = false
              controls.enabled = true
            }
            if (walking) {
              camera.rotation.set(pitch, yaw, 0, 'YXZ')
              if (entering || document.activeElement === document.body)
                renderer.domElement.focus({ preventScroll: true })
            }
          } else if (
            state.view.kind === 'object' &&
            state.view.object &&
            objectGroups.has(state.view.object)
          ) {
            controls.minDistance = 0.6
            currentFraming = () => {
              const current = latest.current
              const currentObjectId =
                current.view.kind === 'object' ? current.view.object : undefined
              const currentObjectGroup = currentObjectId
                ? objectGroups.get(currentObjectId)
                : undefined
              const currentObject = currentObjectId
                ? model.objects.find((item) => item.id === currentObjectId)
                : undefined
              if (!currentObjectGroup) return
              const nodes: Three.Object3D[] = [currentObjectGroup]
              for (const id of [
                ...(currentObject?.endpointBoxes ?? []),
                ...(currentObject?.links ?? []),
              ]) {
                const endpoint = id ? objectGroups.get(id) : undefined
                if (endpoint?.visible) nodes.push(endpoint)
              }
              if (
                current.showRoutes &&
                currentObject?.route?.to &&
                current.primaryObjects.includes(currentObject)
              ) {
                const continuation = objectGroups.get(currentObject.route.to.object)
                if (continuation?.visible) nodes.push(continuation)
              }
              if (
                currentObjectId &&
                current.mode === 'pipes' &&
                current.selected === `object:${currentObjectId}` &&
                currentObjectGroup.visible
              ) {
                const visibleObjectIds = new Set(current.visibleObjects.map((item) => item.id))
                if (visibleObjectIds.has(currentObjectId))
                  for (const connection of model.observedContinuations ?? []) {
                    const otherId =
                      connection.objects[0] === currentObjectId
                        ? connection.objects[1]
                        : connection.objects[1] === currentObjectId
                          ? connection.objects[0]
                          : undefined
                    const otherGroup =
                      otherId && visibleObjectIds.has(otherId)
                        ? objectGroups.get(otherId)
                        : undefined
                    if (otherGroup?.visible) nodes.push(otherGroup)
                  }
              }
              const currentSupplyGroup = supplyBox && objectGroups.get(supplyBox.id)
              if (
                current.showPowerSupply &&
                currentObject?.powerEndpoint &&
                current.primaryObjects.includes(currentObject) &&
                currentSupplyGroup
              )
                nodes.push(currentSupplyGroup)
              fitCamera(framingPoints(nodes))
            }
            currentFraming()
          } else if (state.view.kind === 'focus' && room) {
            controls.minDistance = 1.6
            currentFraming = () => {
              const points = room.polygon.flatMap(([x, z]) =>
                [0, focusedRoom ? roomBackCut.constant : Math.min(cut.constant, 1.2)].map(
                  (y) => new THREE.Vector3(x + group.position.x, y, z + group.position.z),
                ),
              )
              for (const [index, g] of furnitureMeshes)
                if (furnitureGroup.visible && g.visible && model.furniture[index].room === room.id)
                  points.push(...framingPoints([g]))
              if (latest.current.mode === 'pipes')
                for (const object of model.objects)
                  if (object.rooms.includes(room.id) && objectGroups.get(object.id)!.visible)
                    points.push(...framingPoints([objectGroups.get(object.id)!]))
              fitCamera(points)
            }
            currentFraming()
          } else {
            controls.minDistance = 2
            currentFraming = () =>
              fitCamera(framingPoints(), state.view.kind === 'top', state.view.kind === 'reverse')
            currentFraming()
          }
          if (walking) currentFraming = null
          if (!walking) controls.update()
        }
        clearLanding()
        schedule()
      }
      refresh.current = update
      requestFrame.current = schedule
      refreshRoomLabels.current = () => {
        // Labels are DOM overlays. Reuse the current projection without redrawing the house.
        if (!readyReported || frame) return
        const { width, height } = element.getBoundingClientRect()
        placeRoomLabels(width, height)
      }
      function updateProjection() {
        const { mode, view } = latest.current
        const indoor = view.kind === 'walk' || view.kind === 'photo'
        // Keep enough horizontal context on a portrait phone without a fisheye-like view.
        camera.fov = indoor ? 70 : mode === 'home' ? 32 : 38
        if (indoor && mode === 'home')
          camera.fov = THREE.MathUtils.clamp(
            THREE.MathUtils.radToDeg(2 * Math.atan(0.63 / camera.aspect)),
            70,
            94,
          )
        camera.updateProjectionMatrix()
      }
      let canvasWidth = 0,
        canvasHeight = 0
      const resize = () => {
        const { width, height } = element.getBoundingClientRect()
        if (!width || !height) return
        const pixelRatio = Math.min(window.devicePixelRatio, 2)
        // ResizeObserver also reports the initial size, which has already been drawn.
        if (
          canvasWidth === width &&
          canvasHeight === height &&
          renderer.getPixelRatio() === pixelRatio
        )
          return
        canvasWidth = width
        canvasHeight = height
        clearLanding()
        camera.aspect = width / height
        updateProjection()
        if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
        renderer.setSize(width, height)
        homeOcclusion.resize(width, height)
        if (!walking && currentFraming) {
          currentFraming()
          controls.update()
        }
        schedule()
      }
      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(element)
      // Browser zoom or moving between displays can change DPR without resizing the host.
      const watchPixelRatio = () => {
        window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
          'change',
          () => {
            resize()
            watchPixelRatio()
          },
          { once: true, signal: events.signal },
        )
      }
      watchPixelRatio()
      themeObserver = new MutationObserver(() => {
        for (const entry of roleMaterials) entry.material.color.set(readColor(entry.role))
        update()
      })
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      })
      const raycaster = new THREE.Raycaster()
      raycaster.params.Line2 = { threshold: 12 }
      const isVisible = (item: Three.Object3D) => {
        for (let node: Three.Object3D | null = item; node; node = node.parent)
          if (!node.visible) return false
        return true
      }
      const pointRay = (event: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect()
        camera.updateMatrixWorld()
        group.updateMatrixWorld(true)
        raycaster.setFromCamera(
          new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            (-(event.clientY - rect.top) / rect.height) * 2 + 1,
          ),
          camera,
        )
      }
      const landingAt = (event: PointerEvent) => {
        clearLanding()
        if (
          !walking ||
          latest.current.mode !== 'home' ||
          document.elementFromPoint(event.clientX, event.clientY) !== renderer.domElement
        )
          return null
        pointRay(event)
        // The nearest physical surface must be floor or rug; never pick floor through a wall or furniture.
        const hit = raycaster
          .intersectObjects([wallGroup, furnitureGroup, ...floorMeshes.values()], true)
          .find((entry) => isVisible(entry.object))
        if (
          !hit?.object.userData.walkSurface ||
          !hit.face ||
          hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y < 0.9
        )
          return null
        const x = hit.point.x - group.position.x,
          z = hit.point.z - group.position.z
        const room = model.rooms.find((item) => inside(x, z, item.polygon))
        if (!room || !passable(x, z)) return null
        landingMarker.position.set(x, hit.point.y + 0.012, z)
        landingMarker.visible = true
        renderer.domElement.style.cursor = 'pointer'
        return { point: hit.point, room }
      }
      const down = (event: PointerEvent) => {
        if (!event.isPrimary || event.button !== 0 || activePointers.size > 1) {
          cancel()
          return
        }
        pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
        lookLast = pointerStart
        dragged = false
        if (walking) {
          renderer.domElement.focus({ preventScroll: true })
          renderer.domElement.setPointerCapture(event.pointerId)
          landingAt(event)
          schedule()
        }
      }
      const up = (event: PointerEvent) => {
        activePointers.delete(event.pointerId)
        if (
          !pointerStart ||
          dragged ||
          pointerStart.id !== event.pointerId ||
          activePointers.size ||
          Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5
        ) {
          cancel()
          return
        }
        pointerStart = lookLast = null
        if (walking && latest.current.mode === 'home') {
          const landing = landingAt(event)
          if (landing) {
            camera.position.x = landing.point.x
            camera.position.z = landing.point.z
            if (landing.room.id !== currentRoom) {
              currentRoom = landing.room.id
              latest.current.onRoomChange(currentRoom)
            }
            wasBlocked = false
            latest.current.onBlocked(false)
            relocationAnimation?.cancel()
            if (!reducedMotion.matches)
              relocationAnimation = element.animate([{ opacity: 0.35 }, { opacity: 1 }], {
                duration: 160,
                easing: 'ease-out',
              })
          }
          clearLanding()
          schedule()
          return
        }
        pointRay(event)
        const visible = pickable.filter(isVisible)
        for (const hit of raycaster.intersectObjects(visible, false)) {
          let node: Three.Object3D | null = hit.object
          while (node && !node.userData.selection) node = node.parent
          if (
            node?.userData.selection &&
            latest.current.onSelect(node.userData.selection) !== false
          )
            break
        }
      }
      const lost = (event: Event) => {
        event.preventDefault()
        dispose()
        latest.current.onStatus('error')
      }
      const move = (event: PointerEvent) => {
        if (!walking) return
        if (!pointerStart) {
          if (
            event.pointerType !== 'touch' &&
            !activePointers.size &&
            latest.current.mode === 'home'
          ) {
            const wasVisible = landingMarker.visible
            if (landingAt(event) || wasVisible) schedule()
          }
          return
        }
        if (!lookLast || pointerStart.id !== event.pointerId) return
        dragged ||= Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5
        if (!dragged) {
          landingAt(event)
          schedule()
          return
        }
        clearLanding()
        renderer.domElement.style.cursor = 'grabbing'
        yaw -= (event.clientX - lookLast.x) * 0.004
        pitch = Math.max(-1.25, Math.min(1.25, pitch - (event.clientY - lookLast.y) * 0.004))
        lookLast = { x: event.clientX, y: event.clientY }
        camera.rotation.set(pitch, yaw, 0, 'YXZ')
        schedule()
      }
      const keydown = (event: KeyboardEvent) => {
        if (sceneKeyBlocked(event)) {
          stopMoving()
          return
        }
        if (
          !walking ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          (event.target as HTMLElement)?.closest(
            'input, select, textarea, button, a, #model-inspector, #model-layers',
          )
        )
          return
        const key = event.key.toLowerCase()
        if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
          event.preventDefault()
          keys.add(key)
          schedule()
        }
      }
      const stopMoving = () => {
        keys.clear()
        activePointers.clear()
        cancel()
        relocationAnimation?.cancel()
      }
      window.addEventListener('keydown', keydown, { signal: events.signal })
      window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()), {
        signal: events.signal,
      })
      window.addEventListener('blur', stopMoving, { signal: events.signal })
      document.addEventListener(
        'focusin',
        (event) => {
          if (sceneKeyBlocked(event)) stopMoving()
        },
        { signal: events.signal },
      )
      window.addEventListener(
        'pointerdown',
        (event) => {
          activePointers.add(event.pointerId)
          if (activePointers.size > 1) cancel()
        },
        { capture: true, signal: events.signal },
      )
      window.addEventListener(
        'pointerup',
        (event) => {
          activePointers.delete(event.pointerId)
          if (pointerStart?.id === event.pointerId && event.target !== renderer.domElement) cancel()
        },
        { capture: true, signal: events.signal },
      )
      window.addEventListener(
        'pointercancel',
        (event) => {
          activePointers.delete(event.pointerId)
          cancel()
        },
        { capture: true, signal: events.signal },
      )
      document.addEventListener('visibilitychange', stopMoving, { signal: events.signal })
      reducedMotion.addEventListener(
        'change',
        () => {
          if (reducedMotion.matches) relocationAnimation?.cancel()
        },
        { signal: events.signal },
      )
      renderer.domElement.addEventListener('pointerdown', down, { signal: events.signal })
      renderer.domElement.addEventListener('pointermove', move, { signal: events.signal })
      renderer.domElement.addEventListener('pointerup', up, { signal: events.signal })
      renderer.domElement.addEventListener('lostpointercapture', cancel, { signal: events.signal })
      renderer.domElement.addEventListener(
        'pointerleave',
        () => {
          if (!pointerStart && clearLanding()) schedule()
        },
        { signal: events.signal },
      )
      renderer.domElement.addEventListener('webglcontextlost', lost, { signal: events.signal })
      controls.addEventListener('start', () => {
        currentFraming = null
      })
      controls.addEventListener('change', schedule)
      resize()
      update()
    }
    start().catch(() => {
      if (!stopped) {
        dispose()
        latest.current.onStatus('error')
      }
    })
    return () => {
      stopped = true
      dispose()
    }
  }, [props.model])

  useEffect(() => {
    refresh.current?.()
  }, [
    props.mode,
    props.visibleObjects,
    props.primaryObjects,
    props.powerTarget,
    props.showPowerSupply,
    props.showRoutes,
    props.selected,
    props.wallCut,
    props.furniture,
    props.structure,
    props.view,
  ])
  useEffect(() => {
    refreshRoomLabels.current?.()
  }, [props.roomLabels, props.showNarrowRoomLabels])
  useEffect(() => {
    // Walking uses the latest motion each frame and does not change the static shadow map.
    if (props.motion) requestFrame.current?.()
  }, [props.motion])

  return (
    <>
      <div className={styles.canvasHost} ref={host} />
      <div className={styles.overlayLabels}>
        {props.model.rooms.map((room) => (
          <Button
            variant="ghost"
            key={room.id}
            ref={(element) => {
              if (element) labels.current.set(room.id, element)
              else labels.current.delete(room.id)
            }}
            style={{ display: 'none' }}
            className={`${styles.roomLabel} ${props.selected === `room:${room.id}` ? styles.selectedLabel : ''}`}
            aria-label={`${room.name}，查看房间`}
            onClick={() => props.onSelect(`room:${room.id}`)}
          >
            {room.name}
          </Button>
        ))}
      </div>
      {props.model.powerSupply && (
        <div className={styles.overlayLabels}>
          <Button
            variant="ghost"
            ref={powerLabel}
            style={{ display: 'none' }}
            className={styles.roomLabel}
            onClick={() => props.onSelect('object:' + props.model.powerSupply!.box)}
          >
            强电箱
          </Button>
        </div>
      )}
      <div className={styles.overlayLabels}>
        <Button
          variant="ghost"
          ref={powerTargetLabel}
          style={{ display: 'none' }}
          className={styles.roomLabel + ' ' + styles.selectedLabel}
          onClick={() => props.powerTarget && props.onSelect('object:' + props.powerTarget)}
        >
          {props.model.objects.find((item) => item.id === props.powerTarget)?.label}
        </Button>
      </div>
      <div className={styles.overlayLabels}>
        {[0, 1].map((index) => (
          <Button
            variant="ghost"
            key={index}
            ref={(element) => {
              endpointLabels.current[index] = element
            }}
            style={{ display: 'none' }}
            className={styles.roomLabel}
            onClick={() => {
              const endpoint = props.model.objects.find(
                (item) => props.selected === 'object:' + item.id,
              )?.endpointBoxes?.[index]
              props.onSelect(endpoint ? 'object:' + endpoint : props.selected)
            }}
          >
            {
              props.model.objects.find((item) => props.selected === 'object:' + item.id)
                ?.endpoints?.[index]
            }
          </Button>
        ))}
      </div>
      <div className={styles.overlayLabels}>
        {props.mode === 'pipes' &&
          props.primaryObjects.flatMap((object) =>
            (object.landmarks ?? []).map((landmark) => (
              <Button
                variant="ghost"
                key={object.id + ':' + landmark.index}
                ref={(element) => {
                  const key = object.id + ':' + landmark.index
                  if (element) guideLabels.current.set(key, element)
                  else guideLabels.current.delete(key)
                }}
                style={{ display: 'none' }}
                className={styles.roomLabel}
                onClick={() => props.onSelect('object:' + object.id)}
              >
                {landmark.label}
              </Button>
            )),
          )}
      </div>
    </>
  )
}
