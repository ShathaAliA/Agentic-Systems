import { useEffect, useRef } from 'react'
import { useTheme } from '../theme'
import './GradientBackground.css'

/**
 * Polished marble under a passing light, drawn by a small WebGL fragment shader (no libraries): rose, lilac and aqua veins on dark plum in the dark theme, and saturated pool-blue, aqua and electric-pink liquid pools over a crisp white marble base in the light theme. The stone is costly to compute, so it is drawn once into two textures: its looks, and where each
 * point stands in the journey of the light. Nothing changes place; pulses of light run along the veins and
 * cracks, keeping to their drawn shape. Drawn at reduced resolution, paused when off-screen or when the tab is hidden; with
 * "reduce motion" one still frame. Without WebGL the CSS gradient on the parent shows instead.
 */

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uBase[4];
uniform vec3 uOver[3];
uniform vec2 uTone; // contrast: the tone that stays put, and how far the others are pushed from it
uniform float uBake; // 1 while the stone is drawn into its texture, 2 while the pulse phase is
uniform float uPx; // drawn pixels per page pixel, so the veins keep their size at any resolution
uniform sampler2D uStone; // r: shading (halved), g: veins, b: cracks
uniform sampler2D uPhase; // rg: cosine and sine of the pulse phase, stored from 0 to 1
uniform vec3 uVein; // legacy vein intensity, retained for the dark palette
uniform vec3 uVeinColor[3]; // the actual pigments carried by the marble veins
uniform vec2 uGrain; // how strongly the shading and the cracks show

