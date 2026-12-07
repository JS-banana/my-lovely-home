/** Public data is a positive projection. New private fields never become public by default. */
const fields = {
  root: [
    'version',
    'unit',
    'extent',
    'referenceHeight',
    'rooms',
    'walls',
    'furniture',
    'objects',
    'powerSupply',
    'observedContinuations',
  ],
  room: ['id', 'name', 'polygon', 'label', 'surface', 'finish', 'wallFinish'],
  wall: ['from', 'to', 'thickness', 'openings'],
  opening: ['offset', 'width', 'sill', 'height', 'kind', 'treatment'],
  furniture: [
    'kind',
    'room',
    'position',
    'size',
    'rotation',
    'finish',
    'variant',
    'elevation',
    'legSpacing',
    'seatHeight',
    'clearance',
    'compartments',
    'fixture',
  ],
  object: [
    'id',
    'label',
    'category',
    'role',
    'kind',
    'path',
    'guide',
    'signal',
    'endpoints',
    'endpointBoxes',
    'powerEndpoint',
    'outletCount',
    'keyCount',
    'links',
    'rooms',
    'surfaceColor',
    'displayDiameter',
    'displaySize',
    'mount',
    'rotation',
    'boxStyle',
    'route',
  ],
  route: ['path', 'rooms', 'to'],
  destination: ['object', 'end'],
  supply: ['box'],
  continuation: ['objects', 'ends', 'bridge'],
}
const roles = {
  visible: ['greenPipe', 'orangePipe'],
  water: ['waterPipe', 'drainPipe'],
  network: ['network', 'fiber'],
  lighting: ['lighting'],
  switches: ['switch'],
  outlets: ['outlet'],
  cabling: ['cableDuct'],
}
const pick = (value, keys) =>
  Object.fromEntries(keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]))

export function projectPublicModel(model) {
  const objects = model.objects ?? []
  const canShare = (item) =>
    !item.historical &&
    Object.hasOwn(roles, item.category) &&
    !['design', 'delivery'].includes(model.sources?.[item.source]?.stage)
  const selected = new Set(
    objects.filter(
      (item) =>
        canShare(item) &&
        ((item.trace && ['visible', 'water'].includes(item.category)) ||
          (item.category !== 'visible' &&
            ['record', 'onsite'].includes(model.sources?.[item.source]?.stage))),
    ),
  )
  const byId = new Map(objects.map((item) => [item.id, item]))
  const includeReference = (id) => {
    const target = byId.get(id)
    if (target && canShare(target) && ['box', 'region'].includes(target.kind)) selected.add(target)
  }
  includeReference(model.powerSupply?.box)
  // A Set iterator visits newly added endpoints, including references from those endpoints.
  for (const item of selected) {
    for (const id of [...(item.links ?? []), ...(item.endpointBoxes ?? [])]) includeReference(id)
    includeReference(item.route?.to?.object)
  }
  const includesId = (id) => selected.has(byId.get(id))
  const exported = objects.filter((item) => selected.has(item))
  const idMap = new Map(exported.map((item, index) => [item.id, `pub-${index + 1}`]))
  const mapId = (id) => (id ? (idMap.get(id) ?? null) : null)
  const result = {
    version: 1,
    unit: 'm',
    extent: model.extent,
    referenceHeight: model.referenceHeight,
    rooms: model.rooms.map((room) => ({
      ...pick(
        room,
        fields.room.filter((key) => key !== 'wallFinish'),
      ),
      ...(room.wallFinish ? { wallFinish: { material: room.wallFinish.material } } : {}),
    })),
    walls: model.walls.map((wall) => ({
      ...pick(wall, fields.wall),
      openings: wall.openings.map((opening) => pick(opening, fields.opening)),
    })),
    furniture: model.furniture.map((item) => pick(item, fields.furniture)),
    objects: exported.map((item) => {
      const { route, links, endpointBoxes, powerEndpoint, ...object } = pick(item, fields.object)
      const mappedLinks = links?.map(mapId)
      const boxes = endpointBoxes?.map(mapId)
      const keepLightingRoute = item.category !== 'lighting'
      const mappedRouteTarget = mapId(route?.to?.object)
      return {
        ...object,
        id: idMap.get(item.id),
        ...(keepLightingRoute && powerEndpoint !== undefined ? { powerEndpoint } : {}),
        ...(mappedLinks?.every(Boolean) ? { links: mappedLinks } : {}),
        ...(boxes?.some((id) => id !== null) ? { endpointBoxes: boxes } : {}),
        ...(keepLightingRoute && route
          ? {
              route: {
                ...pick(route, ['path', 'rooms']),
                ...(mappedRouteTarget
                  ? { to: { object: mappedRouteTarget, end: route.to.end } }
                  : {}),
              },
            }
          : {}),
      }
    }),
  }
  const supply = byId.get(model.powerSupply?.box)
  if (selected.has(supply) && supply.kind === 'box')
    result.powerSupply = { box: idMap.get(supply.id) }
  const continuations = model.observedContinuations?.filter((item) =>
    item.objects.every(includesId),
  )
  if (continuations?.length)
    result.observedContinuations = continuations.map((item) => ({
      ...pick(item, fields.continuation),
      objects: item.objects.map((id) => idMap.get(id)),
    }))
  validatePublicModel(result)
  return result
}

