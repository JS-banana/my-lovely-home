import test from 'node:test'
import assert from 'node:assert/strict'
import { projectPublicModel, validatePublicModel } from '../lib/public-model.mjs'

const model = () => ({
  version: 1,
  unit: 'm',
  extent: [5, 5],
  referenceHeight: 2.8,
  rooms: [
    {
      id: 'study',
      name: '书房',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 4],
      ],
      label: [2, 2],
      surface: 'wood',
      source: 'PRIVATE_SOURCE',
      note: 'PRIVATE_NOTE',
      wallFinish: { material: 'tile', source: 'PRIVATE_WALL', note: 'PRIVATE_WALL_NOTE' },
    },
  ],
  walls: [
    {
      from: [0, 0],
      to: [4, 0],
      thickness: 0.2,
      source: 'PRIVATE_WALL',
      openings: [
        {
          offset: 1,
          width: 1,
          sill: 0,
          height: 2,
          kind: 'door',
          source: 'PRIVATE_PLAN',
          note: 'PRIVATE_NOTE',
        },
      ],
    },
  ],
  furniture: [
    {
      kind: 'desk',
      room: 'study',
      position: [2, 2],
      size: [1, 1, 1],
      label: 'PRIVATE_ITEM',
      source: 'PRIVATE_RECEIPT',
      dimensions: [],
      note: 'PRIVATE_NOTE',
    },
  ],
  objects: [{ evidence: ['PRIVATE_PHOTO'] }],
  panoramas: ['PRIVATE_VR'],
  sources: { private: 'PRIVATE_URL' },
  secretFutureField: 'PRIVATE_FUTURE',
})
test('public projection discards documentary, future and nested private fields', () => {
  const result = projectPublicModel(model())
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
  assert.deepEqual(result.objects, [])
  assert.deepEqual(result.rooms[0].wallFinish, { material: 'tile' })
  assert.deepEqual(result.furniture[0].position, [2, 2])
})
test('reference cameras, photo links and the photographed blind position stay private', () => {
  const input = model()
  input.viewpoints = [{ id: 'PRIVATE_CAMERA', source: 'PRIVATE_PHOTO' }]
  Object.assign(input.furniture[0], { kind: 'shelf', shelfContents: 'books' })
  const opening = input.walls[0].openings[0]
  Object.assign(opening, { kind: 'window', treatment: 'slatted', raisedSide: 'right' })
  const result = projectPublicModel(input)
  assert.equal(result.walls[0].openings[0].treatment, 'slatted')
  assert.equal('raisedSide' in result.walls[0].openings[0], false)
  assert.equal('viewpoints' in result, false)
  assert.equal('shelfContents' in result.furniture[0], false)
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
})
test('public reader rejects unreviewed fields at every level', () => {
  for (const mutate of [
    (m) => {
      m.sources = {}
    },
    (m) => {
      m.rooms[0].note = 'secret'
    },
    (m) => {
      m.rooms[0].wallFinish.source = 'secret'
    },
    (m) => {
      m.walls[0].openings[0].source = 'secret'
    },
    (m) => {
      m.furniture[0].label = 'secret'
    },
    (m) => {
      m.objects.push({})
    },
    (m) => {
      m.rooms[0].name = 'private address'
    },
    (m) => {
      m.furniture[0].position[0] = NaN
    },
  ]) {
    const safe = projectPublicModel(model())
    mutate(safe)
    assert.throws(() => validatePublicModel(safe))
  }
})

const points = [
  [1, 0, 1],
  [2, 0, 1],
]
const object = (id, category, role, kind, extra = {}) => ({
  id,
  label: '示意点位',
  category,
  role,
  kind,
  rooms: ['study'],
  path: kind === 'box' ? points.slice(0, 1) : points,
  source: 'record',
  evidence: ['PRIVATE_PHOTO'],
  note: 'PRIVATE_NOTE',
  ...extra,
})
const traced = { source: 'construction', trace: { pixels: ['PRIVATE_PIXELS'] } }