// stays exact on any GPU, so neighbouring noise cells agree and no straight seams appear
float hash(vec2 p) {
  vec3 q = fract(vec3(mod(p, 289.0).xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// the path each pool of colour travels
vec2 orbit(float i, float t) {
  float phase = i * 0.37;
  float sx = 0.6 + mod(i, 3.0) * 0.3;
  float sy = 0.8 + mod(i + 1.0, 4.0) * 0.25;
  return 0.5 + 0.5 * vec2(sin(t * sx + phase), cos(t * sy + phase * 1.5));
}

float pull(vec2 uv, float i, float t) { return 1.0 / (pow(length(uv - orbit(i, t)), 3.5) + 0.001); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// layers of noise, each turned and halved
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    a *= 0.5;
  }
  return v / 0.96875;
}

// a thin line wherever the noise crosses its middle value
float line(float n, float sharp) { return pow(1.0 - abs(2.0 * n - 1.0), sharp); }

// the gentle twisting that shapes the stone
vec2 bend(vec2 p) {
  vec2 q = vec2(fbm(p * 0.9), fbm(p * 0.9 + 5.2));
  return p + 1.35 * (q - 0.5);
}

// veins run wherever this crosses its middle value
float veinField(vec2 p) { return fbm(bend(p) * 1.25 + 2.4); }

// polished stone: cloudy depths, dark pockets, branching veins and hair cracks
vec3 stone(vec2 p) {
  vec2 r = bend(p);

  float shade = 0.5 + 0.8 * smoothstep(0.25, 0.8, fbm(r * 1.5));
  shade *= 1.0 - 0.7 * smoothstep(0.56, 0.78, fbm(r * 1.1 + 11.0));

  float where = smoothstep(0.36, 0.7, fbm(p * 1.3 + 8.7));
  float vein = line(veinField(p), 28.0) * (0.12 + 0.5 * where);
  float crack = line(fbm(r * 1.8 + 31.0), 40.0) * where;
  return vec3(shade * 0.5, vein / 1.2, crack);
}

// where a point stands in the pulses' journey: it grows steadily across the stone, a little unevenly, so
// each vein is lit from one end towards the other. Stored as a point on a circle, which blends without seams.
vec2 journey(vec2 p) {
  vec2 r = bend(p);
  float phase = (r.x * 0.82 + r.y * 0.57 + 0.3 * fbm(p * 2.2 + 3.7)) * 17.0;
  return vec2(cos(phase), sin(phase));
}

// a comet of light: a long tail rising to a bright head, then dark until the next one
float pulse(vec2 point, float t) {
  float x = fract((atan(point.y, point.x) - t) / 6.2831853);
  return pow(x, 3.0) * smoothstep(1.0, 0.9, x);
}

void main() {
  if (uBake > 0.5) {
    vec2 p = gl_FragCoord.xy / (uPx * 760.0);
    gl_FragColor = uBake > 1.5 ? vec4(journey(p) * 0.5 + 0.5, 0.0, 1.0) : vec4(stone(p), 1.0);
    return;
  }

  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y) + 0.5;

  const float t = 2.0; // the colour pools hold still
  vec3 base = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    float w = pull(uv, float(i), t);
    base += uBase[i] * w;
    total += w;
  }
  base /= total;

  vec3 over = vec3(0.0);
  total = 0.0;
  for (int i = 0; i < 3; i++) {
    float w = pull(uv, float(i), t + 3.0);
    over += uOver[i] * w;
    total += w;
  }
  over /= total;

  vec3 col = mix(base, over, 0.4);
  col = clamp((col - uTone.x) * uTone.y + uTone.x, 0.0, 1.0);

  vec2 st = gl_FragCoord.xy / uRes;
  vec3 m = texture2D(uStone, st).rgb;
  float glow = pulse(texture2D(uPhase, st).rg * 2.0 - 1.0, uTime * 2.2);

  // Keep the marble field white; reveal saturated pigment only inside the original vein geometry.
  float pigment = smoothstep(0.12, 0.88, fbm(uv * 3.4 + vec2(1.7, 4.1)));
  vec3 veinColor = mix(uVeinColor[0], uVeinColor[1], smoothstep(0.0, 0.55, pigment));
  veinColor = mix(veinColor, uVeinColor[2], smoothstep(0.52, 1.0, pigment));
  float veinMask = smoothstep(0.006, 0.075, m.g);
  float crackMask = smoothstep(0.015, 0.12, m.b) * 0.42;
  float flowingHighlight = 0.72 + 0.28 * glow;
  col = mix(vec3(1.0), veinColor, clamp(veinMask * flowingHighlight + crackMask * 0.28, 0.0, 0.96));
  col = mix(col, vec3(1.0), 0.12 * smoothstep(0.45, 0.95, glow) * veinMask);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.002;
  gl_FragColor = vec4(col, 1.0);
}
`

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)
  if (!sh) return null
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh)
    return null
  }
  return sh
}

interface Palette {
  base: string[]
  over: string[]
  tone: [number, number]
  vein: [number, number, number]
  veinColors: string[]
  grain: [number, number]
}

// the theme's colours, in the order the pools are drawn: ground, deep, middle, highlight
// Pools of soft pastel colour for the light theme; the dark companion keeps the same berry / aqua identity.
const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: {
    base: ['#100d16', '#241526', '#42213e', '#203b4a'],
    over: ['#100d16', '#713b62', '#304c61'],
    tone: [0.12, 1.12], vein: [0.28, 0.09, 0.22], veinColors: ['#D77BB8', '#8B6FAE', '#79BFCB'], grain: [0.72, 0.3],
  },
  light: {
    // A true white canvas with saturated pools of marine blue, aqua and electric pink.
    base: ['#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF'],
    over: ['#FFFFFF', '#FFFFFF', '#FFFFFF'],
    tone: [0.5, 1.0], vein: [0.0, 0.0, 0.0], veinColors: ['#227E9D', '#51ACC5', '#FD50A4'], grain: [0.025, 0.012],
  },
}

export default function GradientBackground() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const gl = el.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
    if (!gl) return

    const vs = compile(gl, gl.VERTEX_SHADER, VERT)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG)
    const prog = gl.createProgram()
    if (!vs || !fs || !prog) return
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'aPos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const uRes = gl.getUniformLocation(prog, 'uRes')
    const uTime = gl.getUniformLocation(prog, 'uTime')
    const palette = PALETTES[theme === 'light' ? 'light' : 'dark']
    gl.uniform3fv(gl.getUniformLocation(prog, 'uBase'), palette.base.flatMap(rgb))
    gl.uniform3fv(gl.getUniformLocation(prog, 'uOver'), palette.over.flatMap(rgb))

    gl.uniform2f(gl.getUniformLocation(prog, 'uTone'), palette.tone[0], palette.tone[1])

    gl.uniform3f(gl.getUniformLocation(prog, 'uVein'), ...palette.vein)
    gl.uniform3fv(gl.getUniformLocation(prog, 'uVeinColor'), palette.veinColors.flatMap(rgb))
    gl.uniform2f(gl.getUniformLocation(prog, 'uGrain'), ...palette.grain)

    const scale = 0.8 // soft enough to draw a little under full size, sharp enough for the veins
    gl.uniform1f(gl.getUniformLocation(prog, 'uPx'), scale)
    const uBake = gl.getUniformLocation(prog, 'uBake')

    // two pictures drawn once: the stone itself (unit 0) and the pulse phase (unit 1)
    const textures = [gl.createTexture(), gl.createTexture()]
    const frame = gl.createFramebuffer()
    textures.forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      for (const [key, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ]) gl.texParameteri(gl.TEXTURE_2D, key, value)
    })
    gl.uniform1i(gl.getUniformLocation(prog, 'uStone'), 0)
    gl.uniform1i(gl.getUniformLocation(prog, 'uPhase'), 1)

    // redone only when the size changes
    const bake = (w: number, h: number) => {
      // a texture cannot be read while it is being drawn into, so both are put aside first
      textures.forEach((texture, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindTexture(gl.TEXTURE_2D, null)
      })
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      textures.forEach((texture, unit) => {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
        gl.uniform1f(uBake, unit + 1)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      })
      gl.uniform1f(uBake, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      textures.forEach((texture, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, texture)
      })
    }

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let visible = true
    let elapsed = 0 // seconds of animation already played, kept across pauses
    let last = performance.now()

    let baked = ''
    const resize = () => {
      const w = Math.max(2, Math.round(el.clientWidth * scale))
      const h = Math.max(2, Math.round(el.clientHeight * scale))
      if (el.width !== w || el.height !== h) {
        el.width = w
        el.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(uRes, w, h)
      if (baked !== `${w}x${h}`) {
        baked = `${w}x${h}`
        bake(w, h)
      }
    }

    const draw = () => {
      gl.uniform1f(uTime, elapsed)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const loop = (now: number) => {
      elapsed += Math.min((now - last) / 1000, 0.05) // after a stall, carry on instead of jumping
      last = now
      draw()
      raf = requestAnimationFrame(loop)
    }
    const run = () => {
      cancelAnimationFrame(raf)
      if (still) {
        draw()
        return
      }
      if (visible && !document.hidden) {
        last = performance.now()
        raf = requestAnimationFrame(loop)
      }
    }

    resize()
    run()

    const ro = new ResizeObserver(() => {
      resize()
      draw() // resizing clears the canvas
    })
    ro.observe(el)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      run()
    })
    io.observe(el)
    const onVis = () => run()
    document.addEventListener('visibilitychange', onVis)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      textures.forEach((texture) => gl.deleteTexture(texture))
      gl.deleteFramebuffer(frame)
      gl.deleteProgram(prog)
    }
  }, [theme])

  return <canvas ref={canvas} className="gradient-bg" aria-hidden="true" />
}