/** @returns {import('../../src/lib/home-model-types').HomeSceneData} */
export function validatePublicModel(model) {
  const fail = (message) => {
    throw new Error(`Public model: ${message}`)
  }
  const keys = (value, allowed) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('expected object')
    for (const key of Object.keys(value))
      if (!allowed.includes(key)) fail(`unexpected field ${key}`)
  }
  const number = (value) => {
    if (!Number.isFinite(value)) fail('expected finite number')
  }
  const point = (value, length) => {
    if (!Array.isArray(value) || value.length !== length) fail('invalid coordinate')
    for (const coordinate of value) number(coordinate)
  }
  const choice = (value, allowed) => {
    if (!allowed.includes(value)) fail('unexpected value')
  }
  const identifier = (value) => {
    if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,50}$/.test(value))
      fail('invalid identifier')
  }
  keys(model, fields.root)
  if (model.version !== 1 || model.unit !== 'm') fail('unsupported version or unit')
  point(model.extent, 2)
  number(model.referenceHeight)
  if (!Array.isArray(model.objects)) fail('missing objects')
  if (
    !Array.isArray(model.rooms) ||
    !model.rooms.length ||
    !Array.isArray(model.walls) ||
    !Array.isArray(model.furniture)
  )
    fail('missing geometry')
  const ids = new Set()
  for (const room of model.rooms) {
    keys(room, fields.room)
    identifier(room.id)
    if (ids.has(room.id)) fail('duplicate room')
    ids.add(room.id)
    choice(room.name, [
      '玄关',
      '客厅',
      '餐厅',
      '厨房',
      '主卧',
      '次卧',
      '次卧（宝宝房）',
      '书房',
      '卫生间',
      '阳台',
      '过道',
      '走廊',
      '干区',
    ])
    point(room.label, 2)
    if (!Array.isArray(room.polygon) || room.polygon.length < 3) fail('invalid polygon')
    room.polygon.forEach((p) => point(p, 2))
    choice(room.surface, ['wood', 'tile', 'stone'])
    if (room.finish !== undefined) choice(room.finish, ['herringbone'])
    if (room.wallFinish !== undefined) {
      keys(room.wallFinish, ['material'])
      choice(room.wallFinish.material, ['tile'])
    }
  }
  for (const wall of model.walls) {
    keys(wall, fields.wall)
    point(wall.from, 2)
    point(wall.to, 2)
    number(wall.thickness)
    if (!Array.isArray(wall.openings)) fail('invalid openings')
    for (const opening of wall.openings) {
      keys(opening, fields.opening)
      for (const key of ['offset', 'width', 'sill', 'height']) number(opening[key])
      choice(opening.kind, ['door', 'window'])
      if (opening.treatment !== undefined) choice(opening.treatment, ['slatted'])
    }
  }
  for (const item of model.furniture) {
    keys(item, fields.furniture)
    choice(item.kind, [
      'liftingDesk',
      'sofa',
      'shelf',
      'drawer',
      'computer',
      'chair',
      'bed',
      'cabinet',
      'rug',
      'coffee',
      'screen',
      'dining',
      'sideboard',
      'airFryer',
      'soyMilkMaker',
      'refrigerator',
      'counter',
      'waterHeater',
      'dishRack',
      'hangingBin',
      'basin',
      'toilet',
      'curtain',
      'ceiling',
      'chandelier',
      'fanLight',
      'airConditioner',
      'pendant',
      'table',
      'flushLight',
      'laundry',
      'door',
      'hood',
      'mirror',
      'shower',
      'desk',
    ])
    if (!ids.has(item.room)) fail('unknown furniture room')
    point(item.position, 2)
    point(item.size, 3)
    for (const key of ['rotation', 'elevation', 'legSpacing', 'seatHeight', 'clearance'])
      if (item[key] !== undefined) number(item[key])
    if (item.compartments !== undefined) point(item.compartments, 2)
    if (item.finish !== undefined) choice(item.finish, ['olive', 'white', 'pink', 'linen'])
    if (item.variant !== undefined)
      choice(item.variant, [
        'carved',
        'low',
        'wardrobe',
        'shoe',
        'roman',
        'petal',
        'amber',
        'square',
      ])
    if (item.fixture !== undefined) choice(item.fixture, ['sink', 'cooktop'])
  }

  const objects = new Map()
  const text = (value) => {
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > 60 ||
      /(?:[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:资料|研究报告|收件箱|ideas)[/\\]|docs\.qq\.com|https?:|file:|www\.|(?:\d{1,3}\.){3}\d{1,3}|(?<!\d)1[3-9]\d{9}(?!\d)|(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})/iu.test(
        value,
      )
    )
      fail('invalid public object text')
  }
  const path = (value, minimum, maximum = Infinity) => {
    if (!Array.isArray(value) || value.length < minimum || value.length > maximum)
      fail('invalid object path')
    for (const coordinate of value) point(coordinate, 3)
  }
  const rooms = (value) => {
    if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length)
      fail('invalid object rooms')
    for (const id of value) if (!ids.has(id)) fail('unknown object room')
  }
  const pair = (value) => {
    if (!Array.isArray(value) || value.length !== 2) fail('invalid object pair')
  }
  for (const object of model.objects) {
    keys(object, fields.object)
    if (typeof object.id !== 'string' || !/^pub-[1-9]\d*$/.test(object.id))
      fail('invalid object identifier')
    if (objects.has(object.id)) fail('duplicate object')
    objects.set(object.id, object)
    text(object.label)
    choice(object.category, Object.keys(roles))
    choice(object.role, roles[object.category])
    choice(object.kind, ['region', 'relationship', 'box', 'guide'])
    if (object.kind === 'box') path(object.path, 1, 1)
    else path(object.path, 2)
    rooms(object.rooms)
    if (object.kind === 'guide' || object.guide !== undefined) {
      if (object.category !== 'water' || object.kind !== 'guide') fail('invalid guide')
      choice(object.guide, ['direction', 'connection'])
    }
    if (object.signal !== undefined)
      choice(object.signal, ['ethernet', 'tv', 'fiber', 'unidentified'])
    if (object.endpoints !== undefined) {
      pair(object.endpoints)
      for (const label of object.endpoints) text(label)
    }
    if (object.powerEndpoint !== undefined) {
      choice(object.powerEndpoint, [true])
      if (object.kind !== 'box' || !['lighting', 'outlets'].includes(object.category))
        fail('invalid power endpoint')
    }
    for (const [key, category] of [
      ['outletCount', 'outlets'],
      ['keyCount', 'switches'],
    ]) {
      const count = object[key]
      if (
        count !== undefined &&
        (object.kind !== 'box' ||
          object.category !== category ||
          !Number.isInteger(count) ||
          count < 1 ||
          count > 12)
      )
        fail(`invalid ${key}`)
    }
    if (object.surfaceColor !== undefined)
      choice(object.surfaceColor, ['green', 'orange', 'white', 'red', 'blue', 'gray'])
    if (object.displayDiameter !== undefined) {
      number(object.displayDiameter)
      if (object.kind !== 'region' || object.displayDiameter <= 0 || object.displayDiameter > 0.3)
        fail('invalid display diameter')
    }
    if (object.displaySize !== undefined) {
      point(object.displaySize, 3)
      if (object.kind !== 'box' || object.displaySize.some((size) => size <= 0))
        fail('invalid display size')
    }
    if (object.mount !== undefined) choice(object.mount, ['floor', 'wall', 'ceiling'])
    if (object.rotation !== undefined) number(object.rotation)
    if (object.boxStyle !== undefined)
      choice(object.boxStyle, ['open', 'covered', 'roundCap', 'roundOpen'])
  }

  const reference = (id, kinds) => {
    const target = objects.get(id)
    if (!target || !kinds.includes(target.kind)) fail('invalid object reference')
    return target
  }
  const distance3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  for (const object of model.objects) {
    for (const key of ['links', 'endpointBoxes']) {
      if (object[key] === undefined) continue
      pair(object[key])
      for (const [index, id] of object[key].entries()) {
        if (key === 'endpointBoxes' && id === null) continue
        if (id === object.id) fail('self reference')
        const target = reference(id, key === 'endpointBoxes' ? ['box'] : ['box', 'region'])
        if (target.kind === 'box' && object.path.length >= 2) {
          const endPoint = index === 0 ? object.path[0] : object.path[object.path.length - 1]
          if (distance3(endPoint, target.path[0]) > 0.05) fail('endpoint mismatch')
        }
      }
    }
    if (object.route !== undefined) {
      const { route } = object
      keys(route, fields.route)
      path(route.path, 2)
      if (route.rooms !== undefined) rooms(route.rooms)
      if (route.to !== undefined) {
        keys(route.to, fields.destination)
        choice(route.to.end, ['first', 'last'])
        if (route.to.object === object.id) fail('self reference')
        reference(route.to.object, ['region'])
      }
    }
  }
  if (model.powerSupply !== undefined) {
    keys(model.powerSupply, fields.supply)
    reference(model.powerSupply.box, ['box'])
  }
  if (model.observedContinuations !== undefined) {
    if (!Array.isArray(model.observedContinuations)) fail('invalid observed continuations')
    const pairs = new Set()
    for (const item of model.observedContinuations) {
      keys(item, fields.continuation)
      pair(item.objects)
      pair(item.ends)
      const [a, b] = item.objects.map((id) => reference(id, ['region']))
      const identity = [...item.objects].sort().join(':')
      if (
        a === b ||
        pairs.has(identity) ||
        a.category !== b.category ||
        !['visible', 'water'].includes(a.category)
      )
        fail('invalid continuation pair')
      pairs.add(identity)
      if (!item.ends.every((end, index) => end === 0 || end === [a, b][index].path.length - 1))
        fail('invalid continuation ends')
      if (item.bridge !== undefined) choice(item.bridge, [false])
      else {
        const gap = distance3(a.path[item.ends[0]], b.path[item.ends[1]])
        const maxGap = Math.min(
          2 * Math.min(a.displayDiameter ?? 0.025, b.displayDiameter ?? 0.025),
          0.05,
        )
        if (gap > maxGap + 1e-4) fail('continuation gap exceeds limit')
      }
    }
  }
  return model
}
