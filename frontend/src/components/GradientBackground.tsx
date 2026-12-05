import { useEffect, useRef } from 'react'
import { useTheme } from '../theme'
import './GradientBackground.css'

/**
 * "Silk": slow folds of three colours, drawn by a small WebGL fragment shader (no libraries). The folding
 * function is the "silk" style of gradflow (MIT, https://instantgradient.com), ported as it is; the colours
 * are the theme's. Drawn at reduced resolution (it is soft), paused when off-screen or when the tab is
 * hidden; with "reduce motion" one still frame. Without WebGL the CSS gradient on the parent shows instead.
 */

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform float uSpeed;
uniform float uScale;

float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 silk(vec2 uv, float time) {
  vec2 centered = (uv * uRes * 2.0 - uRes) / uRes;
  centered *= uScale;

  float damp = 1.0 / (1.0 + uScale * 0.1);
  float d = -time * uSpeed * 0.5;
  float a = 0.0;

  for (float i = 0.0; i < 8.0; ++i) {
    a += cos(i - d - a * centered.x) * damp;
    d += sin(centered.y * i + a) * damp;
  }
  d += time * uSpeed * 0.5;

  vec3 patterns = vec3(
    cos(centered.x * d + a) * 0.5 + 0.5,
    cos(centered.y * a + d) * 0.5 + 0.5,
    cos((centered.x + centered.y) * (d + a) * 0.5) * 0.5 + 0.5
  );

  vec3 m1 = mix(uC1, uC2, patterns.x);
  vec3 m2 = mix(uC2, uC3, patterns.y);
  vec3 m3 = mix(uC3, uC1, patterns.z);

  vec3 col = mix(m1, m2, patterns.z);
  col = mix(col, m3, patterns.x * 0.5);

  vec3 o = vec3(cos(centered * vec2(d, a)) * 0.6 + 0.4, cos(a + d) * 0.5 + 0.5);
  o = cos(o * cos(vec3(d, a, 2.5)) * 0.5 + 0.5);
  return mix(col, o * col, 0.3);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = silk(uv, uTime * uSpeed);
  col += (grain(gl_FragCoord.xy) - 0.5) * 0.008; // fine grain, so the soft ramps never band
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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

interface Palette { colors: [string, string, string]; speed: number; scale: number }

const PALETTES: Record<'dark' | 'light', Palette> = {
  // near black over deep emerald
  dark: { colors: ['#000a07', '#1a4c3d', '#011e15'], speed: 1.15, scale: 1.2 },
  // white to pale emerald, quiet enough for dark text
  light: { colors: ['#ffffff', '#bfe3d6', '#eef9f5'], speed: 1.15, scale: 1.2 },
}

const STILL_AT = 6 // seconds into the motion that the reduced-motion frame shows

/** `tone` fixes the palette regardless of the page's theme (the chat takes the landing's dark emerald). */
export default function GradientBackground({ tone }: { tone?: 'dark' | 'light' } = {}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pageTheme = useTheme()
  const theme = tone ?? pageTheme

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
    gl.uniform3f(gl.getUniformLocation(prog, 'uC1'), ...rgb(palette.colors[0]))
    gl.uniform3f(gl.getUniformLocation(prog, 'uC2'), ...rgb(palette.colors[1]))
    gl.uniform3f(gl.getUniformLocation(prog, 'uC3'), ...rgb(palette.colors[2]))
    gl.uniform1f(gl.getUniformLocation(prog, 'uSpeed'), palette.speed)
    gl.uniform1f(gl.getUniformLocation(prog, 'uScale'), palette.scale)

    const scale = 0.6 // the folds are soft, so a smaller picture loses nothing
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let visible = true
    let elapsed = still ? STILL_AT : 0 // seconds of animation already played, kept across pauses
    let last = performance.now()

    const resize = () => {
      const w = Math.max(2, Math.round(el.clientWidth * scale))
      const h = Math.max(2, Math.round(el.clientHeight * scale))
      if (el.width !== w || el.height !== h) {
        el.width = w
        el.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(uRes, w, h)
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
      gl.deleteProgram(prog)
    }
  }, [theme])

  return <canvas ref={canvas} className="gradient-bg" aria-hidden="true" />
}
