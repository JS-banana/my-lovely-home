const grainNoise = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return value - Math.floor(value)
}

export function createSurfaceCanvas(
  surface: 'wood' | 'tile' | 'stone' | 'herringbone',
  colors: { base: string; grain: string },
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 surface 纹理的 2D Canvas 上下文')
  ctx.fillStyle = colors.base
  ctx.fillRect(0, 0, 512, 512)
  if (surface === 'herringbone') {
    const plank = (x: number, y: number, vertical: boolean) => {
      const boardX = ((Math.floor(x / 32) % 16) + 16) % 16,
        boardY = ((Math.floor(y / 32) % 16) + 16) % 16,
        seed = boardX * 37 + boardY * 53 + (vertical ? 97 : 0),
        width = 128,
        height = 32,
        inset = 0.55 + grainNoise(seed + 1) * 0.95
      ctx.save()
      ctx.translate(x, y)
      if (vertical) ctx.rotate(Math.PI / 2)
      ctx.globalAlpha = 1
      ctx.fillStyle = colors.base
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = colors.grain
      ctx.globalAlpha = 0.045 + grainNoise(seed + 2) * 0.16
      ctx.fillRect(inset, inset, width - inset * 2, height - inset * 2)
      ctx.strokeStyle = colors.grain
      const lineCount = 10 + Math.floor(grainNoise(seed + 3) * 6)
      for (let n = 0; n < lineCount; n++) {
        const lineSeed = seed + n * 11,
          lineY = 4 + ((n + 1) * (height - 8)) / (lineCount + 1),
          phase = grainNoise(seed + 1) * Math.PI * 2,
          cycles = 1 + grainNoise(seed + 2)
        ctx.globalAlpha = 0.045 + grainNoise(lineSeed + 3) * 0.135
        ctx.lineWidth = 0.35 + grainNoise(lineSeed + 4) * 0.72
        ctx.beginPath()
        ctx.moveTo(-2, lineY)
        for (let localX = -2; localX <= width + 2; localX += 8) {
          const t = (localX / width) * Math.PI * 2
          ctx.lineTo(
            localX,
            lineY +
              Math.sin(t * cycles + phase) * (0.45 + grainNoise(lineSeed + 5) * 0.8) +
              Math.sin(t * 3 + phase * 1.7) * 0.24,
          )
        }
        ctx.stroke()
      }
      ctx.globalAlpha = 0.055 + grainNoise(seed + 9) * 0.025
      ctx.lineWidth = 0.65 + grainNoise(seed + 10) * 0.35
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2)
      ctx.restore()
    }
    for (let i = -4; i < 6; i++)
      for (let j = -12; j < 13; j++) {
        const x = i * 128 + j * 32,
          y = i * 128 - j * 32
        plank(x, y, false)
        plank(x + 128, y + 32, true)
      }
  } else if (surface === 'wood') {
    const bands: {
      center: number
      width: number
      phase: number
      wave: number
      depth: number
    }[] = []
    let center = -24
    for (let n = 0; center < 536; n++) {
      const seed = n * 31 + 17
      bands.push({
        center: center + (grainNoise(seed) - 0.5) * 3,
        width: 0.45 + grainNoise(seed + 1) * 1.2,
        phase: grainNoise(seed + 2) * Math.PI * 2,
        wave: 0.8 + grainNoise(seed + 3) * 2.2,
        depth: grainNoise(seed + 4),
      })
      center += 7.5 + grainNoise(seed + 5) * 8.5
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let n = 0; n < bands.length; n += 4) {
      const band = bands[n]
      ctx.strokeStyle = colors.grain
      for (const offset of [-512, 0, 512]) {
        ctx.globalAlpha = 0.042 + band.depth * 0.075
        ctx.lineWidth = 4 + band.depth * 6
        ctx.beginPath()
        for (let x = -512; x <= 1024; x += 8) {
          const t = (x / 512) * Math.PI * 2
          ctx.lineTo(
            x,
            band.center +
              offset +
              Math.sin(t * 2 + band.phase) * band.wave +
              Math.sin(t * 5 + band.phase * 1.7) * 0.7,
          )
        }
        ctx.stroke()
      }
    }
    for (const [n, band] of bands.entries()) {
      ctx.strokeStyle = n % 5 === 0 ? colors.base : colors.grain
      for (const offset of [-512, 0, 512]) {
        ctx.globalAlpha = n % 5 === 0 ? 0.1 : 0.12 + band.depth * 0.14
        ctx.lineWidth = n % 5 === 0 ? 3.5 + band.depth * 4 : band.width
        ctx.beginPath()
        for (let x = -512; x <= 1024; x += 8) {
          const t = (x / 512) * Math.PI * 2
          ctx.lineTo(
            x,
            band.center +
              offset +
              Math.sin(t * 2 + band.phase) * band.wave +
              Math.sin(t * 5 + band.phase * 1.7) * 0.7,
          )
        }
        ctx.stroke()
      }
    }
  } else {
    ctx.strokeStyle = colors.grain
    ctx.globalAlpha = 0.24
    ctx.lineWidth = 1.6
    for (let i = 0; i <= 512; i += 256) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, 512)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i)
      ctx.lineTo(512, i)
      ctx.stroke()
    }
  }
  return canvas
}

