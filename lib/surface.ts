import * as THREE from 'three'
import { Item, ViewData } from './atlas'

export const rad = Math.PI / 180
export type Camera = { lon: number; lat: number; zoom: number }
const shader = `
uniform sampler2D earth;
uniform sampler2D borders;
uniform vec2 center;
uniform vec2 scale;
uniform bool grid;
varying vec2 p;
const float pi=3.14159265;
void main(){
  vec2 xy=p*scale;
  float r=length(xy);
  if (r>1.0) {
    float glow=0.42*exp(-65.*(r-1.))+0.14*exp(-13.*(r-1.));
    gl_FragColor=vec4(.23,.59,.95,glow);
    return;
  }
  float z=sqrt(max(0.,1.-r*r));
  float v=sin(center.y);
  float c=cos(center.y);
  float lat=asin(clamp(xy.y*c+z*v,-1.,1.));
  float lon=atan(xy.x,z*c-xy.y*v)+center.x;
  vec2 uv=vec2(lon/(2.*pi)+0.5,lat/pi+0.5);
  vec3 raw=texture2D(earth,uv).rgb;
  vec4 mark=texture2D(borders,uv);
  float water=smoothstep(0.025,0.12,raw.b-raw.r);
  float luma=dot(raw,vec3(.28,.57,.15));
  vec3 land=mix(raw,vec3(luma),.33)*vec3(.87,1.,.98)+vec3(.025,.058,.07);
  vec3 sea=vec3(.024,.105,.197)+raw*vec3(.16,.65,.47);
  vec3 color=mix(land,sea,water);
  color=mix(color,mark.rgb,mark.a);
  if(grid){
    vec2 lines=abs(fract(uv*vec2(24.,12.)+.5)-.5);
    vec2 w=fwidth(uv)*vec2(24.,12.);
    float line=1.-smoothstep(.05,.84,min(lines.x/max(.0001,w.x),lines.y/max(.0001,w.y)));
    color=mix(color,vec3(.73,.86,.96),line*.155);
  }
  float light=dot(vec3(xy,z),vec3(-.31,.36,.82));
  color*=.68+.49*light;
  color+=vec3(.06,.25,.46)*pow(1.-z,2.)+vec3(.47,.76,.92)*pow(1.-z,9.);
  gl_FragColor=vec4(color,1.);
}`
const palette = [
  '#b6a068',
  '#549589',
  '#c68655',
  '#ac7353',
  '#8c8657',
  '#859e84',
  '#bda885',
  '#8d8598',
  '#4a8c8b',
]
function paintMap(canvas: HTMLCanvasElement, view: ViewData, selected?: Item, show = true) {
  const ctx = canvas.getContext('2d')!
  const s = canvas.width / 360
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const paths = new Map<number, Path2D>()
  if (!show) return paths
  for (const [id, parts] of view.shapes) {
    const path = new Path2D()
    for (const poly of parts)
      for (const ring of poly) {
        let last = ring[0][0],
          wrap = 0
        ring.forEach(([x, y], i) => {
          if (Math.abs(x - last) > 180) wrap += x > last ? -360 : 360
          const px = (180 + x + wrap) * s,
            py = (90 - y) * s
          if (!i) path.moveTo(px, py)
          else path.lineTo(px, py)
          last = x
        })
        path.closePath()
      }
    paths.set(id, path)
    ctx.fillStyle = palette[id % palette.length] + '66'
    ctx.fill(path, 'evenodd')
    ctx.strokeStyle = 'rgba(255,227,166,.79)'
    ctx.lineWidth = s * 0.126
    ctx.stroke(path)
  }
  const active = paths.get(selected?.area?.id ?? -1)
  if (active) {
    ctx.fillStyle = '#fcaf3e88'
    ctx.fill(active, 'evenodd')
    ctx.lineWidth = s * 0.3
    ctx.strokeStyle = '#ffdd83'
    ctx.shadowBlur = 12
    ctx.shadowColor = '#ffc245'
    ctx.stroke(active)
    ctx.shadowBlur = 0
  }
  return paths
}

// Orthographic sphere. The inverse transform is shared by the renderer and hit testing.
export function unproject(x: number, y: number, cam: Camera) {
  const h = cam.lat * rad,
    z = Math.sqrt(Math.max(0, 1 - x * x - y * y))
  const lon = cam.lon + Math.atan2(x, z * Math.cos(h) - y * Math.sin(h)) / rad
  return { lon: ((lon + 540) % 360) - 180, lat: Math.asin(y * Math.cos(h) + z * Math.sin(h)) / rad }
}