function modelWithPipes() {
  return {
    ...model(),
    sources: {
      construction: { stage: 'construction' },
      record: { stage: 'record', url: 'PRIVATE_URL' },
      onsite: { stage: 'onsite' },
      design: { stage: 'design' },
      delivery: { stage: 'delivery' },
    },
    objects: [
      object('R1', 'visible', 'orangePipe', 'region', {
        ...traced,
        surfaceColor: 'orange',
        displayDiameter: 0.025,
        route: {
          path: points,
          rooms: ['study'],
          to: { object: 'R2', end: 'last', url: 'PRIVATE_URL' },
          sources: ['PRIVATE_DIAGRAM'],
          references: ['PRIVATE_REFERENCE'],
          note: 'PRIVATE_ROUTE',
        },
      }),
      object('R2', 'visible', 'orangePipe', 'region', traced),
      object('supply', 'visible', 'orangePipe', 'box', traced),
      object('network', 'network', 'network', 'relationship', {
        endpointBoxes: ['network-box', 'historical'],
        endpoints: ['起点', '终点'],
        signal: 'ethernet',
      }),
      object('network-box', 'network', 'network', 'box', { source: 'construction' }),
      object('duct', 'cabling', 'cableDuct', 'relationship'),
      object('switch', 'switches', 'switch', 'box', { keyCount: 2, mount: 'wall' }),
      object('link', 'switches', 'switch', 'relationship', { links: ['switch', 'lamp'] }),
      object('lamp', 'lighting', 'lighting', 'box', {
        source: 'onsite',
        powerEndpoint: true,
        path: points.slice(1, 2),
      }),
      object('socket', 'outlets', 'outlet', 'box', { powerEndpoint: true, outletCount: 2 }),
      object('water', 'water', 'waterPipe', 'region', traced),
      object('guide', 'water', 'waterPipe', 'guide', { guide: 'direction' }),
      object('historical', 'water', 'waterPipe', 'region', {
        ...traced,
        historical: { note: 'PRIVATE_HISTORY' },
      }),
      object('design', 'diagramNetwork', 'network', 'box', { source: 'design' }),
      object('delivery', 'lighting', 'lighting', 'box', { source: 'delivery' }),
    ],
    powerSupply: { box: 'supply', source: 'PRIVATE_SOURCE', note: 'PRIVATE_NOTE' },
    observedContinuations: [
      {
        objects: ['R1', 'R2'],
        ends: [1, 0],
        bridge: false,
        source: 'PRIVATE_SOURCE',
        evidence: ['PRIVATE_PHOTO'],
        note: 'PRIVATE_NOTE',
      },
      { objects: ['water', 'historical'], ends: [1, 0] },
    ],
  }
}

test('public pipes retain geometry, functional relationships and shareable referenced nodes with opaque IDs', () => {
  const safe = projectPublicModel(modelWithPipes())
  assert.deepEqual(
    safe.objects.map(({ id }) => id),
    Array.from({ length: 12 }, (_, index) => `pub-${index + 1}`),
  )
  assert.equal(safe.objects[0].surfaceColor, 'orange')
  assert.equal(safe.objects[0].displayDiameter, 0.025)
  assert.deepEqual(safe.objects[0].route, {
    path: points,
    rooms: ['study'],
    to: { object: 'pub-2', end: 'last' },
  })
  assert.deepEqual(safe.objects[3].endpointBoxes, ['pub-5', null])
  assert.deepEqual(safe.objects[7].links, ['pub-7', 'pub-9'])
  assert.deepEqual(safe.powerSupply, { box: 'pub-3' })
  assert.deepEqual(safe.observedContinuations, [
    { objects: ['pub-1', 'pub-2'], ends: [1, 0], bridge: false },
  ])
  assert.doesNotMatch(
    JSON.stringify(safe),
    /PRIVATE|"R1"|"R2"|"(?:evidence|trace|sources?|note|references|historical|activation|panoramas|url)"\s*:/,
  )
})

test('references never pull in historical or design objects', () => {
  const source = modelWithPipes()
  source.objects.find(({ id }) => id === 'link').links = ['switch', 'delivery']
  source.objects[0].route.to.object = 'historical'
  source.powerSupply.box = 'design'
  const safe = projectPublicModel(source)
  assert.equal(safe.objects[7].links, undefined)
  assert.equal(safe.objects[0].route.to, undefined)
  assert.equal(safe.powerSupply, undefined)
})

