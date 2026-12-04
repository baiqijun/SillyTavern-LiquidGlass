(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // gsrc/shaders.ts
  var VS_QUAD = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
	v_uv = a_pos * 0.5 + 0.5;
	gl_Position = vec4(a_pos, 0.0, 1.0);
}`;
  var FS_BLIT = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_scale;
uniform vec2 u_offset;
varying vec2 v_uv;
void main() {
	gl_FragColor = texture2D(u_tex, v_uv * u_scale + u_offset);
}`;
  var FS_BLUR = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
	vec4 s  = texture2D(u_tex, v_uv) * 0.227027;
	s += texture2D(u_tex, v_uv + u_dir * 1.0) * 0.194594;
	s += texture2D(u_tex, v_uv - u_dir * 1.0) * 0.194594;
	s += texture2D(u_tex, v_uv + u_dir * 2.0) * 0.121622;
	s += texture2D(u_tex, v_uv - u_dir * 2.0) * 0.121622;
	s += texture2D(u_tex, v_uv + u_dir * 3.0) * 0.054054;
	s += texture2D(u_tex, v_uv - u_dir * 3.0) * 0.054054;
	s += texture2D(u_tex, v_uv + u_dir * 4.0) * 0.016216;
	s += texture2D(u_tex, v_uv - u_dir * 4.0) * 0.016216;
	gl_FragColor = s;
}`;
  var VS_GLASS = `
attribute vec2 a_pos;
uniform vec2 u_center;   // panel centre in root-pixel coords (top-left origin)
uniform vec2 u_size;     // panel size in px
uniform vec2 u_res;      // root element size in px
uniform float u_pad;     // shadow padding in px
varying vec2 v_localPx;
varying vec2 v_screenUV;

void main() {
	vec2 total = u_size + vec2(u_pad * 2.0);
	v_localPx = a_pos * total;                       // px from panel centre
	vec2 px = u_center + a_pos * total;              // screen px (DOM)
	v_screenUV = vec2(px.x / u_res.x, 1.0 - px.y / u_res.y);
	vec2 ndc = (px / u_res) * 2.0 - 1.0;
	ndc.y = -ndc.y;
	gl_Position = vec4(ndc, 0.0, 1.0);
}`;
  var FS_GLASS = `
precision highp float;

uniform sampler2D u_bgTex;
uniform sampler2D u_blurTex;
uniform vec2 u_size;           // panel px
uniform float u_radius;        // corner radius px
uniform vec2 u_res;

uniform float u_refract;
uniform float u_chroma;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_distort;
uniform float u_alpha;
uniform float u_sat;
uniform float u_tint;
uniform float u_zRadius;
uniform float u_brightness;
uniform float u_shadowAlpha;
uniform float u_shadowSpread;
uniform float u_shadowOffY;
uniform float u_bevelMode;
uniform float u_wave;      // water ripple strength (0 = off)
uniform float u_time;      // seconds
uniform float u_waveSpd;   // ripple speed multiplier (1 = normal)
uniform float u_domeZoom;  // dome magnification factor (0.35 = legacy)

varying vec2 v_localPx;
varying vec2 v_screenUV;

// Rounded-rect signed distance
float rrSDF(vec2 p, vec2 b, float r) {
	vec2 q = abs(p) - b + vec2(r);
	return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - r;
}