export function surface(canvas: HTMLCanvasElement, ready: () => void) {
  const map = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false })
  map.width = gl ? Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), innerWidth < 650 ? 3072 : 5400) : 2048
  map.height = map.width / 2
  let paths = new Map<number, Path2D>()
  const img = new Image()
  img.src = '/images/earth.jpg'
  // A remount may reuse the same context after a flipped canvas upload.
  if (gl) {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  }
  const renderer = gl
    ? new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, premultipliedAlpha: false })
    : null
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const earth = new THREE.Texture(img),
    borders = new THREE.CanvasTexture(map)
  for (const t of [earth, borders]) {
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = 2
  }
  const uniforms = {
    earth: { value: earth },
    borders: { value: borders },
    center: { value: new THREE.Vector2() },
    scale: { value: new THREE.Vector2() },
    grid: { value: true },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=vec4(p,0.,1.); }',
    fragmentShader: shader,
  })
  const plane = new THREE.PlaneGeometry(2, 2)
  scene.add(new THREE.Mesh(plane, mat))
  let pixels: Uint8ClampedArray | undefined,
    loaded = false
  function bake() {
    if (!renderer && loaded) {
      const temp = document.createElement('canvas')
      temp.width = map.width
      temp.height = map.height
      const ctx = temp.getContext('2d')!
      ctx.drawImage(img, 0, 0, map.width, map.height)
      ctx.drawImage(map, 0, 0)
      pixels = ctx.getImageData(0, 0, map.width, map.height).data
    }
  }
  img.onload = () => {
    loaded = true
    earth.needsUpdate = true
    bake()
    ready()
  }
  // Software path for environments without WebGL2.
  function drawCPU(w: number, h: number, r: number, cam: Camera, grid: boolean) {
    if (!pixels) return
    const ctx = canvas.getContext('2d')!
    const out = ctx.createImageData(w, h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = (x - w / 2) / r,
          b = (h / 2 - y) / r,
          z = Math.hypot(a, b)
        if (z > 1) continue
        const pos = unproject(a, b, cam)
        const i =
          (Math.floor(((180 + pos.lon) / 360) * map.width) +
            Math.floor(((90 - pos.lat) / 180) * map.height) * map.width) *
          4
        const idx = (y * w + x) * 4
        const line = grid && (Math.abs(pos.lon % 15) < 0.11 || Math.abs(pos.lat % 15) < 0.11) ? 23 : 0
        for (let c = 0; c < 3; c++)
          out.data[idx + c] =
            pixels[i + c] * (0.93 - 0.22 * z * z) +
            [7, 16, 28][c] +
            line +
            Math.pow(z, 15) * [40, 85, 110][c]
        out.data[idx + 3] = 255
      }
    ctx.putImageData(out, 0, 0)
  }
  return {
    update(view: ViewData, active: Item | undefined, show: boolean) {
      paths = paintMap(map, view, active, show)
      borders.needsUpdate = true
      bake()
    },
    pick(lon: number, lat: number) {
      const c = map.getContext('2d')!,
        s = map.width / 360
      let id
      for (const [key, path] of paths)
        if (c.isPointInPath(path, (180 + lon) * s, (90 - lat) * s, 'evenodd')) id = key
      return id
    },
    draw(width: number, height: number, radius: number, cam: Camera, grid: boolean) {
      const d = renderer ? Math.min(devicePixelRatio, 2) : Math.min(1, 800 / width)
      const w = Math.round(width * d),
        h = Math.round(height * d)
      if (canvas.width !== w || canvas.height !== h) {
        if (renderer) renderer.setSize(w, h, false)
        else {
          canvas.width = w
          canvas.height = h
        }
      }
      if (!renderer) {
        drawCPU(w, h, radius * d, cam, grid)
        return
      }
      uniforms.center.value.set(cam.lon * rad, cam.lat * rad)
      uniforms.scale.value.set(width / 2 / radius, height / 2 / radius)
      uniforms.grid.value = grid
      renderer.render(scene, camera)
    },
    destroy() {
      img.onload = null
      mat.dispose()
      plane.dispose()
      earth.dispose()
      borders.dispose()
      renderer?.dispose()
    },
  }
}