test('public pipe reader rejects unapproved fields at every nesting level', () => {
  for (const path of [
    (m) => m,
    (m) => m.objects[0],
    (m) => m.objects[0].route,
    (m) => m.objects[0].route.to,
    (m) => m.powerSupply,
    (m) => m.observedContinuations[0],
  ]) {
    for (const field of [
      'evidence',
      'trace',
      'source',
      'sources',
      'note',
      'references',
      'historical',
      'activation',
      'panoramas',
      'url',
      'futureField',
    ]) {
      const safe = projectPublicModel(modelWithPipes())
      path(safe)[field] = null
      assert.throws(() => validatePublicModel(safe), new RegExp(`unexpected field ${field}`))
    }
  }
})

test('public pipe reader rejects invalid enums, geometry, text and dangling references', () => {
  for (const mutate of [
    (m) => (m.objects[0].id = 'E15-pipe'),
    (m) => (m.objects[0].category = 'diagramNetwork'),
    (m) => (m.objects[0].role = 'switch'),
    (m) => (m.objects[0].kind = 'unknown'),
    (m) => (m.objects[0].displayDiameter = Infinity),
    (m) => (m.objects[0].path = [[0, NaN, 0]]),
    (m) => (m.objects[0].rooms = ['unknown']),
    (m) => (m.objects[0].label = ['资料', '私人.md'].join('/')),
    (m) => (m.objects[0].label = '超'.repeat(61)),
    (m) => (m.objects[0].label = '主路由 192.168.1.1'),
    (m) => (m.objects[0].label = '联系人 13800138000'),
    (m) => (m.objects[0].label = '设备 aa:bb:cc:dd:ee:ff'),
    (m) =>
      (m.objects[0].route.path = [
        [1, 0, 1],
        [2, NaN, 1],
      ]),
    (m) => (m.objects[0].route.rooms = ['unknown']),
    (m) => (m.objects[0].route.to.end = 'middle'),
    (m) => (m.objects[0].route.to.object = 'missing'),
    (m) => (m.objects[3].endpointBoxes[0] = 'missing'),
    (m) => (m.objects[7].links[1] = 'missing'),
    (m) => (m.objects[8].path = [[4, 0, 4]]),
    (m) => (m.powerSupply.box = 'pub-1'),
    (m) => (m.observedContinuations[0].objects[1] = 'missing'),
    (m) => (m.observedContinuations[0].ends[1] = -1),
    (m) => (m.observedContinuations[0].bridge = true),
    (m) => delete m.observedContinuations[0].bridge,
  ]) {
    const safe = structuredClone(projectPublicModel(modelWithPipes()))
    mutate(safe)
    assert.throws(() => validatePublicModel(safe), /Public model/)
  }
})

test('public projection excludes untraced visible objects, unreferenced construction boxes and unused lighting routes', () => {
  const source = modelWithPipes()
  source.objects.push(
    {
      id: 'visible-untraced',
      label: '未描点管段',
      category: 'visible',
      role: 'orangePipe',
      kind: 'region',
      path: [
        [1, 0.2, 1],
        [2, 0.2, 1],
      ],
      rooms: ['study'],
      source: 'vr',
      evidence: [],
      note: 'PRIVATE_UNTRACED',
    },
    {
      id: 'construction-lamp-unref',
      label: '施工出线盒',
      category: 'lighting',
      role: 'lighting',
      kind: 'box',
      path: [[1.5, 2.7, 1.5]],
      rooms: ['study'],
      source: 'vr',
      evidence: ['E99'],
      note: 'PRIVATE_CONSTRUCTION_LAMP',
    },
  )
  const lamp = source.objects.find(({ id }) => id === 'lamp')
  lamp.powerEndpoint = true
  lamp.route = {
    path: [
      [0.5, 1.5, 0.5],
      [2, 2.7, 2],
    ],
    sources: ['record'],
    references: ['R1'],
    note: 'PRIVATE_LIGHTING_ROUTE',
  }
  const safe = projectPublicModel(source)
  assert.equal(
    safe.objects.some(({ label }) => label === '未描点管段'),
    false,
  )
  assert.equal(
    safe.objects.some(({ label }) => label === '施工出线盒'),
    false,
  )
  const exportedLamp = safe.objects.find(({ category }) => category === 'lighting')
  assert.equal(exportedLamp.route, undefined)
  assert.equal(exportedLamp.powerEndpoint, undefined)
})