/** Repeatable botanical marks, drawn from the scene palette without photo textures. */
export function createBeddingCanvas(
  dense: boolean,
  colors: { base: string; leaf: string; flowers: string[] },
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建床品纹理')
  ctx.fillStyle = colors.base
  ctx.fillRect(0, 0, 512, 512)
  const count = dense ? 220 : 16
  for (let n = 0; n < count; n++) {
    const x = dense
      ? grainNoise(5 * n) * 512
      : ((n % 4) + 0.32 + (Math.floor(n / 4) % 2) * 0.4) * 128
    const y = dense ? grainNoise(5 * n + 1) * 512 : (Math.floor(n / 4) + 0.5) * 128
    const radius = dense ? 6 + grainNoise(5 * n + 2) * 11 : 8
    const color = colors.flowers[n % (dense ? colors.flowers.length : 2)]
    for (const ox of [0, x < 256 ? 512 : -512])
      for (const oy of [0, y < 256 ? 512 : -512]) {
        if (Math.abs(x + ox - 256) > 300 || Math.abs(y + oy - 256) > 300) continue
        ctx.save()
        ctx.translate(x + ox, y + oy)
        ctx.rotate(grainNoise(5 * n + 3) * Math.PI * 2)
        ctx.scale(radius, radius)
        ctx.fillStyle = colors.leaf
        ctx.globalAlpha = 0.6
        ctx.beginPath()
        ctx.ellipse(0, 1.2, 0.36, 1.12, 0.6, 0, 2 * Math.PI)
        ctx.fill()
        ctx.fillStyle = color
        ctx.globalAlpha = dense ? 0.78 : 0.55
        for (let petal = 0; petal < 5; petal++) {
          ctx.rotate(Math.PI * 0.4)
          ctx.beginPath()
          ctx.ellipse(0, 0.55, 0.41, 0.62, 0, 0, 2 * Math.PI)
          ctx.fill()
        }
        ctx.fillStyle = colors.base
        ctx.beginPath()
        ctx.arc(0, 0, 0.34, 0, 2 * Math.PI)
        ctx.fill()
        ctx.restore()
      }
  }
  return canvas
}

export function createDaylightCanvas(high: string, horizon: string, low: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建窗光纹理')
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height)
  sky.addColorStop(0, high)
  sky.addColorStop(0.56, horizon)
  sky.addColorStop(1, low)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

/** A small seamless diamond knit. Mipmaps average the openings when zoomed out. */
export function createMeshCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建网布纹理')
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 32, 32)
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 5
  for (const offset of [-32, 0, 32]) {
    ctx.beginPath()
    ctx.moveTo(offset, 0)
    ctx.lineTo(offset + 32, 32)
    ctx.moveTo(offset + 32, 0)
    ctx.lineTo(offset, 32)
    ctx.stroke()
  }
  return canvas
}

export function createTextileCanvases(): {
  color: HTMLCanvasElement
  bump: HTMLCanvasElement
} {
  const textileNoise = (seed: number) => {
    const value = Math.sin(seed * 12.9898 + 37.719) * 43758.5453
    return value - Math.floor(value)
  }
  const weaveCanvas = document.createElement('canvas')
  weaveCanvas.width = weaveCanvas.height = 128
  const weaveContext = weaveCanvas.getContext('2d')
  if (!weaveContext) throw new Error('无法创建 textile bump 的 2D Canvas 上下文')
  const weavePixels = weaveContext.createImageData(128, 128)
  for (let n = 0; n < 128 * 128; n++) {
    const x = n % 128,
      y = Math.floor(n / 128),
      tone =
        115 +
        textileNoise(x + y * 128) * 30 +
        textileNoise(Math.floor(x / 2) + Math.floor(y / 2) * 64) * 18
    weavePixels.data.set([tone, tone, tone, 255], n * 4)
  }
  weaveContext.putImageData(weavePixels, 0, 0)
  const textileCanvas = document.createElement('canvas')
  textileCanvas.width = textileCanvas.height = 128
  const textileContext = textileCanvas.getContext('2d')
  if (!textileContext) throw new Error('无法创建 textile color 的 2D Canvas 上下文')
  const textilePixels = textileContext.createImageData(128, 128)
  for (let n = 0; n < 128 * 128; n++) {
    const x = n % 128,
      y = Math.floor(n / 128)
    const tone =
      228 +
      textileNoise(x + y * 128) * 20 +
      textileNoise(Math.floor(x / 3) + Math.floor(y / 3) * 43) * 7
    textilePixels.data.set([tone, tone, tone, 255], n * 4)
  }
  textileContext.putImageData(textilePixels, 0, 0)
  return { color: textileCanvas, bump: weaveCanvas }
}
