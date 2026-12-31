// The light in the channel around the dial. How the full ring lights the metal and the ground was drawn once, ahead of time (art/);
// here the graphics chip only decides how much of it has arrived at each point, so the light follows the finger without steps.
import ground from "./dial/light.webp";
import spread from "./dial/spread.png";
import teeth from "./dial/teeth.webp";

export const FROM = -200, TO = 20, TICKS = 45; // degrees, clockwise from three o'clock
const VS = "#version 300 es\nin vec2 p;out vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}";
const FS = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D G,T,S;uniform vec2 arc,run;uniform vec4 tilt;uniform float gain,runGain,rot,px,show,here,ice;
// S holds, for a point this far out and turned this far away, how much of the light of one half turn has reached it
float c(float r,float x){float k=(x+180.)/360.,f=floor(k);vec2 s=texture(S,vec2((fract(k)*255.+.5)/256.,(clamp(r/1.6,0.,1.)*63.+.5)/64.)).rg;return f+(s.r*65280.+s.g*255.)/65535.;}
float part(float r,float a,vec2 z){return pow(clamp(c(r,a-z.x)-c(r,a-z.y),0.,1.),.62);}
float noise(vec2 q){return fract(sin(dot(q,vec2(12.99,78.23)))*43758.5);}
void main(){
  // the dial leans a little towards the finger: find the point of the leaning plate that is seen here (the inverse of its CSS transform)
  vec2 e=(u-.5)*3.1;float A=tilt.x,B=tilt.y,z=tilt.z,D=tilt.w,sa=sin(A),ca=cos(A),sb=sin(B),cb=cos(B);
  float m0=z*(D*cb-e.x*sb*ca),m1=z*e.x*sa,m2=z*(D*sb*sa-e.y*sb*ca),m3=z*(D*ca+e.y*sa);
  vec2 q=vec2(e.x*m3-m1*e.y,m0*e.y-m2*e.x)*D/(m0*m3-m1*m2);float r=length(q),a=degrees(atan(q.y,q.x)),w=radians(rot);
  vec2 v=q/3.1,g=v+.5;vec2 t=vec2(cos(w)*v.x+sin(w)*v.y,-sin(w)*v.x+cos(w)*v.y)+.5;
  float l=part(r,a,arc)*gain+(runGain>0.?part(r,a,run)*runGain:0.);
  vec3 col=(texture(G,g).rgb+texture(T,t).rgb)*l;
  col=mix(col,vec3(dot(col,vec3(.34,.42,.24)))*vec3(.92,1.02,1.24),ice); // frozen: the same light, gone cold
  float b=a>90.?a-360.:a,i=clamp(floor((b+200.)/5.+.5),0.,44.),d=radians(b+200.-i*5.);
  float lit=smoothstep(-.9,.35,here-i),near=exp(-pow((i-here)/1.7,2.))*step(.0,here),big=mod(i,11.)<.5?1.:0.;
  float len=.052+.03*big+.05*near,sx=abs(r*sin(d))-.0062-.002*near,sy=abs(r*cos(d)-1.335-len*.5)-len*.5;
  float m=(1.-smoothstep(-px*.6,px*.6,sx))*(1.-smoothstep(-px*.6,px*.6,sy))*smoothstep(0.,1.,show*52.-i);
  m*=mix(.30+.12*big,1.,max(lit,near*.8));
  o=vec4(col*(1.-m)+vec3(m)+(noise(u*911.)-.5)/255.*step(.002,l),m);
}`;

/** One for each dial. A dial lives as long as its page, so there are never more than a few. */
export function light() {
  const cv = document.createElement("canvas"), st = { a: FROM, rot: 0, gain: 1, end: null, run: null, runGain: 0, show: 1, ice: 0, tx: 0, ty: 0, k: 1 }; cv.className = "beam";
  let gl, U, ready = false, w = 0, most = 3;
  try { gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "high-performance" }); } catch {}
  const make = () => {
    const pr = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h); }
    gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = Object.fromEntries(["arc", "run", "tilt", "gain", "runGain", "rot", "px", "show", "here", "ice", "G", "T", "S"].map((n) => [n, gl.getUniformLocation(pr, n)]));
    [ground, teeth, spread].forEach((src, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i([U.G, U.T, U.S][i], i); });
    return Promise.all([ground, teeth, spread].map(async (src, i) => { const im = new Image(); im.src = src; await im.decode(); gl.activeTexture(gl.TEXTURE0 + i); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); }));
  };
  const here = () => ((st.a - FROM) / (TO - FROM)) * (TICKS - 1);
  /** Without the graphics chip (iPhone's Lockdown Mode turns it off): the same scale, drawn plainly. */
  const plain = (g) => {
    const R = w / 3.1, line = (a, r0, r1, al, t) => { g.globalAlpha = al; g.lineWidth = t; g.beginPath(); g.moveTo(Math.cos(a) * r0 * R, Math.sin(a) * r0 * R); g.lineTo(Math.cos(a) * r1 * R, Math.sin(a) * r1 * R); g.stroke(); }, rad = Math.PI / 180;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w); g.translate(w / 2, w / 2); g.strokeStyle = "#fff"; g.lineCap = "round";
    for (let i = 0; i < TICKS * st.show; i++) line((FROM + i * 5) * rad, 1.335, i % 11 ? 1.387 : 1.417, i <= here() + 0.3 ? 1 : 0.36, 0.0125 * R);
    const e = Math.min(st.end ?? st.a, FROM + 359.9); if (e > FROM + 0.2) { g.strokeStyle = st.ice > 0.5 ? "#dfe4ff" : "#b9a4ff"; g.globalAlpha = 1; g.lineWidth = 0.026 * R; g.beginPath(); g.arc(0, 0, 1.069 * R, FROM * rad, e * rad); g.stroke(); }
  };
  const draw = () => {
    if (!w) return;
    if (!gl) return plain(cv.getContext("2d")); if (!ready) return;
    gl.uniform2f(U.arc, FROM, st.end ?? st.a); gl.uniform1f(U.gain, st.gain * Math.min(1, ((st.end ?? st.a) - FROM) / 3)); gl.uniform2f(U.run, ...(st.run ?? [0, 0])); gl.uniform1f(U.runGain, st.run ? st.runGain : 0);
    gl.uniform4f(U.tilt, (-st.ty * Math.PI) / 180, (st.tx * Math.PI) / 180, st.k, (900 * 3.1) / (cv.clientWidth || 369)); gl.uniform1f(U.rot, st.rot); gl.uniform1f(U.px, 3.1 / w); gl.uniform1f(U.show, st.show); gl.uniform1f(U.ice, st.ice); gl.uniform1f(U.here, st.a > FROM + 0.2 ? here() : -9); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const size = () => { const n = Math.min(1500, Math.round(cv.clientWidth * Math.min(most, devicePixelRatio || 1))); if (n && n !== w) { w = cv.width = cv.height = n; gl?.viewport(0, 0, n, n); draw(); } };
  const up = () => { make().then(() => { ready = true; draw(); }, () => {}); };
  if (gl) { try { up(); } catch { gl = null; } cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ready = false; }); cv.addEventListener("webglcontextrestored", up); }
  new ResizeObserver(size).observe(cv);
  return { cv, st, draw, size, /** This phone is struggling: fewer points, same light. */ ease() { if (most > 1.5) { most = most > 2 ? 2 : 1.5; size(); } } };
}
