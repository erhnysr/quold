#!/usr/bin/env python3
"""Draws the key and its slot. Needs playwright, numpy and pillow. Usage: render.py OUT_DIR [samples]
Names that start with an underscore are only for looking at."""
import base64, pathlib, sys
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent
PAGE = """<canvas></canvas><script>window.shoot=(frag,o)=>{const c=document.querySelector('canvas');c.width=o.w;c.height=o.h;const g=c.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});
const s=(t,x)=>{const a=g.createShader(t);g.shaderSource(a,x);g.compileShader(a);if(!g.getShaderParameter(a,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(a));return a};const p=g.createProgram();
g.attachShader(p,s(g.VERTEX_SHADER,'#version 300 es\\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'));g.attachShader(p,s(g.FRAGMENT_SHADER,frag));g.linkProgram(p);g.useProgram(p);
g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);g.viewport(0,0,o.w,o.h);
const u=n=>g.getUniformLocation(p,n);g.uniform2f(u('R'),o.w,o.h);g.uniform1f(u('S'),o.s);g.uniform2f(u('E'),...o.eye);g.uniform3f(u('U'),...o.u);g.uniform1i(u('M'),o.m);
const sum=new Float32Array(o.w*o.h*4),b=new Uint8Array(o.w*o.h*4);for(let i=0;i<o.n;i++){g.uniform2f(u('J'),(i*.7548777)%1-.5,(i*.5698403)%1-.5);g.drawArrays(g.TRIANGLES,0,3);g.readPixels(0,0,o.w,o.h,g.RGBA,g.UNSIGNED_BYTE,b);for(let k=0;k<b.length;k++)sum[k]+=b[k];}
const out=new Uint16Array(sum.length);for(let k=0;k<out.length;k++)out[k]=Math.round(sum[k]/o.n*257);let t='';const v=new Uint8Array(out.buffer);for(let k=0;k<v.length;k+=32768)t+=String.fromCharCode.apply(null,v.subarray(k,k+32768));return btoa(t)}</script>"""
UNIT, WIDE, HIGH, LEFT, HOME, REST, UP = 400, 3.0, 1.5, -0.825, 0.572, -0.07, 0.03

def draw(page, m, x, glow=0.0, z=REST, w=WIDE, h=HIGH, eye=0.0, n=48):
    o = dict(w=round(w * UNIT), h=round(h * UNIT), s=UNIT, eye=[eye, -0.25], u=[x, glow, z], m=m, n=n)
    raw = base64.b64decode(page.evaluate("([f,o])=>shoot(f,o)", [(HERE / "key.glsl").read_text(), o]))
    return np.frombuffer(raw, "<u2").reshape(o["h"], o["w"], 4)[::-1].astype(np.float32) / 65535

if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); n = int(sys.argv[2]) if len(sys.argv) > 2 else 48
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]); g = b.new_page(); g.set_content(PAGE); g.set_default_timeout(0)
        mid = (LEFT + HOME) / 2
        shots = dict(slot=draw(g, 1, 0, n=n), home=draw(g, 0, HOME, 1.0, -0.078, n=n), start=draw(g, 0, LEFT, n=n), mid=draw(g, 0, mid, n=n),
                     # five views of the key along its way, so the lamps slide over the metal while it moves
                     **{f"key{i}": draw(g, 2, LEFT + (HOME - LEFT) * i / 4, z=REST if i < 4 else -0.078, w=1.6, h=1.0, eye=LEFT + (HOME - LEFT) * i / 4, n=n) for i in range(5)})
        b.close()
    save = lambda k, v: Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(out / f"{k}.webp", quality=92, alpha_quality=100, method=6, exact=False)
    H, W = shots["slot"].shape[:2]
    # The two stills fade out towards their edges, so they lie on the page's violet without a seam.
    x, y = np.abs(np.arange(W) + .5 - W / 2) / (W / 2), np.abs(np.arange(H) + .5 - H / 2) / (H / 2); soft = lambda v: v * v * (3 - 2 * v); fade = soft(np.clip((1 - x) / .08, 0, 1))[None] * soft(np.clip((1 - y) / .22, 0, 1))[:, None]
    for k in ("slot", "home"): shots[k][..., 3] = fade; save(k, shots[k])
    # The key: an average of samples that hit it, so the colour has to be divided by how many did.
    for k in [f"key{i}" for i in range(5)]: shots[k][..., :3] /= np.maximum(shots[k][..., 3:], 1e-4); save(k, shots[k])
    # Its shadow: how much darker the slot gets around a key in the middle, as a dark sheet that can travel with it. The key itself hides the rest.
    kw, kh = shots["key0"].shape[1::-1]; cx = W / 2 + mid * UNIT; x0 = round(cx - kw / 2); x1 = x0 + kw + 160
    ink = np.array([.055, .035, .13]); a, m = shots["slot"][:, x0:x1, :3], shots["mid"][:, x0:x1, :3]
    dark = np.clip(((a - m) * (a - ink)).sum(-1) / np.maximum(((a - ink) ** 2).sum(-1), 1e-4), 0, 1)
    under = np.zeros((H, x1 - x0)); under[H // 2 - kh // 2:H // 2 + kh // 2, :kw] = shots["key2"][..., 3]; dark = np.where(under > .02, np.nan, dark)
    for row in range(H):  # under the key: carry on from its rim
        bad = np.isnan(dark[row])
        if bad.any() and not bad.all(): dark[row, bad] = np.interp(np.flatnonzero(bad), np.flatnonzero(~bad), dark[row, ~bad])
    i = np.arange(x1 - x0) - kw / 2; side = np.clip((i + 200) / 46, 0, 1) * np.clip((kw / 2 + 158 - i) / 60, 0, 1); dark = np.nan_to_num(dark) * side[None]
    save("shade", np.dstack([np.broadcast_to(ink, dark.shape + (3,)), dark]))
    for k in ("start", "mid"): Image.fromarray((np.clip(shots[k][..., :3], 0, 1) * 255 + .5).astype(np.uint8)).save(out / f"_{k}.png")