// Bevel height field.
// Both modes use the same half-circle profile (smooth peak at centre,
// steep at edges).  The difference is in the refraction model:
//   mode 0 = biconvex pill \u2014 light refracts at both surfaces (entry + exit).
//   mode 1 = dome (plano-convex) \u2014 flat bottom, so only exit refraction.
// d = distance inside from edge (-sdf), zR = z-radius of the bevel.
float bevelHeight(float d, float zR) {
	if (d <= 0.0) return 0.0;
	if (d >= zR) return zR;
	return sqrt(d * (2.0 * zR - d));
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
	vec2 half_ = u_size * 0.5;
	float r = min(u_radius, min(half_.x, half_.y));
	float sdf = rrSDF(v_localPx, half_, r);

	// \u2500\u2500 Shadow (outside panel, offset by shadowOffY) \u2500\u2500
	// Official branch restored. Alpha is (outerShadow + contactShadow) * u_shadowAlpha.
	// Non-button panels are painted with shadowOpacity forced to 0 (see paintPanel),
	// so (outerShadow + contactShadow) * 0.0 = 0 => a fully transparent pixel,
	// which is visually identical to the previous discard statement.
	if (sdf > 0.0) {
		float sdfShadow = rrSDF(v_localPx - vec2(0.0, u_shadowOffY), half_, r);
		float d = max(sdfShadow - 1.0, 0.0);
		float spread = max(u_shadowSpread, 1.0);
		float falloff = 1.0 / (spread * spread);
		float outerShadow = exp(-d * d * falloff) * 0.65;
		float contactShadow = exp(-d * 0.08 / max(spread * 0.04, 0.01)) * 0.35;
		float shadow = (outerShadow + contactShadow) * u_shadowAlpha;
		gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
		return;
	}

	// \u2500\u2500 Anti-aliased mask \u2500\u2500
	float mask = 1.0 - smoothstep(-1.5, 0.5, sdf);

	float maxD = min(half_.x, half_.y);
	float inside = -sdf;
	float edge = smoothstep(maxD * 0.35, 0.0, inside);

	// \u2500\u2500 Surface normal (top surface) via bevel height field \u2500\u2500
	float zR = u_zRadius;
	float e = 2.0;
	float dC = inside;
	float dR = -rrSDF(v_localPx + vec2(e, 0.0), half_, r);
	float dL = -rrSDF(v_localPx - vec2(e, 0.0), half_, r);
	float dU = -rrSDF(v_localPx + vec2(0.0, e), half_, r);
	float dD = -rrSDF(v_localPx - vec2(0.0, e), half_, r);
	float hC = bevelHeight(dC, zR);
	float hR = bevelHeight(dR, zR);
	float hL = bevelHeight(dL, zR);
	float hU = bevelHeight(dU, zR);
	float hD = bevelHeight(dD, zR);
	vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
	vec3 N = normalize(vec3(-hGrad, 1.0));

	float depth = smoothstep(0.0, zR, inside);

	// \u2500\u2500 Refraction \u2500\u2500
	vec2 pxToUV = vec2(1.0, -1.0) / u_res;
	float ior = 1.5;
	float refrPow = 1.0 - 1.0 / ior;
	float thickness = hC * 2.0;
	float thickNorm = thickness / max(zR * 2.0, 1.0);
	vec2 refrPx;
	if (u_bevelMode < 0.5) {
		// Biconvex: physically-based dual-surface refraction
		vec2 exitRefr = hGrad * refrPow;
		vec2 entryRefr = hGrad * refrPow;
		vec2 throughRefr = entryRefr * thickNorm * 0.5;
		refrPx = (exitRefr + entryRefr + throughRefr) * u_refract * 30.0;
		vec2 centerDir = -v_localPx / max(half_, vec2(1.0));
		refrPx += centerDir * u_refract * 4.0 * depth;
	} else {
		// Dome (plano-convex): uniform magnification by contracting UV toward center.
		// Each pixel samples from closer to center \u2192 content appears larger.
		refrPx = -v_localPx * u_refract * depth * u_domeZoom;
	}
	vec2 refr = refrPx * pxToUV;

	// \u2500\u2500 Micro-distortion noise \u2500\u2500
	vec2 ns = v_localPx * 0.08;
	vec2 absPxToUV = vec2(1.0) / u_res;
	vec2 micro = (vec2(hash(ns), hash(ns + vec2(37.0))) - 0.5) * u_distort * 4.0 * absPxToUV;
	// ── Water ripples: 3-wave height field; its gradient bends the background ──
	if (u_wave > 0.0001) {
		vec2 wp = v_localPx / max(min(half_.x, half_.y), 1.0);
		float wt = u_time * max(u_waveSpd, 0.01);
		float w1 = sin(wp.x * 8.0 + wt * 0.55) * cos(wp.y * 6.5 - wt * 0.42);
		float w2 = sin((wp.x + wp.y) * 12.0 - wt * 0.80);
		float w3 = sin(length(wp) * 16.0 - wt * 1.15);
		float wh = w1 * 0.55 + w2 * 0.30 + w3 * 0.45;
		float we = 0.06;
		vec2 wpX = wp + vec2(we, 0.0);
		float whx = sin(wpX.x * 8.0 + wt * 0.55) * cos(wpX.y * 6.5 - wt * 0.42) * 0.55
		          + sin((wpX.x + wpX.y) * 12.0 - wt * 0.80) * 0.30
		          + sin(length(wpX) * 16.0 - wt * 1.15) * 0.45;
		vec2 wpY = wp + vec2(0.0, we);
		float why = sin(wpY.x * 8.0 + wt * 0.55) * cos(wpY.y * 6.5 - wt * 0.42) * 0.55
		          + sin((wpY.x + wpY.y) * 12.0 - wt * 0.80) * 0.30
		          + sin(length(wpY) * 16.0 - wt * 1.15) * 0.45;
		vec2 wgrad = vec2(whx - wh, why - wh) / we;
		micro += wgrad * u_wave * 0.0022;
		N = normalize(N + vec3(-wgrad.x, wgrad.y, 0.0) * u_wave * 0.02);
	}

	// \u2500\u2500 Chromatic aberration \u2500\u2500
	float caS = u_chroma * 18.0 * (edge * 0.7 + 0.3) * 2.0;
	vec2 caD = N.xy * caS * pxToUV;
	vec2 base = v_screenUV + refr + micro;

	vec3 sharp = vec3(
		texture2D(u_bgTex,  base + caD).r,
		texture2D(u_bgTex,  base).g,
		texture2D(u_bgTex,  base - caD).b
	);
	vec3 blur = vec3(
		texture2D(u_blurTex, base + caD).r,
		texture2D(u_blurTex, base).g,
		texture2D(u_blurTex, base - caD).b
	);
	// \u2500\u2500 Edge-weighted blur mix \u2500\u2500
	// Centre of the panel uses the blurred sample; the rim blends
	// toward the sharp sample so refraction edges stay crisp.
	float edgeMix = (1.0 - edge * 0.15);
	vec3 col = mix(sharp, blur, edgeMix);

	// \u2500\u2500 Brightness \u2500\u2500
	col *= 1.0 + u_brightness;

	// \u2500\u2500 Saturation \u2500\u2500
	float lum = dot(col, vec3(0.299, 0.587, 0.114));
	col = mix(vec3(lum), col, 1.0 + u_sat);

	// \u2500\u2500 Cool glass tint \u2500\u2500
	col = mix(col, col * vec3(0.92, 0.95, 1.05), u_tint);
	col *= 1.0 + 0.06 * depth;

	// \u2500\u2500 Fresnel \u2500\u2500
	float fres = pow(1.0 - abs(N.z), 4.0) * u_fresnel;

	// \u2500\u2500 Specular highlights (multi-light Blinn-Phong) \u2500\u2500
	vec3 V = vec3(0.0, 0.0, 1.0);
	vec3 L1 = normalize(vec3(0.4, 0.7, 1.0));
	vec3 H1 = normalize(L1 + V);
	float sp1 = pow(max(dot(N, H1), 0.0), 90.0);
	vec3 L2 = normalize(vec3(-0.3, -0.5, 1.0));
	vec3 H2 = normalize(L2 + V);
	float sp2 = pow(max(dot(N, H2), 0.0), 50.0) * 0.3;
	vec3 L3 = normalize(vec3(0.1, 0.3, 1.0));
	float spB = pow(max(dot(N, L3), 0.0), 6.0) * 0.1;
	vec3 L4 = normalize(vec3(0.0, 0.9, 0.4));
	vec3 H4 = normalize(L4 + V);
	float sp4 = pow(max(dot(N, H4), 0.0), 120.0) * 0.6;
	float totalSpec = (sp1 + sp2 + spB + sp4) * u_spec;

	// \u2500\u2500 Inner border / stroke highlight \u2500\u2500
	float borderWidth = 1.5;
	float innerStroke = smoothstep(-borderWidth - 1.0, -borderWidth, sdf)
	                  * (1.0 - smoothstep(-1.0, 0.0, sdf));
	float topBias = 0.5 + 0.5 * (-v_localPx.y / half_.y);
	innerStroke *= (0.4 + 0.6 * topBias);

	// \u2500\u2500 Edge highlight & inner glow \u2500\u2500
	float rim = edge * u_edgeHL * 0.22;
	float innerGlow = smoothstep(5.0, 0.0, -sdf) * u_edgeHL * 0.15;

	// \u2500\u2500 Environment-like reflection (fake) \u2500\u2500
	float envRefl = (N.y * 0.5 + 0.5) * fres * 0.08;

	// \u2500\u2500 Composite \u2500\u2500
	vec3 fin = col;
	fin += vec3(totalSpec);
	fin += vec3(rim + innerGlow);
	fin += vec3(innerStroke * u_edgeHL * 0.55);
	fin += vec3(envRefl);
	fin = mix(fin, vec3(1.0), fres * 0.2);

	gl_FragColor = vec4(fin, mask * u_alpha);
}`;

  // gsrc/defaults.ts
  var DEFAULTS = {
    blurAmount: 0,
    refraction: 0.69,
    chromAberration: 0.05,
    edgeHighlight: 0.05,
    specular: 0,
    fresnel: 1,
    distortion: 0,
    cornerRadius: 65,
    zRadius: 40,
    opacity: 1,
    saturation: 0,
    tintStrength: 0,
    brightness: 0,
    shadowOpacity: 0.3,
    shadowSpread: 10,
    shadowOffsetY: 1,
    floating: false,
    button: false,
    bevelMode: 0,
    waterWave: 0,
    waterSpeed: 1,
    domeZoom: 0.35
  };
  var BLUR_ITERATIONS = 6;
  var SHADOW_PAD = 20;

  // gsrc/GlassRenderer.ts
  var GlassRenderer = class {
    constructor() {
      __publicField(this, "canvas");
      __publicField(this, "gl");
      __publicField(this, "cropCanvas");
      __publicField(this, "cropCtx");
      __publicField(this, "blitP");
      __publicField(this, "blitU");
      __publicField(this, "blurP");
      __publicField(this, "blurU");
      __publicField(this, "glassP");
      __publicField(this, "glassU");
      __publicField(this, "quadBuf");
      __publicField(this, "panelBuf");
      __publicField(this, "fboCache", /* @__PURE__ */ new Map());
      __publicField(this, "activeFBOs", null);
      __publicField(this, "bgTex", null);
      __publicField(this, "width", 0);
      __publicField(this, "height", 0);
      __publicField(this, "contextLost", false);
      __publicField(this, "_onContextLost");
      __publicField(this, "_onContextRestored");
      this.canvas = document.createElement("canvas");
      this.canvas.style.display = "none";
      document.body.appendChild(this.canvas);
      this.cropCanvas = document.createElement("canvas");
      this.cropCtx = this.cropCanvas.getContext("2d");
      const gl = this.canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        preserveDrawingBuffer: true
      });
      if (!gl) {
        throw new Error("LiquidGlass: WebGL is not supported in this browser.");
      }
      this.gl = gl;
      this._initPrograms();
      this._initBuffers();
      this._onContextLost = (e) => {
        e.preventDefault();
        this.contextLost = true;
        console.warn("LiquidGlass: WebGL context lost.");
      };
      this._onContextRestored = () => {
        console.info("LiquidGlass: WebGL context restored \u2014 reinitialising.");
        this.contextLost = false;
        this._initPrograms();
        this._initBuffers();
        for (const fboSet of this.fboCache.values()) {
          this._freeFBOSet(fboSet);
        }
        this.fboCache.clear();
        this.activeFBOs = null;
        this.bgTex = null;
      };
      this.canvas.addEventListener("webglcontextlost", this._onContextLost);
      this.canvas.addEventListener("webglcontextrestored", this._onContextRestored);
    }
    // ────────────────────────────────────────────
    // Initialisation
    // ────────────────────────────────────────────
    _initPrograms() {
      this.blitP = this._link(VS_QUAD, FS_BLIT);
      this.blitU = this._uloc(this.blitP, ["u_tex", "u_scale", "u_offset"]);
      this.blurP = this._link(VS_QUAD, FS_BLUR);
      this.blurU = this._uloc(this.blurP, ["u_tex", "u_dir"]);
      this.glassP = this._link(VS_GLASS, FS_GLASS);
      this.glassU = this._uloc(this.glassP, [
        "u_bgTex",
        "u_blurTex",
        "u_center",
        "u_size",
        "u_radius",
        "u_res",
        "u_pad",
        "u_refract",
        "u_chroma",
        "u_edgeHL",
        "u_spec",
        "u_fresnel",
        "u_distort",
        "u_alpha",
        "u_sat",
        "u_tint",
        "u_zRadius",
        "u_brightness",
        "u_shadowAlpha",
        "u_shadowSpread",
        "u_shadowOffY",
        "u_bevelMode",
        "u_wave",
        "u_time",
        "u_waveSpd",
        "u_domeZoom"
      ]);
    }
    _initBuffers() {
      const gl = this.gl;
      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      this.panelBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.panelBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    }
    // ────────────────────────────────────────────
    // Resize
    // ────────────────────────────────────────────
    resize(width, height) {
      this.width = width;
      this.height = height;
      for (const fboSet of this.fboCache.values()) {
        this._freeFBOSet(fboSet);
      }
      this.fboCache.clear();
      this.activeFBOs = null;
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    // ────────────────────────────────────────────
    // Background upload
    // ────────────────────────────────────────────
    uploadAndBlur(sourceCanvas, sourceX, sourceY, width, height, blurAmount) {
      if (this.contextLost) return;
      const gl = this.gl;
      if (!this._setActiveSize(width, height)) return;
      const W = this.width;
      const H = this.height;
      const fboSet = this.activeFBOs;
      this.cropCanvas.width = W;
      this.cropCanvas.height = H;
      this.cropCtx.clearRect(0, 0, W, H);
      this.cropCtx.drawImage(sourceCanvas, -sourceX, -sourceY);
      if (!this.bgTex) {
        this.bgTex = gl.createTexture();
      }
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.cropCanvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboSet.bg.fbo);
      gl.viewport(0, 0, W, H);
      gl.useProgram(this.blitP);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
      gl.uniform1i(this.blitU.u_tex, 0);
      gl.uniform2f(this.blitU.u_scale, 1, 1);
      gl.uniform2f(this.blitU.u_offset, 0, 0);
      this._drawQuad(this.blitP, this.quadBuf);
      const bw = fboSet.blurA.w;
      const bh = fboSet.blurA.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboSet.blurA.fbo);
      gl.viewport(0, 0, bw, bh);
      gl.bindTexture(gl.TEXTURE_2D, fboSet.bg.tex);
      this._drawQuad(this.blitP, this.quadBuf);
      if (blurAmount > 0) {
        const spread = blurAmount * 2.5;
        gl.useProgram(this.blurP);
        gl.uniform1i(this.blurU.u_tex, 0);
        for (let i = 0; i < BLUR_ITERATIONS; i++) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboSet.blurB.fbo);
          gl.viewport(0, 0, bw, bh);
          gl.bindTexture(gl.TEXTURE_2D, fboSet.blurA.tex);
          gl.uniform2f(this.blurU.u_dir, spread / bw, 0);
          this._drawQuad(this.blurP, this.quadBuf);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboSet.blurA.fbo);
          gl.bindTexture(gl.TEXTURE_2D, fboSet.blurB.tex);
          gl.uniform2f(this.blurU.u_dir, 0, spread / bh);
          this._drawQuad(this.blurP, this.quadBuf);
        }
      }
    }
    // ────────────────────────────────────────────
    // Glass panel rendering
    // ────────────────────────────────────────────
    /**
     * 渲染一块玻璃。
     *
     * centerX / centerY 传入时，纹理被视为一整张「根背景」，
     * 面板画在该坐标处 —— 这样背景只需上传一次，之后每帧只改位置，
     * 不用重新上传整张图。不传则退回旧行为（纹理即面板本身）。
     */
    renderGlassPanel(config, width, height, dpr, centerX, centerY) {
      if (this.contextLost) return;
      const gl = this.gl;
      const W = this.width;
      const H = this.height;
      const fboSet = this.activeFBOs;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.glassP);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fboSet.bg.tex);
      gl.uniform1i(this.glassU.u_bgTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fboSet.blurA.tex);
      gl.uniform1i(this.glassU.u_blurTex, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, this.canvas.height - H, W, H);
      gl.uniform2f(this.glassU.u_res, W, H);
      gl.uniform2f(
        this.glassU.u_center,
        centerX === void 0 ? W * 0.5 : centerX * dpr,
        centerY === void 0 ? H * 0.5 : centerY * dpr
      );
      gl.uniform2f(this.glassU.u_size, width * dpr, height * dpr);
      gl.uniform1f(this.glassU.u_radius, config.cornerRadius * dpr);
      gl.uniform1f(this.glassU.u_pad, SHADOW_PAD * dpr);
      gl.uniform1f(this.glassU.u_refract, config.refraction);
      gl.uniform1f(this.glassU.u_chroma, config.chromAberration);
      gl.uniform1f(this.glassU.u_edgeHL, config.edgeHighlight);
      gl.uniform1f(this.glassU.u_spec, config.specular);
      gl.uniform1f(this.glassU.u_fresnel, config.fresnel);
      gl.uniform1f(this.glassU.u_distort, config.distortion);
      gl.uniform1f(this.glassU.u_alpha, config.opacity);
      gl.uniform1f(this.glassU.u_sat, config.saturation);
      gl.uniform1f(this.glassU.u_tint, config.tintStrength);
      gl.uniform1f(this.glassU.u_zRadius, config.zRadius * dpr);
      gl.uniform1f(this.glassU.u_brightness, config.brightness);
      gl.uniform1f(this.glassU.u_shadowAlpha, config.shadowOpacity);
      gl.uniform1f(this.glassU.u_shadowSpread, config.shadowSpread * dpr);
      gl.uniform1f(this.glassU.u_shadowOffY, config.shadowOffsetY * dpr);
      gl.uniform1f(this.glassU.u_bevelMode, config.bevelMode);
      gl.uniform1f(this.glassU.u_wave, config.waterWave || 0);
      gl.uniform1f(this.glassU.u_time, (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000);
      gl.uniform1f(this.glassU.u_waveSpd, config.waterSpeed || 1);
      gl.uniform1f(this.glassU.u_domeZoom, config.domeZoom === undefined ? 0.35 : config.domeZoom);
      this._drawQuad(this.glassP, this.panelBuf);
      gl.disable(gl.BLEND);
    }
    /** 只清掉面板所在的那块，比清全屏便宜得多。 */
    clearPanel(cx, cy, w, h) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(
        Math.max(0, Math.floor(cx - w / 2)),
        Math.max(0, Math.floor(this.canvas.height - (cy + h / 2))),
        Math.ceil(w),
        Math.ceil(h)
      );
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
    }
    clear() {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, this.canvas.height - this.height, this.width, this.height);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, this.canvas.height - this.height, this.width, this.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
    }
    destroy() {
      this.canvas.removeEventListener("webglcontextlost", this._onContextLost);
      this.canvas.removeEventListener("webglcontextrestored", this._onContextRestored);
      if (!this.contextLost) {
        const gl = this.gl;
        for (const fboSet of this.fboCache.values()) {
          this._freeFBOSet(fboSet);
        }
        this.fboCache.clear();
        if (this.bgTex) gl.deleteTexture(this.bgTex);
        gl.deleteBuffer(this.quadBuf);
        gl.deleteBuffer(this.panelBuf);
        gl.deleteProgram(this.blitP);
        gl.deleteProgram(this.blurP);
        gl.deleteProgram(this.glassP);
      }
      this.canvas.remove();
    }
    // ────────────────────────────────────────────
    // FBO management
    // ────────────────────────────────────────────
    _setActiveSize(w, h) {
      if (w <= 0 || h <= 0) return false;
      this.width = w;
      this.height = h;
      if (this.canvas.width < w || this.canvas.height < h) {
        this.canvas.width = Math.max(this.canvas.width, w);
        this.canvas.height = Math.max(this.canvas.height, h);
      }
      const key = `${w}x${h}`;
      let fboSet = this.fboCache.get(key);
      if (!fboSet) {
        fboSet = {
          bg: this._makeFBO(w, h),
          blurA: this._makeFBO(w, h),
          blurB: this._makeFBO(w, h)
        };
        this.fboCache.set(key, fboSet);
      }
      this.activeFBOs = fboSet;
      return true;
    }
    _makeFBO(w, h) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex, w, h };
    }
    _freeFBO(fboObj) {
      if (!fboObj) return;
      const gl = this.gl;
      gl.deleteFramebuffer(fboObj.fbo);
      gl.deleteTexture(fboObj.tex);
    }
    _freeFBOSet(fboSet) {
      this._freeFBO(fboSet.bg);
      this._freeFBO(fboSet.blurA);
      this._freeFBO(fboSet.blurB);
    }
    // ────────────────────────────────────────────
    // Shader helpers
    // ────────────────────────────────────────────
    _compile(src, type) {
      const gl = this.gl;
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error("LiquidGlass shader compile error:", gl.getShaderInfoLog(s), src);
        return null;
      }
      return s;
    }
    _link(vsSrc, fsSrc) {
      const gl = this.gl;
      const p = gl.createProgram();
      gl.attachShader(p, this._compile(vsSrc, gl.VERTEX_SHADER));
      gl.attachShader(p, this._compile(fsSrc, gl.FRAGMENT_SHADER));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error("LiquidGlass program link error:", gl.getProgramInfoLog(p));
      }
      return p;
    }
    _uloc(prog, names) {
      const gl = this.gl;
      const u = {};
      for (const n of names) {
        u[n] = gl.getUniformLocation(prog, n);
      }
      return u;
    }
    _drawQuad(prog, buf) {
      const gl = this.gl;
      const loc = gl.getAttribLocation(prog, "a_pos");
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };

  // node_modules/html-to-image/es/index.js
  var es_exports = {};
  __export(es_exports, {
    getFontEmbedCSS: () => getFontEmbedCSS,
    toBlob: () => toBlob,
    toCanvas: () => toCanvas,
    toJpeg: () => toJpeg,
    toPixelData: () => toPixelData,
    toPng: () => toPng,
    toSvg: () => toSvg
  });

  // node_modules/html-to-image/es/util.js
  function resolveUrl(url, baseUrl) {
    if (url.match(/^[a-z]+:\/\//i)) {
      return url;
    }
    if (url.match(/^\/\//)) {
      return window.location.protocol + url;
    }
    if (url.match(/^[a-z]+:/i)) {
      return url;
    }
    const doc = document.implementation.createHTMLDocument();
    const base = doc.createElement("base");
    const a = doc.createElement("a");
    doc.head.appendChild(base);
    doc.body.appendChild(a);
    if (baseUrl) {
      base.href = baseUrl;
    }
    a.href = url;
    return a.href;
  }
  var uuid = /* @__PURE__ */ (() => {
    let counter = 0;
    const random = () => (
      // eslint-disable-next-line no-bitwise
      `0000${(Math.random() * 36 ** 4 << 0).toString(36)}`.slice(-4)
    );
    return () => {
      counter += 1;
      return `u${random()}${counter}`;
    };
  })();
  function toArray(arrayLike) {
    const arr = [];
    for (let i = 0, l = arrayLike.length; i < l; i++) {
      arr.push(arrayLike[i]);
    }
    return arr;
  }
  var styleProps = null;
  function getStyleProperties(options = {}) {
    if (styleProps) {
      return styleProps;
    }
    if (options.includeStyleProperties) {
      styleProps = options.includeStyleProperties;
      return styleProps;
    }
    styleProps = toArray(window.getComputedStyle(document.documentElement));
    return styleProps;
  }
  function px(node, styleProperty) {
    const win = node.ownerDocument.defaultView || window;
    const val = win.getComputedStyle(node).getPropertyValue(styleProperty);
    return val ? parseFloat(val.replace("px", "")) : 0;
  }
  function getNodeWidth(node) {
    const leftBorder = px(node, "border-left-width");
    const rightBorder = px(node, "border-right-width");
    return node.clientWidth + leftBorder + rightBorder;
  }
  function getNodeHeight(node) {
    const topBorder = px(node, "border-top-width");
    const bottomBorder = px(node, "border-bottom-width");
    return node.clientHeight + topBorder + bottomBorder;
  }
  function getImageSize(targetNode, options = {}) {
    const width = options.width || getNodeWidth(targetNode);
    const height = options.height || getNodeHeight(targetNode);
    return { width, height };
  }
  function getPixelRatio() {
    let ratio;
    let FINAL_PROCESS;
    try {
      FINAL_PROCESS = process;
    } catch (e) {
    }
    const val = FINAL_PROCESS && FINAL_PROCESS.env ? FINAL_PROCESS.env.devicePixelRatio : null;
    if (val) {
      ratio = parseInt(val, 10);
      if (Number.isNaN(ratio)) {
        ratio = 1;
      }
    }
    return ratio || window.devicePixelRatio || 1;
  }
  var canvasDimensionLimit = 16384;
  function checkCanvasDimensions(canvas) {
    if (canvas.width > canvasDimensionLimit || canvas.height > canvasDimensionLimit) {
      if (canvas.width > canvasDimensionLimit && canvas.height > canvasDimensionLimit) {
        if (canvas.width > canvas.height) {
          canvas.height *= canvasDimensionLimit / canvas.width;
          canvas.width = canvasDimensionLimit;
        } else {
          canvas.width *= canvasDimensionLimit / canvas.height;
          canvas.height = canvasDimensionLimit;
        }
      } else if (canvas.width > canvasDimensionLimit) {
        canvas.height *= canvasDimensionLimit / canvas.width;
        canvas.width = canvasDimensionLimit;
      } else {
        canvas.width *= canvasDimensionLimit / canvas.height;
        canvas.height = canvasDimensionLimit;
      }
    }
  }
  function canvasToBlob(canvas, options = {}) {
    if (canvas.toBlob) {
      return new Promise((resolve) => {
        canvas.toBlob(resolve, options.type ? options.type : "image/png", options.quality ? options.quality : 1);
      });
    }
    return new Promise((resolve) => {
      const binaryString = window.atob(canvas.toDataURL(options.type ? options.type : void 0, options.quality ? options.quality : void 0).split(",")[1]);
      const len = binaryString.length;
      const binaryArray = new Uint8Array(len);
      for (let i = 0; i < len; i += 1) {
        binaryArray[i] = binaryString.charCodeAt(i);
      }
      resolve(new Blob([binaryArray], {
        type: options.type ? options.type : "image/png"
      }));
    });
  }
  function createImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        img.decode().then(() => {
          requestAnimationFrame(() => resolve(img));
        });
      };
      img.onerror = reject;
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = url;
    });
  }
  async function svgToDataURL(svg) {
    return Promise.resolve().then(() => new XMLSerializer().serializeToString(svg)).then(encodeURIComponent).then((html) => `data:image/svg+xml;charset=utf-8,${html}`);
  }
  async function nodeToDataURL(node, width, height) {
    const xmlns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(xmlns, "svg");
    const foreignObject = document.createElementNS(xmlns, "foreignObject");
    svg.setAttribute("width", `${width}`);
    svg.setAttribute("height", `${height}`);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    foreignObject.setAttribute("width", "100%");
    foreignObject.setAttribute("height", "100%");
    foreignObject.setAttribute("x", "0");
    foreignObject.setAttribute("y", "0");
    foreignObject.setAttribute("externalResourcesRequired", "true");
    svg.appendChild(foreignObject);
    foreignObject.appendChild(node);
    return svgToDataURL(svg);
  }
  var isInstanceOfElement = (node, instance) => {
    if (node instanceof instance)
      return true;
    const nodePrototype = Object.getPrototypeOf(node);
    if (nodePrototype === null)
      return false;
    return nodePrototype.constructor.name === instance.name || isInstanceOfElement(nodePrototype, instance);
  };

  // node_modules/html-to-image/es/clone-pseudos.js
  function formatCSSText(style) {
    const content = style.getPropertyValue("content");
    return `${style.cssText} content: '${content.replace(/'|"/g, "")}';`;
  }
  function formatCSSProperties(style, options) {
    return getStyleProperties(options).map((name) => {
      const value = style.getPropertyValue(name);
      const priority = style.getPropertyPriority(name);
      return `${name}: ${value}${priority ? " !important" : ""};`;
    }).join(" ");
  }
  function getPseudoElementStyle(className, pseudo, style, options) {
    const selector = `.${className}:${pseudo}`;
    const cssText = style.cssText ? formatCSSText(style) : formatCSSProperties(style, options);
    return document.createTextNode(`${selector}{${cssText}}`);
  }
  function clonePseudoElement(nativeNode, clonedNode, pseudo, options) {
    const style = window.getComputedStyle(nativeNode, pseudo);
    const content = style.getPropertyValue("content");
    if (content === "" || content === "none") {
      return;
    }
    const className = uuid();
    try {
      clonedNode.className = `${clonedNode.className} ${className}`;
    } catch (err) {
      return;
    }
    const styleElement = document.createElement("style");
    styleElement.appendChild(getPseudoElementStyle(className, pseudo, style, options));
    clonedNode.appendChild(styleElement);
  }
  function clonePseudoElements(nativeNode, clonedNode, options) {
    clonePseudoElement(nativeNode, clonedNode, ":before", options);
    clonePseudoElement(nativeNode, clonedNode, ":after", options);
  }

  // node_modules/html-to-image/es/mimes.js
  var WOFF = "application/font-woff";
  var JPEG = "image/jpeg";
  var mimes = {
    woff: WOFF,
    woff2: WOFF,
    ttf: "application/font-truetype",
    eot: "application/vnd.ms-fontobject",
    png: "image/png",
    jpg: JPEG,
    jpeg: JPEG,
    gif: "image/gif",
    tiff: "image/tiff",
    svg: "image/svg+xml",
    webp: "image/webp"
  };
  function getExtension(url) {
    const match = /\.([^./]*?)$/g.exec(url);
    return match ? match[1] : "";
  }
  function getMimeType(url) {
    const extension = getExtension(url).toLowerCase();
    return mimes[extension] || "";
  }

  // node_modules/html-to-image/es/dataurl.js
  function getContentFromDataUrl(dataURL) {
    return dataURL.split(/,/)[1];
  }
  function isDataUrl(url) {
    return url.search(/^(data:)/) !== -1;
  }
  function makeDataUrl(content, mimeType) {
    return `data:${mimeType};base64,${content}`;
  }
  async function fetchAsDataURL(url, init, process2) {
    const res = await fetch(url, init);
    if (res.status === 404) {
      throw new Error(`Resource "${res.url}" not found`);
    }
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onloadend = () => {
        try {
          resolve(process2({ res, result: reader.result }));
        } catch (error) {
          reject(error);
        }
      };
      reader.readAsDataURL(blob);
    });
  }
  var cache = {};
  function getCacheKey(url, contentType, includeQueryParams) {
    let key = url.replace(/\?.*/, "");
    if (includeQueryParams) {
      key = url;
    }
    if (/ttf|otf|eot|woff2?/i.test(key)) {
      key = key.replace(/.*\//, "");
    }
    return contentType ? `[${contentType}]${key}` : key;
  }
  async function resourceToDataURL(resourceUrl, contentType, options) {
    const cacheKey = getCacheKey(resourceUrl, contentType, options.includeQueryParams);
    if (cache[cacheKey] != null) {
      return cache[cacheKey];
    }
    if (options.cacheBust) {
      resourceUrl += (/\?/.test(resourceUrl) ? "&" : "?") + (/* @__PURE__ */ new Date()).getTime();
    }
    let dataURL;
    try {
      const content = await fetchAsDataURL(resourceUrl, options.fetchRequestInit, ({ res, result }) => {
        if (!contentType) {
          contentType = res.headers.get("Content-Type") || "";
        }
        return getContentFromDataUrl(result);
      });
      dataURL = makeDataUrl(content, contentType);
    } catch (error) {
      dataURL = options.imagePlaceholder || "";
      let msg = `Failed to fetch resource: ${resourceUrl}`;
      if (error) {
        msg = typeof error === "string" ? error : error.message;
      }
      if (msg) {
        console.warn(msg);
      }
    }
    cache[cacheKey] = dataURL;
    return dataURL;
  }

  // node_modules/html-to-image/es/clone-node.js
  async function cloneCanvasElement(canvas) {
    const dataURL = canvas.toDataURL();
    if (dataURL === "data:,") {
      return canvas.cloneNode(false);
    }
    return createImage(dataURL);
  }
  async function cloneVideoElement(video, options) {
    if (video.currentSrc) {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      canvas.width = video.clientWidth;
      canvas.height = video.clientHeight;
      ctx === null || ctx === void 0 ? void 0 : ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataURL2 = canvas.toDataURL();
      return createImage(dataURL2);
    }
    const poster = video.poster;
    const contentType = getMimeType(poster);
    const dataURL = await resourceToDataURL(poster, contentType, options);
    return createImage(dataURL);
  }
  async function cloneIFrameElement(iframe, options) {
    var _a;
    try {
      if ((_a = iframe === null || iframe === void 0 ? void 0 : iframe.contentDocument) === null || _a === void 0 ? void 0 : _a.body) {
        return await cloneNode(iframe.contentDocument.body, options, true);
      }
    } catch (_b) {
    }
    return iframe.cloneNode(false);
  }
  async function cloneSingleNode(node, options) {
    if (isInstanceOfElement(node, HTMLCanvasElement)) {
      return cloneCanvasElement(node);
    }
    if (isInstanceOfElement(node, HTMLVideoElement)) {
      return cloneVideoElement(node, options);
    }
    if (isInstanceOfElement(node, HTMLIFrameElement)) {
      return cloneIFrameElement(node, options);
    }
    return node.cloneNode(isSVGElement(node));
  }
  var isSlotElement = (node) => node.tagName != null && node.tagName.toUpperCase() === "SLOT";
  var isSVGElement = (node) => node.tagName != null && node.tagName.toUpperCase() === "SVG";
  async function cloneChildren(nativeNode, clonedNode, options) {
    var _a, _b;
    if (isSVGElement(clonedNode)) {
      return clonedNode;
    }
    let children = [];
    if (isSlotElement(nativeNode) && nativeNode.assignedNodes) {
      children = toArray(nativeNode.assignedNodes());
    } else if (isInstanceOfElement(nativeNode, HTMLIFrameElement) && ((_a = nativeNode.contentDocument) === null || _a === void 0 ? void 0 : _a.body)) {
      children = toArray(nativeNode.contentDocument.body.childNodes);
    } else {
      children = toArray(((_b = nativeNode.shadowRoot) !== null && _b !== void 0 ? _b : nativeNode).childNodes);
    }
    if (children.length === 0 || isInstanceOfElement(nativeNode, HTMLVideoElement)) {
      return clonedNode;
    }
    await children.reduce((deferred, child) => deferred.then(() => cloneNode(child, options)).then((clonedChild) => {
      if (clonedChild) {
        clonedNode.appendChild(clonedChild);
      }
    }), Promise.resolve());
    return clonedNode;
  }
  function cloneCSSStyle(nativeNode, clonedNode, options) {
    const targetStyle = clonedNode.style;
    if (!targetStyle) {
      return;
    }
    const sourceStyle = window.getComputedStyle(nativeNode);
    if (sourceStyle.cssText) {
      targetStyle.cssText = sourceStyle.cssText;
      targetStyle.transformOrigin = sourceStyle.transformOrigin;
    } else {
      getStyleProperties(options).forEach((name) => {
        let value = sourceStyle.getPropertyValue(name);
        if (name === "font-size" && value.endsWith("px")) {
          const reducedFont = Math.floor(parseFloat(value.substring(0, value.length - 2))) - 0.1;
          value = `${reducedFont}px`;
        }
        if (isInstanceOfElement(nativeNode, HTMLIFrameElement) && name === "display" && value === "inline") {
          value = "block";
        }
        if (name === "d" && clonedNode.getAttribute("d")) {
          value = `path(${clonedNode.getAttribute("d")})`;
        }
        targetStyle.setProperty(name, value, sourceStyle.getPropertyPriority(name));
      });
    }
  }
  function cloneInputValue(nativeNode, clonedNode) {
    if (isInstanceOfElement(nativeNode, HTMLTextAreaElement)) {
      clonedNode.innerHTML = nativeNode.value;
    }
    if (isInstanceOfElement(nativeNode, HTMLInputElement)) {
      clonedNode.setAttribute("value", nativeNode.value);
    }
  }
  function cloneSelectValue(nativeNode, clonedNode) {
    if (isInstanceOfElement(nativeNode, HTMLSelectElement)) {
      const clonedSelect = clonedNode;
      const selectedOption = Array.from(clonedSelect.children).find((child) => nativeNode.value === child.getAttribute("value"));
      if (selectedOption) {
        selectedOption.setAttribute("selected", "");
      }
    }
  }
  function decorate(nativeNode, clonedNode, options) {
    if (isInstanceOfElement(clonedNode, Element)) {
      cloneCSSStyle(nativeNode, clonedNode, options);
      clonePseudoElements(nativeNode, clonedNode, options);
      cloneInputValue(nativeNode, clonedNode);
      cloneSelectValue(nativeNode, clonedNode);
    }
    return clonedNode;
  }
  async function ensureSVGSymbols(clone, options) {
    const uses = clone.querySelectorAll ? clone.querySelectorAll("use") : [];
    if (uses.length === 0) {
      return clone;
    }
    const processedDefs = {};
    for (let i = 0; i < uses.length; i++) {
      const use = uses[i];
      const id = use.getAttribute("xlink:href");
      if (id) {
        const exist = clone.querySelector(id);
        const definition = document.querySelector(id);
        if (!exist && definition && !processedDefs[id]) {
          processedDefs[id] = await cloneNode(definition, options, true);
        }
      }
    }
    const nodes = Object.values(processedDefs);
    if (nodes.length) {
      const ns = "http://www.w3.org/1999/xhtml";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("xmlns", ns);
      svg.style.position = "absolute";
      svg.style.width = "0";
      svg.style.height = "0";
      svg.style.overflow = "hidden";
      svg.style.display = "none";
      const defs = document.createElementNS(ns, "defs");
      svg.appendChild(defs);
      for (let i = 0; i < nodes.length; i++) {
        defs.appendChild(nodes[i]);
      }
      clone.appendChild(svg);
    }
    return clone;
  }
  async function cloneNode(node, options, isRoot) {
    if (!isRoot && options.filter && !options.filter(node)) {
      return null;
    }
    return Promise.resolve(node).then((clonedNode) => cloneSingleNode(clonedNode, options)).then((clonedNode) => cloneChildren(node, clonedNode, options)).then((clonedNode) => decorate(node, clonedNode, options)).then((clonedNode) => ensureSVGSymbols(clonedNode, options));
  }

  // node_modules/html-to-image/es/embed-resources.js
  var URL_REGEX = /url\((['"]?)([^'"]+?)\1\)/g;
  var URL_WITH_FORMAT_REGEX = /url\([^)]+\)\s*format\((["']?)([^"']+)\1\)/g;
  var FONT_SRC_REGEX = /src:\s*(?:url\([^)]+\)\s*format\([^)]+\)[,;]\s*)+/g;
  function toRegex(url) {
    const escaped = url.replace(/([.*+?^${}()|\[\]\/\\])/g, "\\$1");
    return new RegExp(`(url\\(['"]?)(${escaped})(['"]?\\))`, "g");
  }
  function parseURLs(cssText) {
    const urls = [];
    cssText.replace(URL_REGEX, (raw, quotation, url) => {
      urls.push(url);
      return raw;
    });
    return urls.filter((url) => !isDataUrl(url));
  }
  async function embed(cssText, resourceURL, baseURL, options, getContentFromUrl) {
    try {
      const resolvedURL = baseURL ? resolveUrl(resourceURL, baseURL) : resourceURL;
      const contentType = getMimeType(resourceURL);
      let dataURL;
      if (getContentFromUrl) {
        const content = await getContentFromUrl(resolvedURL);
        dataURL = makeDataUrl(content, contentType);
      } else {
        dataURL = await resourceToDataURL(resolvedURL, contentType, options);
      }
      return cssText.replace(toRegex(resourceURL), `$1${dataURL}$3`);
    } catch (error) {
    }
    return cssText;
  }
  function filterPreferredFontFormat(str, { preferredFontFormat }) {
    return !preferredFontFormat ? str : str.replace(FONT_SRC_REGEX, (match) => {
      while (true) {
        const [src, , format] = URL_WITH_FORMAT_REGEX.exec(match) || [];
        if (!format) {
          return "";
        }
        if (format === preferredFontFormat) {
          return `src: ${src};`;
        }
      }
    });
  }
  function shouldEmbed(url) {
    return url.search(URL_REGEX) !== -1;
  }
  async function embedResources(cssText, baseUrl, options) {
    if (!shouldEmbed(cssText)) {
      return cssText;
    }
    const filteredCSSText = filterPreferredFontFormat(cssText, options);
    const urls = parseURLs(filteredCSSText);
    return urls.reduce((deferred, url) => deferred.then((css) => embed(css, url, baseUrl, options)), Promise.resolve(filteredCSSText));
  }

  // node_modules/html-to-image/es/embed-images.js
  async function embedProp(propName, node, options) {
    var _a;
    const propValue = (_a = node.style) === null || _a === void 0 ? void 0 : _a.getPropertyValue(propName);
    if (propValue) {
      const cssString = await embedResources(propValue, null, options);
      node.style.setProperty(propName, cssString, node.style.getPropertyPriority(propName));
      return true;
    }
    return false;
  }
  async function embedBackground(clonedNode, options) {
    ;
    await embedProp("background", clonedNode, options) || await embedProp("background-image", clonedNode, options);
    await embedProp("mask", clonedNode, options) || await embedProp("-webkit-mask", clonedNode, options) || await embedProp("mask-image", clonedNode, options) || await embedProp("-webkit-mask-image", clonedNode, options);
  }
  async function embedImageNode(clonedNode, options) {
    const isImageElement = isInstanceOfElement(clonedNode, HTMLImageElement);
    if (!(isImageElement && !isDataUrl(clonedNode.src)) && !(isInstanceOfElement(clonedNode, SVGImageElement) && !isDataUrl(clonedNode.href.baseVal))) {
      return;
    }
    const url = isImageElement ? clonedNode.src : clonedNode.href.baseVal;
    const dataURL = await resourceToDataURL(url, getMimeType(url), options);
    await new Promise((resolve, reject) => {
      clonedNode.onload = resolve;
      clonedNode.onerror = options.onImageErrorHandler ? (...attributes) => {
        try {
          resolve(options.onImageErrorHandler(...attributes));
        } catch (error) {
          reject(error);
        }
      } : reject;
      const image = clonedNode;
      if (image.decode) {
        image.decode = resolve;
      }
      if (image.loading === "lazy") {
        image.loading = "eager";
      }
      if (isImageElement) {
        clonedNode.srcset = "";
        clonedNode.src = dataURL;
      } else {
        clonedNode.href.baseVal = dataURL;
      }
    });
  }
  async function embedChildren(clonedNode, options) {
    const children = toArray(clonedNode.childNodes);
    const deferreds = children.map((child) => embedImages(child, options));
    await Promise.all(deferreds).then(() => clonedNode);
  }
  async function embedImages(clonedNode, options) {
    if (isInstanceOfElement(clonedNode, Element)) {
      await embedBackground(clonedNode, options);
      await embedImageNode(clonedNode, options);
      await embedChildren(clonedNode, options);
    }
  }

  // node_modules/html-to-image/es/apply-style.js
  function applyStyle(node, options) {
    const { style } = node;
    if (options.backgroundColor) {
      style.backgroundColor = options.backgroundColor;
    }
    if (options.width) {
      style.width = `${options.width}px`;
    }
    if (options.height) {
      style.height = `${options.height}px`;
    }
    const manual = options.style;
    if (manual != null) {
      Object.keys(manual).forEach((key) => {
        style[key] = manual[key];
      });
    }
    return node;
  }

  // node_modules/html-to-image/es/embed-webfonts.js
  var cssFetchCache = {};
  async function fetchCSS(url) {
    let cache2 = cssFetchCache[url];
    if (cache2 != null) {
      return cache2;
    }
    const res = await fetch(url);
    const cssText = await res.text();
    cache2 = { url, cssText };
    cssFetchCache[url] = cache2;
    return cache2;
  }
  async function embedFonts(data, options) {
    let cssText = data.cssText;
    const regexUrl = /url\(["']?([^"')]+)["']?\)/g;
    const fontLocs = cssText.match(/url\([^)]+\)/g) || [];
    const loadFonts = fontLocs.map(async (loc) => {
      let url = loc.replace(regexUrl, "$1");
      if (!url.startsWith("https://")) {
        url = new URL(url, data.url).href;
      }
      return fetchAsDataURL(url, options.fetchRequestInit, ({ result }) => {
        cssText = cssText.replace(loc, `url(${result})`);
        return [loc, result];
      });
    });
    return Promise.all(loadFonts).then(() => cssText);
  }
  function parseCSS(source) {
    if (source == null) {
      return [];
    }
    const result = [];
    const commentsRegex = /(\/\*[\s\S]*?\*\/)/gi;
    let cssText = source.replace(commentsRegex, "");
    const keyframesRegex = new RegExp("((@.*?keyframes [\\s\\S]*?){([\\s\\S]*?}\\s*?)})", "gi");
    while (true) {
      const matches = keyframesRegex.exec(cssText);
      if (matches === null) {
        break;
      }
      result.push(matches[0]);
    }
    cssText = cssText.replace(keyframesRegex, "");
    const importRegex = /@import[\s\S]*?url\([^)]*\)[\s\S]*?;/gi;
    const combinedCSSRegex = "((\\s*?(?:\\/\\*[\\s\\S]*?\\*\\/)?\\s*?@media[\\s\\S]*?){([\\s\\S]*?)}\\s*?})|(([\\s\\S]*?){([\\s\\S]*?)})";
    const unifiedRegex = new RegExp(combinedCSSRegex, "gi");
    while (true) {
      let matches = importRegex.exec(cssText);
      if (matches === null) {
        matches = unifiedRegex.exec(cssText);
        if (matches === null) {
          break;
        } else {
          importRegex.lastIndex = unifiedRegex.lastIndex;
        }
      } else {
        unifiedRegex.lastIndex = importRegex.lastIndex;
      }
      result.push(matches[0]);
    }
    return result;
  }
  async function getCSSRules(styleSheets, options) {
    const ret = [];
    const deferreds = [];
    styleSheets.forEach((sheet) => {
      if ("cssRules" in sheet) {
        try {
          toArray(sheet.cssRules || []).forEach((item, index) => {
            if (item.type === CSSRule.IMPORT_RULE) {
              let importIndex = index + 1;
              const url = item.href;
              const deferred = fetchCSS(url).then((metadata) => embedFonts(metadata, options)).then((cssText) => parseCSS(cssText).forEach((rule) => {
                try {
                  sheet.insertRule(rule, rule.startsWith("@import") ? importIndex += 1 : sheet.cssRules.length);
                } catch (error) {
                  console.error("Error inserting rule from remote css", {
                    rule,
                    error
                  });
                }
              })).catch((e) => {
                console.error("Error loading remote css", e.toString());
              });
              deferreds.push(deferred);
            }
          });
        } catch (e) {
          const inline = styleSheets.find((a) => a.href == null) || document.styleSheets[0];
          if (sheet.href != null) {
            deferreds.push(fetchCSS(sheet.href).then((metadata) => embedFonts(metadata, options)).then((cssText) => parseCSS(cssText).forEach((rule) => {
              inline.insertRule(rule, inline.cssRules.length);
            })).catch((err) => {
              console.error("Error loading remote stylesheet", err);
            }));
          }
          console.error("Error inlining remote css file", e);
        }
      }
    });
    return Promise.all(deferreds).then(() => {
      styleSheets.forEach((sheet) => {
        if ("cssRules" in sheet) {
          try {
            toArray(sheet.cssRules || []).forEach((item) => {
              ret.push(item);
            });
          } catch (e) {
            console.error(`Error while reading CSS rules from ${sheet.href}`, e);
          }
        }
      });
      return ret;
    });
  }
  function getWebFontRules(cssRules) {
    return cssRules.filter((rule) => rule.type === CSSRule.FONT_FACE_RULE).filter((rule) => shouldEmbed(rule.style.getPropertyValue("src")));
  }
  async function parseWebFontRules(node, options) {
    if (node.ownerDocument == null) {
      throw new Error("Provided element is not within a Document");
    }
    const styleSheets = toArray(node.ownerDocument.styleSheets);
    const cssRules = await getCSSRules(styleSheets, options);
    return getWebFontRules(cssRules);
  }
  function normalizeFontFamily(font) {
    return font.trim().replace(/["']/g, "");
  }
  function getUsedFonts(node) {
    const fonts = /* @__PURE__ */ new Set();
    function traverse(node2) {
      const fontFamily = node2.style.fontFamily || getComputedStyle(node2).fontFamily;
      fontFamily.split(",").forEach((font) => {
        fonts.add(normalizeFontFamily(font));
      });
      Array.from(node2.children).forEach((child) => {
        if (child instanceof HTMLElement) {
          traverse(child);
        }
      });
    }
    traverse(node);
    return fonts;
  }
  async function getWebFontCSS(node, options) {
    const rules = await parseWebFontRules(node, options);
    const usedFonts = getUsedFonts(node);
    const cssTexts = await Promise.all(rules.filter((rule) => usedFonts.has(normalizeFontFamily(rule.style.fontFamily))).map((rule) => {
      const baseUrl = rule.parentStyleSheet ? rule.parentStyleSheet.href : null;
      return embedResources(rule.cssText, baseUrl, options);
    }));
    return cssTexts.join("\n");
  }
  async function embedWebFonts(clonedNode, options) {
    const cssText = options.fontEmbedCSS != null ? options.fontEmbedCSS : options.skipFonts ? null : await getWebFontCSS(clonedNode, options);
    if (cssText) {
      const styleNode = document.createElement("style");
      const sytleContent = document.createTextNode(cssText);
      styleNode.appendChild(sytleContent);
      if (clonedNode.firstChild) {
        clonedNode.insertBefore(styleNode, clonedNode.firstChild);
      } else {
        clonedNode.appendChild(styleNode);
      }
    }
  }

  // node_modules/html-to-image/es/index.js
  async function toSvg(node, options = {}) {
    const { width, height } = getImageSize(node, options);
    const clonedNode = await cloneNode(node, options, true);
    await embedWebFonts(clonedNode, options);
    await embedImages(clonedNode, options);
    applyStyle(clonedNode, options);
    const datauri = await nodeToDataURL(clonedNode, width, height);
    return datauri;
  }
  async function toCanvas(node, options = {}) {
    const { width, height } = getImageSize(node, options);
    const svg = await toSvg(node, options);
    const img = await createImage(svg);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const ratio = options.pixelRatio || getPixelRatio();
    const canvasWidth = options.canvasWidth || width;
    const canvasHeight = options.canvasHeight || height;
    canvas.width = canvasWidth * ratio;
    canvas.height = canvasHeight * ratio;
    if (!options.skipAutoScale) {
      checkCanvasDimensions(canvas);
    }
    canvas.style.width = `${canvasWidth}`;
    canvas.style.height = `${canvasHeight}`;
    if (options.backgroundColor) {
      context.fillStyle = options.backgroundColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  async function toPixelData(node, options = {}) {
    const { width, height } = getImageSize(node, options);
    const canvas = await toCanvas(node, options);
    const ctx = canvas.getContext("2d");
    return ctx.getImageData(0, 0, width, height).data;
  }
  async function toPng(node, options = {}) {
    const canvas = await toCanvas(node, options);
    return canvas.toDataURL();
  }
  async function toJpeg(node, options = {}) {
    const canvas = await toCanvas(node, options);
    return canvas.toDataURL("image/jpeg", options.quality || 1);
  }
  async function toBlob(node, options = {}) {
    const canvas = await toCanvas(node, options);
    const blob = await canvasToBlob(canvas);
    return blob;
  }
  async function getFontEmbedCSS(node, options = {}) {
    return getWebFontCSS(node, options);
  }

  // gsrc-entry.ts
  globalThis.TavGlass = { GlassRenderer, DEFAULTS, H2I: es_exports };
})();


(function () {
  'use strict';
  var LOG = '[玻璃]';
  /* ── 自适应：手机/低端机自动降档 ── */
  var UA = navigator.userAgent || '';
  var IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(UA);
  var LOW_END = IS_MOBILE || (navigator.hardwareConcurrency || 8) <= 4;
  var DPR = window.devicePixelRatio || 1;

  var FPS = LOW_END ? 20 : 30;          // 卡片帧率（60 太奢侈，30 肉眼够看）
  var COMP_FPS = LOW_END ? 2 : 6;       // 组件帧率

  /* 哪些块要做玻璃：角色页/用户页的折叠栏 + 底部 Tab 条 + 社交页那 14 个折叠块。
     社交页用的是 .tav-role-sc，漏了它就只剩静态半透明。 */
  var SEL_ALL = '.tav-role-animal,.tav-role-priv,.tav-role-cloth,.tav-role-skill,' +
                '.tav-role-bag,.tav-role-aed,.tav-role-tabs,.tav-role-sc,' +
                /* 折叠栏拆成两块画：标题条和内容体各自一块玻璃，互不牵连。 */
                '.tav-role-clothh,.tav-role-clothb,.tav-role-privh,.tav-role-privb,' +
                '.tav-role-bagh,.tav-role-bagb,.tav-role-skillh,.tav-role-skillb,' +
                '.tav-role-animalh,.tav-role-animalb,.tav-role-aedh,.tav-role-aedb,' +
                /* 底部三个页签 + 左右切换箭头。只有金属皮肤画（见 renderComponent 里两道守卫）。 */
                '.tav-role-tab,.tav-role-nav';
  var COMP_SEL = SEL_ALL;
  var FRAME = 1000 / FPS;
  var compLastRun = 0;

  /* 滚动期间只让卡片跑；停下 220ms 后组件再重算一次。
     组件最多 20 块，每帧都算会把手感拖垮。 */
  var scrolling = false, scrollTimer = null;
  /* 画面脏标记：只有真正变化时才重画。
     壁纸不动，卡片静止时背后的壁纸也没变，重画同一个东西纯属浪费。 */
  var dirty = true;
    var btnHoldUntil = 0;   /* 按钮动效的保持渲染窗口 */
  function markDirty() { dirty = true; }

  /* 用"滚动位置有没有变"来判断是否在滚动，比依赖 scroll 事件可靠。
     事件偶尔会迟到或合并，靠它判断会误判成静止，导致跳帧。 */
  /* 酒馆的聊天记录是在内部容器里滚的，页面的 scrollTop 永远是 0，
     盯着它判断永远得到"没在滚"。所以改成看卡片自己有没有移动。 */
  var stillFrames = 0;
  function detectScrolling(list) {
    var moved = false;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c.card || !c.card.isConnected) continue;
      var top = c.card.getBoundingClientRect().top;
      if (c.lastTop !== undefined && Math.abs(top - c.lastTop) > 0.5) moved = true;
      c.lastTop = top;
    }
    if (moved) stillFrames = 0; else stillFrames++;
    return moved;
  }
  window.addEventListener('scroll', function () {
    scrolling = true;
    dirty = true;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      scrolling = false;
      compLastRun = 0;
      dirty = true;
    }, 200);
  }, { passive: true, capture: true });
  window.addEventListener('resize', function () { dirty = true; markDirty(); }, { passive: true });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) dirty = true; });

  /* 运行时自适应（保守）：
     - 启动后 6 秒内不采样，避开初始化开销
     - 只有连续掉帧很久才降频，而且只降帧率、绝不自动关闭
     - 用户可用 window.TG.quality('high'|'mid'|'low'|'off') 手动切 */
  var perfSamples = [], perfLevel = 0, bootAt = Date.now();

  function perfTick(dt) {
    if (Date.now() - bootAt < 6000) return;      // 启动期不采样
    if (perfLevel >= 2) return;                  // 已经最低档就不再自动降
    perfSamples.push(dt);
    if (perfSamples.length < 45) return;         // 攒够 45 帧再判断
    var avg = perfSamples.reduce(function (a, b) { return a + b; }, 0) / perfSamples.length;
    perfSamples.length = 0;
    if (avg > 120 && perfLevel === 0) {          // 平均每帧 120ms 才降
      perfLevel = 1;
      COMP_FPS = 2;
      say('有点吃力，已自动降低组件帧率（效果保留）', false, 3000);
    } else if (avg > 150 && perfLevel === 1) {
      perfLevel = 2;
      COMP_FPS = 1;
      say('继续吃力，组件已降到最低帧率（效果保留）', false, 3000);
    }
  }

  /* 手动切档：控制台执行 TG.quality('off') 可彻底关掉，'high' 恢复 */
  window.TG = {
    quality: function (lv) {
      if (lv === 'off') { COMP_SEL = ''; stripComponentCanvases(); say('已关闭组件玻璃', false, 3000); }
      else if (lv === 'low') { perfLevel = 2; COMP_FPS = 1; say('低画质', false, 2000); }
      else if (lv === 'mid') { perfLevel = 1; COMP_FPS = 4; say('中画质', false, 2000); }
      else { perfLevel = 0; COMP_FPS = LOW_END ? 4 : 10; COMP_SEL = SEL_ALL; say('高画质', false, 2000); }
      bootAt = Date.now();
    },
    fps: function () { return '卡片 ' + FPS + 'fps / 组件 ' + COMP_FPS + 'fps / 档位 ' + perfLevel; }
  };

  /* 调试横幅已关闭：只在控制台留日志，界面上不显示任何东西 */
  function bar() {}
    function say(txt) {
    try { console.log('[液态玻璃] ' + txt); } catch (e) {}
  }


  /* ── 壁纸 ── */
  var wallImg = null, wallUrl = '';

  /* 当前壁纸 URL（换背景后这里会变，必须每次重新问） */
  function currentWallUrl() {
    var el = document.getElementById('bg1') || document.getElementById('bg2');
    if (!el) return '';
    var bi = el.style.backgroundImage || '';
    if (!bi || bi === 'none') bi = getComputedStyle(el).backgroundImage || '';
    var m = /url\("?([^")]+)"?\)/.exec(bi);
    return m ? m[1] : '';
  }

  /* 壁纸在视口里的真实摆放。
     background-attachment 是 fixed 时，背景相对视口定位；
     否则相对元素自身定位。两者坐标系不同，混用会让玻璃里的画面错位，
     表现就是"背景像粘在卡片上跟着滚"。 */
  function wallPlacement(img) {
    var el = document.getElementById('bg1') || document.getElementById('bg2');
    var vw = window.innerWidth, vh = window.innerHeight;
    var box;
    var fixed = false;
    if (el) {
      var cs = getComputedStyle(el);
      fixed = (cs.backgroundAttachment || '').indexOf('fixed') >= 0;
      var r = el.getBoundingClientRect();
      box = fixed
        ? { left: 0, top: 0, width: vw, height: vh }
        : { left: r.left, top: r.top, width: r.width, height: r.height };
      if (box.width < 2 || box.height < 2) box = { left: 0, top: 0, width: vw, height: vh };
    } else {
      box = { left: 0, top: 0, width: vw, height: vh };
    }
    var s = Math.max(box.width / img.width, box.height / img.height);
    var dw = img.width * s, dh = img.height * s;
    return {
      x: box.left + (box.width - dw) / 2,
      y: box.top + (box.height - dh) / 2,
      w: dw,
      h: dh
    };
  }

  function loadWall() {
    return new Promise(function (res) {
      var u = currentWallUrl();
      if (!u) { res(null); return; }
      if (u === wallUrl && wallImg) { res(wallImg); return; }
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () { wallImg = im; wallUrl = u; res(im); };
      im.onerror = function () { res(null); };
      im.src = u;
    });
  }

  /* ── 组件配置：小件折射弱一些，不然会糊成一团 ── */
  function makeCompCfg(w, h, style, mode, radiusHINT) {
    var minSide = Math.min(w, h);
    var isMetal = style === 'metal';
    var metalLight = isMetal && mode === 'light';
    return Object.assign({}, TavGlass.DEFAULTS, {
      blurAmount: 0,
      refraction: isMetal ? 0.72 : 1.45,
      chromAberration: isMetal ? 0.13 : 0.46,
      edgeHighlight: isMetal ? 0.26 : 0.30,
      specular: isMetal ? 0.40 : 0.14,
      fresnel: isMetal ? 1.15 : 0.90,
      distortion: isMetal ? 0.07 : 0.09,
      /* 半径/深度按尺寸缩，压到短边一半以内否则出折痕 */
      cornerRadius: Math.min(minSide / 2, (radiusHINT > 0 ? radiusHINT : 42)),
      zRadius: Math.min(minSide * 0.28, 34),
      opacity: isMetal ? 1 : 0.84,
      saturation: metalLight ? 0.16 : (isMetal ? 0.02 : 0.04),
      brightness: metalLight ? -0.28 : (isMetal ? -0.02 : -0.03),
      shadowOpacity: isMetal ? 0.44 : 0.36,
      shadowSpread: 8,
      shadowOffsetY: 1,
      floating: false,
      bevelMode: isMetal ? 1 : 0
    });
  }

  /* ── 配置 ── */
  /* 两套光学参数。卡片上 data-role-style 是什么，就用哪套。
   glass = 清透玻璃：色散高（彩虹边）、镜面弱、菲涅尔弱
   metal = 液态金属：色散几乎无、镜面强、菲涅尔强，反光硬 */
  var OPTICS = {
    glass: {
      refraction: 1.65,        // 双面折射需要更大的量才看得见
      chromAberration: 0.58,   // 更强的彩虹边，这是玻璃最认得出的特征
      edgeHighlight: 0.24,     // 边缘高光压低：又白又硬的高光像金属抛光
      specular: 0.10,          // 镜面反射几乎去掉
      fresnel: 0.70,           // 掠射反射也收，金属才会在斜角猛反光
      distortion: 0.14,
      cornerRadius: 42, zRadius: 34, saturation: 0.06, brightness: -0.02,
      shadowOpacity: 0.46,
      blurAmount: 0,
      opacity: 0.86,           // 真的让光透过去
      bevelMode: 0             // 0 = 薄板双面折射（真玻璃）  1 = 穹顶放大（实心透镜，像金属）
    },
    metal: {
      refraction: 0.72,
      chromAberration: 0.18,   // 几乎无色散：金属不会分出彩虹
      edgeHighlight: 0.28,
      specular: 0.48,          // 强镜面：金属的主要特征
      fresnel: 1.25,           // 掠射角猛反光
      distortion: 0.09,
      cornerRadius: 42, zRadius: 34, saturation: 0.02, brightness: -0.02,
      shadowOpacity: 0.52,
      blurAmount: 0,
      opacity: 1,              // 实心，不透光
      bevelMode: 1             // 穹顶：整块像实心金属透镜
    },
    water: {
      /* 数值取自用户给的 Liquid Glass 参数面板 */
      refraction: 1.23,
      chromAberration: 0.185,
      edgeHighlight: 0.46,
      specular: 0.55,
      fresnel: 1.72,
      distortion: 0.56,
      cornerRadius: 50, zRadius: 23, saturation: 0, brightness: -0.08,
      shadowOpacity: 0.74,
      shadowSpread: 21,
      shadowOffsetY: 1,
      blurAmount: 0,
      opacity: 1,
      bevelMode: 1,
      /* 面板里没有、但水需要我自己加的两项 */
      tintStrength: 0.35,
      waterWave: 0.85,
      waterSpeed: 2.4,
      domeZoom: 0.14
    },
  };

  /* ── 头部装饰（deco）的 15 个材质变体 ──
     变体 code 是「母预设字母 + 材质后缀」：Gg/Gm/Gw … Sw。
     这里只认「长度 > 1 且末位是小写 g/m/w」的 code，所以母预设 G/P/Q/R/S 天然进不来，
     以后再加变体也不用改这里。
     玻璃画在材质层上，也就是 CSS 里 [data-deco-set="X"] 后面那个选择器命中的元素：
     G、R 两族外面还多套了一层容器，真正有背景/圆角的是里面的 sheet / box。 */
  var DECO_SURFACE = {
    G: '.htf-wrap .htf-sheet', P: '.htp-card', Q: '.htq-card',
    R: '.x3-box',              S: '.p1-card'
  };
  var DECO_MAT = { g: 'glass', m: 'metal', w: 'water' };

  /* 状态栏卡片金属底板的「圆角 : 斜面宽度」比例：卡片是 30px 圆角配 34px 斜面（≈1.13）。
     deco 面板的圆角只有 6~18px、面板又矮，套同一个 34px 斜面时，圆角弧段与直边段的
     法线方向在角部突变，会翻出一道斜折线（用户报的「折角」）。按同一比例收斜面即可对齐。 */
  var CARD_ZR_RATIO = 34 / 30;

  /* deco 外框留白（像素）。
     G/P/Q/R 四族的玻璃改成「包在 CSS 外面的一圈外框」：画布从元素的 border box 再向外
     各扩这么多像素，于是元素自己的 1px 边框和上下装饰线落在玻璃框「里面」——用户要的
     「原本的 CSS 被包裹在扩展做的边框里面」。0 就是旧行为（只在 border box 内画）。
     S 族（黑胶唱片，.p1-card）用户已验收，走 gap=0 的原路径，一个像素都不动。 */
  var DECO_FRAME_GAP = 8;

  /* deco 底部额外留白（像素）。
     外框向下也扩 DECO_FRAME_GAP，等于把元素下方原有的那点留白吃掉了，正文就贴到玻璃
     下边缘上（实测改前：G -0.36px、P 5.81px、Q 6.47px、R 3.91px、S 0.45px）。
     在元素原有 margin-bottom 之上再补这么多，框与下方正文之间才有呼吸空间：
     有外框的四族 +8+6=14（补回被框吃掉的 8 再加 6）。
     margin-bottom 不参与元素自身宽高与左右定位，所以横向几何一个像素都不动。 */
  var DECO_BOTTOM_EXTRA = 6;

  /* 无外框族（S 黑胶）的底部额外留白。
     S 的 decoFrameGap=0、元素原 margin-bottom 也是 0，套 6 只有 6.45px，
     相对其余四族（13.64/19.81/20.47/17.91）明显偏紧；补到 12。 */
  var DECO_BOTTOM_EXTRA_NOFRAME = 12;

  /* 哪几族要外框（按变体 code 的首字母）；S 不在表内 → gap 0 → 与改动前逐像素一致 */
  var DECO_FRAME_FAMILY = { G: 1, P: 1, Q: 1, R: 1 };

  function decoFrameGap(el) {
    var host = el && el.closest ? el.closest('[data-deco-set]') : null;
    var code = host ? (host.getAttribute('data-deco-set') || '') : '';
    return DECO_FRAME_FAMILY[code.charAt(0)] ? DECO_FRAME_GAP : 0;
  }

  /* 外框内收：哪几族要让面板自己横向让出 2*gap，外框才落回容器里（按变体 code 首字母）。
     和 DECO_FRAME_FAMILY 分开登记：R 仍画 8px 外框但不内收（用户已说稿纸正常），
     S 两样都不参与。
     为什么必须是「面板让宽」而不是「面板加内边距」：G/P/Q 的面板都是撑满容器的块级盒
     （G 的 .htf-sheet 撑满 .htf-wrap，P/Q 的 .htp-card/.htq-card 撑满 .mes_text），
     box-sizing:border-box 下加 padding 只挪内容、不动 border box，外框照样越界
     （实测 padding 前后画布左边界对容器仍是 -8）。让宽度少 2*gap，玻璃总宽就回到
     「面板原来的宽」，外框正好落在容器边界内。 */
  var DECO_INSET_FAMILY = { G: 1, P: 1, Q: 1 };

  function decoInsetGap(el) {
    var host = el && el.closest ? el.closest('[data-deco-set]') : null;
    var code = host ? (host.getAttribute('data-deco-set') || '') : '';
    return DECO_INSET_FAMILY[code.charAt(0)] ? DECO_FRAME_GAP : 0;
  }

  /* 哪些族的斜面按「玻璃实际圆角 × CARD_ZR_RATIO」收窄（只收不放）。
     目前只有黑胶（S）保留收窄：它是唯一 12px 圆角的族，34px 斜面在那个圆角下会在角部翻出
     斜折线。缄默/片场/编辑器/稿纸四族按用户要求统一用满斜面（glass/metal 34、water 23），
     不再按圆角缩放；改策略只改这一个函数。 */
  function decoClampZRadius(el) {
    var host = el && el.closest ? el.closest('[data-deco-set]') : null;
    var code = host ? (host.getAttribute('data-deco-set') || '') : '';
    return code.charAt(0) === 'S';
  }

  /* box-sizing:border-box 是内收的前提：G 的 .htf-sheet 是 content-box，
     calc(100% - 16px) 在 content-box 下算的是内容宽，左右内边距会再加一遍，反而撑宽。
     原始内联值记在 __tgInset 上：每帧只比对「该写的值」与「已写的值」，相同就不写，
     所以可重复调用且不累加；首帧的原值只记一次，不会把上一帧写的值当成原值。 */
  function applyDecoInset(el, gap) {
    if (!(gap > 0)) { restoreDecoInset(el); return; }
    var rec = el.__tgInset;
    if (!rec) {
      rec = el.__tgInset = {
        boxSizing: el.style.getPropertyValue('box-sizing'),
        width: el.style.getPropertyValue('width'),
        marginLeft: el.style.getPropertyValue('margin-left'),
        marginRight: el.style.getPropertyValue('margin-right'),
        applied: null
      };
    }
    var wantWidth = 'calc(100% - ' + (gap * 2) + 'px)';
    var key = wantWidth + '|' + gap;
    if (rec.applied === key) return;
    rec.applied = key;
    el.style.setProperty('box-sizing', 'border-box');
    el.style.setProperty('width', wantWidth);
    el.style.setProperty('margin-left', 'auto');
    el.style.setProperty('margin-right', 'auto');
  }

  /* 元素不再是 deco（切回母预设、关掉变体）时整条还原，页面上不许留脏内联样式 */
  function restoreDecoInset(el) {
    var rec = el && el.__tgInset;
    if (!rec) return;
    el.__tgInset = null;
    var props = [['box-sizing', rec.boxSizing], ['width', rec.width],
                 ['margin-left', rec.marginLeft], ['margin-right', rec.marginRight]];
    for (var i = 0; i < props.length; i++) {
      if (props[i][1]) el.style.setProperty(props[i][0], props[i][1]);
      else el.style.removeProperty(props[i][0]);
    }
  }

  /* deco 材质层的底部留白。margin-bottom = 首帧 computed 值 + 外框 gap + DECO_BOTTOM_EXTRA。
     原值记两份：内联值（还原时按原样写回或删掉）、首帧 computed 值（当基线算，不能把
     上一帧写进去的值当原值）。之后每帧只比对「该写的值」与「已写的值」，相同就不写，
     所以可重复调用、不累加 —— 和 __tgInset 同一套记账方式。 */
  function applyDecoBottom(el) {
    if (!decoStyleOf(el)) { restoreDecoBottom(el); return; }
    var rec = el.__tgBottom;
    if (!rec) {
      rec = el.__tgBottom = {
        inline: el.style.getPropertyValue('margin-bottom'),
        base: parseFloat(getComputedStyle(el).marginBottom) || 0,
        applied: null
      };
    }
    /* 有外框的族用 DECO_BOTTOM_EXTRA（外框吃掉多少补回多少再加 6）；
       无外框的族用 DECO_BOTTOM_EXTRA_NOFRAME，此时 base 就是唯一变量。 */
    var extra = decoFrameGap(el) > 0 ? DECO_BOTTOM_EXTRA : DECO_BOTTOM_EXTRA_NOFRAME;
    var want = (rec.base + decoFrameGap(el) + extra) + 'px';
    if (rec.applied === want) return;
    rec.applied = want;
    el.style.setProperty('margin-bottom', want);
  }

  /* 元素不再是 deco 时把 margin-bottom 还原成原样，页面上不许留脏内联样式 */
  function restoreDecoBottom(el) {
    var rec = el && el.__tgBottom;
    if (!rec) return;
    el.__tgBottom = null;
    if (rec.inline) el.style.setProperty('margin-bottom', rec.inline);
    else el.style.removeProperty('margin-bottom');
  }

  /* 这个元素是不是某个材质变体的材质层？是就返回 glass/metal/water，不是返回 null */
  function decoStyleOf(el) {
    if (!el || !el.closest || !el.matches) return null;
    var host = el.closest('[data-deco-set]');
    if (!host) return null;
    var code = host.getAttribute('data-deco-set') || '';
    if (code.length < 2) return null;                       /* 单字母母预设：不归本扩展管 */
    var mat = DECO_MAT[code.charAt(code.length - 1)];
    if (!mat) return null;
    var sel = DECO_SURFACE[code.charAt(0)];
    if (!sel || !el.matches(sel)) return null;
    return mat;
  }

  /* 页面上当前所有材质变体的材质层，附上该用哪套光学参数 */
  function decoSurfaces() {
    var out = [];
    var hosts = document.querySelectorAll('.mes_text[data-deco-set],[data-deco-preview][data-deco-set]');
    for (var i = 0; i < hosts.length; i++) {
      var code = hosts[i].getAttribute('data-deco-set') || '';
      if (code.length < 2) continue;
      var mat = DECO_MAT[code.charAt(code.length - 1)];
      var sel = DECO_SURFACE[code.charAt(0)];
      if (!mat || !sel) continue;
      var el = hosts[i].querySelector(sel);
      if (el) out.push({ el: el, style: mat });
    }
    return out;
  }

  function styleOf(card) {
    var s = card && card.getAttribute('data-role-style');
    if (s === 'metal') return 'metal';
    if (s === 'water') return 'water';
    if (s === 'poetic') return 'water';
    var d = decoStyleOf(card);
    if (d) return d;
    return 'glass';
  }

  function modeOf(card) {
    var m = card && card.getAttribute('data-mode');
    if (m === 'light') return 'light';
    if (m) return 'dark';
    /* deco 的材质层是用 prefers-color-scheme 分档写的，玻璃的明暗跟着同一档走，
       不然浅色页面上金属会用深色档的参数，被白底冲淡。 */
    if (card && window.matchMedia && decoStyleOf(card)) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'dark';
  }

  function makeCfg(style, mode) {
    var o = OPTICS[style] || OPTICS.glass;
    var cfg = Object.assign({}, TavGlass.DEFAULTS, o, {
      specular: o.specular, fresnel: o.fresnel, distortion: o.distortion,
      shadowSpread: o.shadowSpread === undefined ? 10 : o.shadowSpread,
      shadowOffsetY: o.shadowOffsetY === undefined ? 1 : o.shadowOffsetY, floating: false
    });
    /* 浅色模式下的金属要压暗：不压的话亮背景把材质冲淡，看着还是玻璃。
       深色模式不加，不然整体发黑。 */
    if (style === 'metal' && mode === 'light') {
      cfg.brightness = -0.30;  // 亮背景下要压得比深色模式狠得多
      cfg.saturation = 0.16;   // 去色，冷灰更像钢
      cfg.specular = 0.62;     // 镜面再加，靠反光撑出硬度
      cfg.fresnel = 1.45;
    }
    return cfg;
  }

  /* ── 一张玻璃卡片 ── */
  /* ── 全屏背景一次上传 ──
     壁纸钉在窗口上不动，所以整张壁纸只需要上传一次、模糊一次；
     之后每帧只是告诉显卡"按这个位置取"，不重传、不重模糊。
     这才是那个网站能做到实时、而之前跟着跑的原因。 */
  var bgR = null, bgW = 0, bgH = 0, bgKey = '';
  /* 第二套背景：模糊过的。卡片要清透用清晰那份，组件要磨砂用这份。
     背景只上传一次，所以两张纹理都是长期驻留的，不会增加每帧开销。 */
  var bgRBlur = null;
  var COMP_BLUR = 0.38;

  function ensureBgRenderer() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var needUpload = false;
    if (!bgR || !bgRBlur || bgW !== vw || bgH !== vh) {
      if (bgR) { try { bgR.destroy(); } catch (e) {} }
      if (bgRBlur) { try { bgRBlur.destroy(); } catch (e) {} }
      try {
        bgR = new TavGlass.GlassRenderer();
        bgRBlur = new TavGlass.GlassRenderer();
      } catch (e) { bgR = null; bgRBlur = null; return false; }
      bgR.resize(vw, vh);
      bgRBlur.resize(vw, vh);
      bgW = vw; bgH = vh;
      needUpload = true;
    }
    return needUpload;
  }

  function uploadWallpaper(img) {
    var vw = window.innerWidth, vh = window.innerHeight;
    var cv = document.createElement('canvas');
    cv.width = vw; cv.height = vh;
    var cx = cv.getContext('2d');
    var wp = wallPlacement(img);
    cx.drawImage(img, wp.x, wp.y, wp.w, wp.h);
    bgR.uploadAndBlur(cv, 0, 0, vw, vh, 0);            // 卡片：清透
    bgRBlur.uploadAndBlur(cv, 0, 0, vw, vh, COMP_BLUR); // 组件：磨砂
  }

  /* 把一块面板画到目标画布上（背景已在显卡里，这里不重新上传） */
  function paintPanel(out, r, w, h, cfg, useBlurBg, shadowOn, dprIn) {
    var src = useBlurBg ? bgRBlur : bgR;
    if (!src) return false;
    /* 投影只给按钮开（shadowOn）。非按钮在这里把 cfg.shadowOpacity 强制归零：
       着色器 sdf>0 分支算出 (outerShadow+contactShadow) * 0.0 = 0，
       写出的是全透明像素，和改造前的 discard 完全等价 —— 其它组件画面不变。 */
    if (!shadowOn) cfg.shadowOpacity = 0;
    var PAD = shadowOn ? 20 : 0;                            /* 非按钮不出血，PAD=0；20 就是库里的 SHADOW_PAD，但那个名字在本作用域不可见（不同闭包），所以写字面量 */
    var dpr = shadowOn ? Math.min(dprIn || 1, 2) : 1;       /* 非按钮恒为 1 */
    var cx0 = r.left + w / 2, cy0 = r.top + h / 2;
    var pad = (cfg.shadowSpread || 10) + 24;
    src.clearPanel(cx0, cy0, w + pad * 2, h + pad * 2);
    /* 玻璃本体依旧合成在共享的 CSS 像素级帧缓冲里：src.width = window.innerWidth，
       背景纹理也是按 innerWidth/innerHeight 上传的（uploadWallpaper 未乘 dpr），
       所以这里必须传 1 —— 传 2 会把面板按 2 倍位置和尺寸画到画布外。
       按钮的 dpr 只体现在 out 的像素缓冲上（见 renderComponent 里 bufW/bufH）。 */
    src.renderGlassPanel(cfg, w, h, 1, cx0, cy0);
    var octx = out.getContext('2d');
    octx.clearRect(0, 0, out.width, out.height);
    /* 源矩形 = 元素外扩 PAD（非按钮 PAD=0，与改造前逐像素一致）；
       目标 = out 整个缓冲（按钮时是 (w+2PAD)×dpr）。 */
    octx.drawImage(src.canvas, r.left - PAD, r.top - PAD, w + PAD * 2, h + PAD * 2,
                   0, 0, out.width, out.height);
    return true;
  }

  /* ── 组件渲染：和卡片共用同一张已上传的壁纸，不再单独上传 ── */
  /* 读元素真实的 border-radius：皮肤给多少，玻璃就画多少，形状才贴得上。
     以前固定按 min(短边/2, 42) 算，遇到 12px 圆角的折叠栏会算出 22px，
     玻璃比卡片圆一大截，四个角就露出来了。 */
  function readRadius(el) {
    try {
      var cs = getComputedStyle(el);
      var vals = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius];
      var max = 0;
      for (var i = 0; i < vals.length; i++) {
        var v = parseFloat(vals[i]);
        if (isFinite(v) && v > max) max = v;
      }
      return max;
    } catch (e) { return 0; }
  }

  /* 按钮的 hover / pressed 状态。指针事件每块只绑一次，状态存在 WeakMap 里，
     画布每帧读它来决定斜角和亮度。不绑 click：页签切换自己也有 click，别打架。 */
  var BUTTON_STATES = new WeakMap();
  function btnStateOf(el) {
    var st = BUTTON_STATES.get(el);
    if (st) return st;
    st = { hover: false, pressed: false };
    BUTTON_STATES.set(el, st);
    /* 状态一变就标脏并保持渲染一小段：金属卡片平时整帧早退，不标脏就永远不重画 */
    var kick = function () { dirty = true; btnHoldUntil = performance.now() + 240; };
    el.addEventListener('pointerover', function () { st.hover = true; kick(); });
    el.addEventListener('pointerout', function () { st.hover = false; st.pressed = false; kick(); });
    el.addEventListener('pointerdown', function () {
      st.pressed = true;
      kick();
    });
    el.addEventListener('pointerup', function () { st.pressed = false; kick(); });
    el.addEventListener('pointercancel', function () { st.pressed = false; kick(); });
    try { if (el.style.cursor !== 'pointer') el.style.cursor = 'pointer'; } catch (e) {}
    return st;
  }

  function renderComponent(el, card) {
    /* 金属皮肤下，折叠栏的容器不再整体画玻璃。
       容器折叠时只有标题条那么高、展开时变高，玻璃被整体拉伸，
       边缘斜面就拖成一道压在正文上的长折角。
       改成标题条 (.tav-role-XXh) 和内容体 (.tav-role-XXb) 各画一块，
       每块按自己的实际尺寸算圆角和斜面，不会再被拉扯。 */
    var cls0 = String(el.className || '');
    /* 页签和箭头按钮：只有金属皮肤画玻璃，其他皮肤完全不动。
       .tav-role-tabs（导航外框）的类名带着 'tav-role-tab' 前缀，
       用 indexOf 会把它误判成按钮，所以按空格分词后精确比对。 */
    var clsList0 = cls0.split(/\s+/);
    var btnEl = clsList0.indexOf('tav-role-tab') >= 0 || clsList0.indexOf('tav-role-nav') >= 0;
    if (btnEl && styleOf(card) !== 'metal') return;              // 非金属的按钮一律不画
    /* 折叠栏拆成「标题条 + 内容体」两块，是金属皮肤专用的画法。
       其他皮肤仍旧只画容器那一块 —— 否则容器、标题条、内容体会各画一层，
       同一处叠三层玻璃，折射被反复叠加，画面会糊成一片。 */
    var foldPart = /(^|\s)tav-role-(cloth|priv|bag|skill|animal|aed)[hb](\s|$)/.test(cls0);
    if (foldPart && styleOf(card) !== 'metal') return;
    /* 金属下导航外框不画：里面三个页签已经各有一块玻璃，
       外框再画一层会多出一圈磨砂边。 */
    if (styleOf(card) === 'metal' && clsList0.indexOf('tav-role-tabs') >= 0) return;
    if (styleOf(card) === 'metal' &&
        /(^|\s)tav-role-(cloth|priv|bag|skill|animal|aed)(\s|$)/.test(cls0)) return;
    var r = el.getBoundingClientRect();
    var w = Math.round(r.width), h = Math.round(r.height);
    /* 按钮量尺寸用 clientWidth/Height：rect 会被 CSS transform 改，clientWidth 不会；
       同时排除 1px 边框，画布与显示框一比一，不会被拉伸。 */
    if (btnEl) { w = Math.round(el.clientWidth) || w; h = Math.round(el.clientHeight) || h; }
    if (w < 8 || h < 8) return;
    if (r.bottom < -60 || r.top > window.innerHeight + 60) return;

    var out = el.querySelector(':scope > canvas.tg-comp');
    if (!out) {
      out = document.createElement('canvas');
      out.className = 'tg-comp';
      /* 画布必须沉到最底层（z-index:-1）。
         折叠栏的内容体（如 .tav-role-privb）是 <p> 里直接放文本，
         文本节点没法设 z-index，画布只要在 0 就会把字整个盖住。
         isolation:isolate 把层叠上下文锁在这个元素内部，
         负层级不会跑到卡片背景后面去。 */
      out.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;' +
        'border-radius:inherit;pointer-events:none;z-index:-1';
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      try { el.style.isolation = 'isolate'; } catch (e) {}
      el.insertBefore(out, el.firstChild);
    }
    /* data-config 是库里 demo 用来声明按钮态的（{button:true}）。
       本扩展的页签/箭头目前没带这个属性，所以 btnEl 也按按钮算。 */
    var dcfg = null;
    try { var rawCfg = el.getAttribute('data-config'); if (rawCfg) dcfg = JSON.parse(rawCfg); } catch (e) { dcfg = null; }
    var btnCfgOn = btnEl || !!(dcfg && dcfg.button);
    /* 和折叠栏完全一致：缓冲就是元素本身尺寸，不出血、不乘 dpr。 */
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    out.style.left = '0';
    out.style.top = '0';
    out.style.width = '100%';
    out.style.height = '100%';
    /* 底色只给按钮铺。以前每个组件都铺，会把皮肤自己的背景盖掉，
       折叠栏看起来全变成按钮，原因就在这一行。 */
    if (btnCfgOn) el.style.setProperty('background-color', 'rgba(255,255,255,0.02)', 'important');

    var ccfg = makeCompCfg(w, h, styleOf(card), modeOf(card), readRadius(el));
    /* 折叠栏的内容体（.tav-role-XXb）单独处理：
       它是一条又矮又长的小块，用金属默认的穹顶斜边（bevelMode 1）时，
       斜边会占掉整个高度，四个角翘起来像折角。
       这里换成双凸药丸（bevelMode 0）并给足圆角，边缘是平滑弧形，没有折痕。 */
    if (/(^|\s)tav-role-(cloth|priv|bag|skill|animal|aed)b(\s|$)/.test(cls0)) {
      ccfg.bevelMode = 0;
      ccfg.cornerRadius = Math.min(Math.min(w, h) / 2, 10);
      ccfg.zRadius = Math.min(Math.min(w, h) * 0.5, 10);
    }
    /* 按钮平时的样子 = 折叠栏收起来时那一套（同一个 makeCompCfg），只是形状不同。
       这里不覆盖任何光学参数，只叠加「按下 / 选中」：
       按下 → 厚度 ×0.8、亮度 −0.12、阴影扩散 ×1.2；选中 → 常压（稍轻）。 */
    if (btnCfgOn) {
      var bst = btnStateOf(el);
      var btnChosen = false;
      try { btnChosen = el.getAttribute('aria-selected') === 'true'; } catch (e) {}
      if (bst.pressed) {
        ccfg.zRadius = ccfg.zRadius * 0.8;
        ccfg.brightness = ccfg.brightness - 0.12;
        ccfg.shadowSpread = ccfg.shadowSpread * 1.2;
      } else if (btnChosen) {
        ccfg.zRadius = ccfg.zRadius * 0.85;
        ccfg.brightness = ccfg.brightness - 0.08;
      } else if (bst.hover) {
        ccfg.brightness = ccfg.brightness + 0.2;
      }
    }
    if (!paintPanel(out, r, w, h, ccfg, true)) return;  /* 和折叠栏同一张磨砂底、同一套参数 */

    /* 压暗层：给大面积磨砂做文字可读性用，会把高光和边缘光一起压暗 30~44%。
       按钮只有两个字，不需要它 —— 凹凸正是被这层吃掉的，按钮跳过。 */
    if (!btnCfgOn) {
      var octx = out.getContext('2d');
      octx.globalCompositeOperation = 'source-atop';
      var g = octx.createLinearGradient(0, 0, 0, h);
      if (card && card.getAttribute('data-mode') === 'light') {
        g.addColorStop(0, 'rgba(255,255,255,0.34)');
        g.addColorStop(1, 'rgba(255,255,255,0.48)');
      } else {
        g.addColorStop(0, 'rgba(24,28,38,0.30)');
        g.addColorStop(1, 'rgba(14,18,26,0.44)');
      }
      octx.fillStyle = g;
      octx.fillRect(0, 0, w, h);
      octx.globalCompositeOperation = 'source-over';
    }

    for (var ci = 0; ci < el.children.length; ci++) {
      var ch2 = el.children[ci];
      if (ch2 === out) continue;
      if (getComputedStyle(ch2).position === 'static') ch2.style.position = 'relative';
      ch2.style.zIndex = '2';
    }
  }

  var CARD_PAD = 0;

  function GlassCard(card) {
    this.card = card;
    this.isDeco = !!decoStyleOf(card);   // deco 材质层：几何和画布层序都和卡片不同
    this.style = styleOf(card);
    this.mode = modeOf(card);
    this.cfg = makeCfg(this.style, this.mode);
    this.renderer = null;
    this.out = null;
    this.cw = 0; this.ch = 0;
    this.renderTop = null;   // 上次渲染时卡片在屏幕上的 y
  }

  GlassCard.prototype.ensureCanvas = function () {
    var out = this.card.querySelector('canvas.tavglass-out');
    if (!out) {
      out = document.createElement('canvas');
      out.className = 'tavglass-out';
      /* deco 也走卡片路径（大尺寸、整块），但三条铁律照旧：
         画布 z-index:-1 沉底、宿主 isolation:isolate 把层叠锁在元素内部，否则文字会被整块盖住；
         绝不写 background-color，那会盖掉 CSS 材质层。 */
      out.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;' +
        'border-radius:inherit;pointer-events:none;z-index:' + (this.isDeco ? '-1' : '0') + ';opacity:.9';
      if (this.isDeco) {
        try { this.card.style.isolation = 'isolate'; } catch (e) {}
        if (getComputedStyle(this.card).position === 'static') this.card.style.position = 'relative';
      }
      this.card.insertBefore(out, this.card.firstChild);
    }
    this.out = out;
    return out;
  };

  GlassCard.prototype.update = function () {
    var card = this.card;
    if (!card.isConnected) return;
    /* 已经不是本扩展的目标了（例如 deco 从变体切回单字母母预设）：把画布摘掉，
       让这块退回纯 CSS 外观 —— 母预设一个像素都不许玻璃化。 */
    var decoStyle = decoStyleOf(card);
    if (!card.getAttribute('data-role-style') && !decoStyle) {
      /* 已经不算 deco 了（例如切回单字母母预设）：先还原内收的内联样式，再摘画布 */
      restoreDecoInset(card);
      restoreDecoBottom(card);
      if (this.out && this.out.parentNode) this.out.parentNode.removeChild(this.out);
      this.out = null;
      return;
    }
    this.isDeco = !!decoStyle;
    /* 内收要在下面读 getBoundingClientRect / offsetWidth 之前落定：
       这一帧量到的宽高就是收窄之后的，外框尺寸随之回到容器内。 */
    if (decoStyle) {
      applyDecoInset(card, decoInsetGap(card));
      applyDecoBottom(card);
    } else {
      restoreDecoInset(card);
      restoreDecoBottom(card);
    }
    /* 风格变了就换参数：切换美化时不用刷新，下一帧自动跟上 */
    var st = styleOf(card);
    var md = modeOf(card);
    if (st !== this.style || md !== this.mode) {
      this.style = st;
      this.mode = md;
      this.cfg = makeCfg(st, md);
    }
    var r = card.getBoundingClientRect();
    var cw = Math.round(r.width), ch = Math.round(r.height);
    this.decoBox = null;
    this.decoGap = 0;
    if (this.isDeco) {
      /* deco 的材质层（glass/metal/water 三套）都给这一层写了 1px 边框。
         画布铺满 border box：相对 padding box 左上各退一个边框宽，像素缓冲取
         offsetWidth/offsetHeight，CSS 尺寸与缓冲 1:1（不缩放），玻璃的外圆角因此正好
         落在元素外圆角上。
         G/P/Q/R 四族再向外各扩 DECO_FRAME_GAP：玻璃变成包在 CSS 外面的一圈外框，元素
         自己的 1px 边框与上下装饰线落在玻璃框内部，不再被当成玻璃自己的边。
         画布尺寸 = offsetWidth + 2*gap（不是 offsetWidth + 2*(边框宽+gap)）：offsetWidth
         本身已含左右边框，四边等宽 8px 的外扩必须只加 gap，否则右侧会多出一个边框宽。
         S 族 gap=0 → 这里的取值与改动前逐项相同。 */
      var cs = getComputedStyle(card);
      var gap = decoFrameGap(card);
      this.decoGap = gap;
      this.decoBox = {
        l: -((parseFloat(cs.borderLeftWidth) || 0) + gap),
        t: -((parseFloat(cs.borderTopWidth) || 0) + gap),
        w: (card.offsetWidth || cw) + gap * 2,
        h: (card.offsetHeight || ch) + gap * 2
      };
      cw = this.decoBox.w;
      ch = this.decoBox.h;
    }
    if (cw < 20 || ch < 20) return;
    /* 圆角按卡片真实值来：皮肤写多少圆角，玻璃就画多少，四个角才贴得上。
       以前固定用默认 65px，遇到 42px 的卡片会在四角露出一圈。 */
    var cardR = readRadius(card);
    /* deco 面板的圆角直接跟随元素真实圆角，读到 0 就用 0 —— 不让 OPTICS 的 42px 默认值介入。
       母预设 P/Q/R 在 CSS 里就是方角设计，元素圆角读到 0；玻璃外框比元素边界再外扩
       decoGap，同心弧的半径就是「元素圆角 + decoGap」，所以方角盒子外面那圈框是 8px 圆角，
       而元素自己的装饰线仍旧整条直边、落在框内侧，不会露到弧外面。
       普通卡片（非 deco）照旧：读不到圆角才退回皮肤默认值。 */
    this.cfg.cornerRadius = this.isDeco
      ? Math.min(Math.min(cw, ch) / 2, cardR + this.decoGap)
      : (cardR > 0 ? Math.min(Math.min(cw, ch) / 2, cardR) : this.cfg.cornerRadius);
    /* 斜面宽度：只有 decoClampZRadius 认的族（目前仅黑胶 S）才按「玻璃实际画出的圆角」收窄，
       其余 deco 族直接用 OPTICS 的满斜面（glass/metal 34、water 23），与片场/编辑器/稿纸一致。
       收窄族仍以刚算出的 cornerRadius（元素圆角 + decoGap）为基准：S 的 .p1-card 圆角 12、
       decoGap 0 → 12 × 34/30 = 13.6，与改动前逐项相同。每帧从 OPTICS 基准重算，不累积衰减。 */
    if (this.isDeco && decoClampZRadius(card)) {
      var baseZ = (OPTICS[this.style] && OPTICS[this.style].zRadius) || this.cfg.zRadius;
      this.cfg.zRadius = Math.min(baseZ, this.cfg.cornerRadius * CARD_ZR_RATIO);
    }
    // 完全滚出屏幕的就不画了
    /* deco 材质层的首帧常常在折叠区下方，被这条纵向判断拦掉后只有滚动（dirty）才回来补画，
       于是 deco 变体连画布都建不出来（canvas.tavglass-out 数量 0、u_time 0 次）。
       deco 面板不受纵向视口限制；普通卡片仍旧按原视口判断，性能策略不变。 */
    if (!this.isDeco && (r.bottom < -80 || r.top > window.innerHeight + 80)) return;

    var out = this.ensureCanvas();
    if (cw !== this.cw || ch !== this.ch) {
      this.cw = cw; this.ch = ch;
      out.width = cw; out.height = ch;
    }
    /* deco 的画布铺满 border box 再加一圈 decoGap 外框（偏移/尺寸见上面的 deco 分支）；
       普通卡片仍旧 100% 铺 padding box */
    if (this.decoBox) {
      out.style.left = this.decoBox.l + 'px';
      out.style.top = this.decoBox.t + 'px';
      out.style.width = this.decoBox.w + 'px';
      out.style.height = this.decoBox.h + 'px';
    } else {
      out.style.top = '0';
      out.style.height = '100%';
    }
    out.style.transform = 'none';
    /* 玻璃画在画布的屏幕位置上：外框向外扩了 gap，取景原点也跟着退 gap，
       否则玻璃会相对元素整体偏右下 gap 像素。gap=0 时与原代码完全一致。 */
    var drawRect = this.decoBox ? { left: r.left - this.decoGap, top: r.top - this.decoGap } : r;
    paintPanel(out, drawRect, cw, ch, this.cfg);
  };

  /* ── 主循环 ── */
  var cards = [];
  var running = false;
  var last = 0;

  function killBar() {
    var el = document.getElementById('tavglass-bar');
    if (el) el.remove();
  }

  function stripComponentCanvases() {
    var all = document.querySelectorAll('canvas.tg-comp');
    for (var i = 0; i < all.length; i++) {
      var host = all[i].parentElement;
      all[i].remove();
      if (host) {
        host.style.removeProperty('background-color');
      }
    }
    if (all.length) console.log(LOG + ' 已移除 ' + all.length + ' 块组件 canvas');
  }

  /* 组件的平移补偿：和卡片同一套原理，避免滚动时画面错位闪动 */
  function syncComponents(list) {
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!el.isConnected || el.__tgRenderTop === undefined) continue;
      var cv = el.querySelector(':scope > canvas.tg-comp');
      if (!cv) continue;
      var d = el.__tgRenderTop - el.getBoundingClientRect().top;
      if (Math.abs(d) > COMP_PAD) continue;    // 挪到头了，等重算
      cv.style.transform = 'translateY(' + (-Math.round(d)) + 'px)';
    }
  }

  function collect() {
    var els = document.querySelectorAll('.tav-role-card[data-role-style="glass"],.tav-role-card[data-role-style="metal"],.tav-role-card[data-role-style="water"],.tav-role-card[data-role-style="poetic"]');
    var next = [];
    for (var i = 0; i < els.length; i++) {
      var found = null;
      for (var j = 0; j < cards.length; j++) if (cards[j].card === els[i]) { found = cards[j]; break; }
      if (!found) {
        found = new GlassCard(els[i]);
        els[i].style.setProperty('backdrop-filter', 'none', 'important');
        els[i].style.setProperty('-webkit-backdrop-filter', 'none', 'important');
        if (els[i].getAttribute('data-role-style') !== 'poetic') els[i].style.setProperty('background', 'transparent', 'important');
        if (els[i].getAttribute('data-role-style') !== 'poetic') els[i].style.setProperty('box-shadow', 'none', 'important');
      }
      next.push(found);
    }
    /* deco 的 15 个材质变体：和卡片同一条 GlassCard 路径（大尺寸、整块），
       材质按 code 后缀取。decoSurfaces() 只吐变体，母预设进不来。
       这里刻意不碰宿主的 background / box-shadow / backdrop-filter —— 那是 CSS 材质层。 */
    var dec = decoSurfaces();
    for (var d = 0; d < dec.length; d++) {
      var sfc = dec[d].el, hit = null;
      for (var k = 0; k < cards.length; k++) if (cards[k].card === sfc) { hit = cards[k]; break; }
      if (!hit) { hit = new GlassCard(sfc); hit.isDeco = true; }
      next.push(hit);
    }
    /* 掉队的 card（元素还在 DOM 但已不归本扩展管）：内收的内联样式要还回去，
       否则它会带着一行 width:calc(...) 永久留在页面上 */
    for (var x = 0; x < cards.length; x++) {
      if (next.indexOf(cards[x]) < 0) {
        restoreDecoInset(cards[x].card);
        restoreDecoBottom(cards[x].card);
      }
    }
    cards = next;
  }

  var compStats = { drawn: 0, canvases: 0, lastReport: 0 };
  var lastWave = 0;   /* 波纹重绘限流用 */

  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);

    var dt = now - last;
    last = now;
    perfTick(dt);

    if (!dirty && !scrolling && now >= btnHoldUntil) {
      /* deco 材质层没有 data-role-style（材质由 decoStyleOf 判定），只查 DOM 选择器会漏掉
         deco 的水变体：boot 画完一帧之后这里每帧早退，u_time 冻住、水不流。
         cards 是现成列表，GlassCard.style 对 deco 水变体就是 'water'，零额外开销。 */
      var needWave = !!document.querySelector('.tav-role-card[data-role-style="water"], .tav-role-card[data-role-style="poetic"]')
        || cards.some(function (c) { return c.style === 'water'; });
      if (!needWave) return;
      if (now - lastWave < FRAME * 2) return;   /* 波纹 15fps，够看且不卡 */
      lastWave = now;
    }
    dirty = false;

    var want = currentWallUrl();
    if (want && want !== wallUrl) {
      wallImg = null;
      loadWall().then(function (im) { if (im) { wallImg = im; dirty = true; say('壁纸已切换', true, 2000); } });
      return;
    }
    if (!wallImg) { loadWall().then(function (im) { if (im) { wallImg = im; dirty = true; } }); return; }

    /* 壁纸只在变化时上传一次；之后每帧都不重传，只改取景位置。 */
    var needUpload = ensureBgRenderer() || bgKey !== wallUrl;
    if (!bgR) return;
    if (needUpload) { uploadWallpaper(wallImg); bgKey = wallUrl; }

    if (now - (loop.__diag || 0) > 3000 && cards.length) {
      loop.__diag = now;
      var probe = document.querySelector('.tav-role-animal, .tav-role-sc, .tav-role-cloth');
      var pcv = probe ? probe.querySelector(':scope > canvas.tg-comp') : null;
      var solid = 0;
      if (pcv) {
        try {
          var pd = pcv.getContext('2d').getImageData(0, 0, pcv.width, pcv.height).data;
          for (var pi = 3; pi < pd.length; pi += 4) if (pd[pi] > 20) solid++;
        } catch (e) {}
      }
      say('bgR=' + (bgR ? 'ok' : 'null') + ' 组件=' + document.querySelectorAll('canvas.tg-comp').length +
          ' 首个画布=' + (pcv ? pcv.width + 'x' + pcv.height : '无') +
          ' 像素=' + solid + ' 卡片=' + cards.length, !!bgR, 2600);
    }
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      try { c.update(); } catch (e) {}
      try {
        if (c.card.isConnected && COMP_SEL) {
          var comps = c.card.querySelectorAll(COMP_SEL);
          for (var k = 0; k < comps.length; k++) {
            if (c.card.getAttribute('data-role-style') === 'poetic') {
              var inSocial = comps[k].closest && comps[k].closest('[data-pg="social"]');
              if (!inSocial) continue;
            }
            try {
              renderComponent(comps[k], c.card);
            } catch (e1) {
              /* 临时：把渲染异常原文报出来，定位「只有第一个页签有画布」的原因 */
              if (!window.__tgErrShown) {
                window.__tgErrShown = true;
                try { say('TG异常｜' + (comps[k].className || '?') + ' → ' + e1.message, false, 30000); } catch (e2) {}
                try { console.error('[TG异常]', comps[k], e1); } catch (e2) {}
              }
            }
          }
        }
      } catch (e) {}
    }
  }

  function boot() {
    killBar();
    setInterval(killBar, 1000);
    stripComponentCanvases();
    loadWall().then(function (im) {
      wallImg = im;
      if (!im) { say('没找到壁纸图，无法实时折射', false, 8000); return; }
      say('壁纸已加载 ' + im.width + 'x' + im.height + ' · 开始实时渲染', true, 4000);
      collect();
      running = true;
      requestAnimationFrame(loop);
      var chat = document.getElementById('chat');
      if (chat && window.MutationObserver) {
        /* childList：deco 换预设时整段重写 <style id="tav-deco-style">、卡片重排，都要重新收；
           attributes：data-deco-set 是切预设时最先变的那个属性，只靠 childList 会漏。 */
        new MutationObserver(function () { collect(); dirty = true; }).observe(chat, {
          childList: true, subtree: true,
          attributes: true, attributeFilter: ['data-deco-set']
        });
      }
      /* 设置面板里的预览框：插件打上 data-deco-preview 后发这条通知，立即重新收集并重画 */
      document.addEventListener("tavdeco:preview", function () { try { collect(); dirty = true; } catch (e) {} });
      /* 折叠展开/收起也要重画 */
      document.addEventListener('click', function () { setTimeout(function () { dirty = true; }, 30); }, { passive: true });
      document.addEventListener('transitionend', function () { dirty = true; }, { passive: true });
      console.log(LOG + ' 实时渲染已启动，卡片数 ' + cards.length);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 1200);
})();
