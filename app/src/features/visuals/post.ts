// The glass of the full-screen visuals (WebGL2): light that lingers, glow, scanlines, a
// slight bulge, and colours that come apart on a hit. The scenes stay plain Canvas 2D;
// this only looks at the finished picture. No WebGL → the picture is shown as it is.

const VERT = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Light that stays: the brightest of now and a slightly bigger, turned, dimmer before. */
const KEEP = `#version 300 es
precision mediump float;
in vec2 uv;
out vec4 o;
uniform sampler2D now, before;
uniform float keep, zoom, turn, aspect;
void main() {
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * (1.0 - zoom);
  p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p / vec2(aspect, 1.0) + 0.5;
  o = vec4(max(texture(now, uv).rgb, texture(before, p).rgb * keep - 0.006), 1.0);
}`;

const SHOW = `#version 300 es
precision mediump float;
in vec2 uv;
out vec4 o;
uniform sampler2D now, light;
uniform vec2 size, cover;
uniform float split, glow, trail, lines, bulge;
void main() {
  vec2 c = uv - 0.5;
  c *= 1.0 + dot(c, c) * bulge;
  vec2 p = c + 0.5;
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) { o = vec4(0, 0, 0, 1); return; }
  p.y = 1.0 - p.y;
  p *= cover;
  p.y = 1.0 - p.y;
  vec2 off = vec2(split / size.x, 0.0);
  vec3 col = vec3(texture(now, p + off).r, texture(now, p).g, texture(now, p - off).b);
  // Ink on white stays black: no trail or glow over a pixel with paper right next to it.
  vec2 e = 2.0 / size;
  vec3 near = max(max(texture(now, p + vec2(e.x, 0)).rgb, texture(now, p - vec2(e.x, 0)).rgb), max(texture(now, p + vec2(0, e.y)).rgb, texture(now, p - vec2(0, e.y)).rgb));
  float open = 1.0 - max(near.r, max(near.g, near.b));
  col = max(col, texture(light, p).rgb * trail * open);
  col += (textureLod(light, p, 2.5).rgb * 0.6 + textureLod(light, p, 4.5).rgb * 0.4) * glow * open;
  // On the flat screen, not the bent picture: bent lines draw rings on plain colours.
  float row = fract((1.0 - uv.y) * cover.y * size.y);
  col *= 1.0 - lines * smoothstep(0.55, 1.0, abs(row - 0.5) * 2.0);
  o = vec4(col, 1.0);
}`;

export interface Glass {
  dt: number;
  /** 0..1: how much of the past stays. */
  trail: number;
  punch: number;
  build: number;
  drop: number;
  soft: boolean;
  /** Part of the picture that fits the screen (it is drawn a hair bigger). */
  coverX: number;
  coverY: number;
}

let tried: boolean | null = null;
function works(): boolean {
  if (tried === null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      tried = !!gl;
      if (gl) {
        new Post(gl).dispose();
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch (e) {
      console.warn("visuals: no post-processing", e);
      tried = false;
    }
  }
  return tried;
}

export class Post {
  private gl: WebGL2RenderingContext;
  private keep: WebGLProgram;
  private show: WebGLProgram;
  private pic: WebGLTexture;
  private past: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = [];
  private w = 0;
  private h = 0;
  private flip = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.keep = this.program(KEEP);
    this.show = this.program(SHOW);
    this.pic = this.texture(gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  }

  /** Null when this computer can't (then the caller draws straight to the canvas). */
  static on(canvas: HTMLCanvasElement): Post | null {
    // Tried on a spare canvas first: once a canvas has WebGL it can't go back to 2D.
    if (!works()) return null;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    return gl && new Post(gl);
  }

  private program(frag: string): WebGLProgram {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    }
    gl.linkProgram(p);
    return p;
  }

  private texture(min: number): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private resize(w: number, h: number) {
    const { gl } = this;
    this.w = w;
    this.h = h;
    for (const p of this.past) {
      gl.deleteTexture(p.tex);
      gl.deleteFramebuffer(p.fbo);
    }
    this.past = [0, 1].map(() => {
      const tex = this.texture(gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo };
    });
  }

  draw(source: HTMLCanvasElement, k: Glass) {
    const { gl } = this;
    if (gl.isContextLost()) return;
    if (source.width !== this.w || source.height !== this.h) this.resize(source.width, source.height);
    const set = (p: WebGLProgram, values: Record<string, number | [number, number]>) => {
      for (const [name, v] of Object.entries(values)) {
        const at = gl.getUniformLocation(p, name);
        if (typeof v === "number") gl.uniform1f(at, v);
        else gl.uniform2f(at, v[0], v[1]);
      }
    };
    const bind = (p: WebGLProgram, unit: number, name: string, tex: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(p, name), unit);
    };
    const old = this.past[this.flip];
    this.flip ^= 1;
    const fresh = this.past[this.flip];
    const trail = k.soft ? 0 : k.trail;
    const beat = k.dt * 60;

    gl.useProgram(this.keep);
    bind(this.keep, 0, "now", this.pic);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    bind(this.keep, 1, "before", old.tex);
    set(this.keep, { keep: trail ? 0.9 ** beat : 0, zoom: 0.012 * (1 + 3 * k.drop) * beat, turn: 0.004 * (k.build + k.drop) * beat, aspect: this.w / this.h });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fresh.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.show);
    bind(this.show, 0, "now", this.pic);
    bind(this.show, 1, "light", fresh.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    set(this.show, {
      size: [this.w, this.h],
      cover: [k.coverX, k.coverY],
      split: k.soft ? 0 : 0.35 + k.punch * k.punch * 1.6 + k.drop * k.punch * 1.5,
      glow: trail ? 0.3 : 0.05,
      trail: trail * 0.42,
      lines: 0.11,
      bulge: k.soft ? 0 : 0.05,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    const { gl } = this;
    for (const p of this.past) {
      gl.deleteTexture(p.tex);
      gl.deleteFramebuffer(p.fbo);
    }
    gl.deleteTexture(this.pic);
    gl.deleteProgram(this.keep);
    gl.deleteProgram(this.show);
  }
}
