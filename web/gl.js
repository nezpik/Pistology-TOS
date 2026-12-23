// The WebGL2 side: draws what the Blood core lays out. No scene logic lives here.
const BOX_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec3 at; layout(location=3) in vec3 size; layout(location=4) in vec4 tint;
uniform mat4 m; uniform float up; out vec3 q; flat out vec3 nn; flat out vec3 sz; flat out vec4 c; out vec3 w;
void main(){ q=p; nn=n; sz=size; c=tint; w=at+p*size; w.y+=up; gl_Position=m*vec4(w,1.); }`;
// tint.a: 1 container, 2 selected container, 3 plain structure, below 1 a ghost drawn as edges.
const BOX_FS = `#version 300 es
precision highp float; in vec3 q; flat in vec3 nn; flat in vec3 sz; flat in vec4 c; in vec3 w; uniform vec3 eye,sky; uniform float day; out vec4 o;
void main(){
  vec3 a=abs(nn), d=(.5-abs(q))*sz; float e=a.x>.5?min(d.y,d.z):a.y>.5?min(d.x,d.z):min(d.x,d.y);
  float far=length(eye-w), px=max(length(vec2(dFdx(e),dFdy(e))),far*.0009), edge=(1.-smoothstep(.04,.04+px*1.6,e))*min(1.,.22/px);
  if(c.a<.95){ if(edge<.05) discard; o=vec4(c.rgb,c.a*edge); return; }
  float l=.52+.36*max(dot(nn,normalize(vec3(.35,.85,.5))),0.)+.14*max(dot(nn,normalize(vec3(-.5,.2,-.8))),0.);
  vec3 col=c.rgb;
  if(c.a<2.5){
    float k=a.x>.5?q.z*sz.z:q.x*sz.x, rib=smoothstep(-.2,.2,sin(k*22.));
    if(a.y<.5) l*=1.-.13*rib*clamp(1.-far/170.,0.,1.);
    col=mix(col,col*.32,edge*.8);
  } else col=mix(col,col*.65,edge*.6);
  if(c.a>1.5&&c.a<2.5){ l=1.12; col=mix(c.rgb,vec3(1.,.93,.6),.3+.7*(1.-smoothstep(.1,.22,e))); }
  float haze=smoothstep(1500.,4600.,far); o=vec4(mix(col*l,sky,haze),1.);
}`;
const HULL_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 m; out vec3 nn; out vec3 w;
void main(){ nn=n; w=p; gl_Position=m*vec4(p,1.); }`;
const HULL_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; uniform vec3 eye; uniform float day,solid,draft; out vec4 o;
void main(){
  vec3 n=normalize(nn), v=normalize(eye-w); float d=dot(n,v), f=pow(max(1.-sqrt(d*d+.06),0.),2.);
  vec3 paint=w.y<draft?vec3(.55,.17,.13):w.y<draft+.45?vec3(.86):vec3(.11,.2,.25);
  float l=.5+.6*max(dot(n,normalize(vec3(.35,.75,.55))),0.)+.18*max(-n.z,0.);
  o=solid>.5?vec4(paint*l,1.):vec4(mix(paint*1.5,mix(vec3(.62,.8,.85),vec3(.13,.27,.33),day),f),.1+.42*f);
}`;
// The port: `up` lifts chart datum to its place against the ship, and what floats rises with the tide.
const PORT_VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float paint;
uniform mat4 m; uniform float up,tide; out vec3 nn; out vec3 w; flat out int k;
void main(){ nn=n; w=p; w.y+=up+(paint>=100.?tide:0.); k=int(mod(paint,100.)+.5); gl_Position=m*vec4(w,1.); }`;
const PORT_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; flat in int k; uniform vec3 eye,sky; uniform float day; out vec4 o;
const vec3 T[11]=vec3[11](vec3(.36,.36,.34),vec3(.47,.46,.43),vec3(.3,.29,.28),vec3(.5,.52,.52),vec3(.66,.66,.62),vec3(.2,.21,.22),vec3(.24,.28,.31),vec3(.56,.58,.58),vec3(.36,.4,.42),vec3(.8,.76,.6),vec3(.74,.6,.24));
void main(){
  vec3 n=normalize(nn), c=T[k]; float far=length(eye-w), l=.55+.42*max(dot(n,normalize(vec3(.35,.85,.5))),0.)+.12*max(dot(n,normalize(vec3(-.5,.2,-.8))),0.);
  if(k==2) c*=.86+.14*step(.5,fract(sin(dot(floor(w.xz/2.6),vec2(12.99,78.23)))*43758.5));
  o=vec4(mix(c*l*(1.+.75*day),sky,smoothstep(1500.,4600.,far)),1.);
}`;
const SEA_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; uniform vec3 eye; uniform float day,solid,draft,reach; out vec4 o;
void main(){
  float r=length(w.xz)/reach, d=length(eye-w); vec2 g=abs(fract(w.xz/20.-.5)-.5)*20.;
  float line=1.-smoothstep(0.,max(d*.0016,.06),min(g.x,g.y));
  o=vec4(mix(mix(reach>1000.?vec3(.045,.15,.19):vec3(.05,.12,.14),vec3(.5,.69,.76),day),mix(vec3(.2,.34,.37),vec3(.3,.49,.57),day),line*.45*(1.-smoothstep(300.,900.,d))),(eye.y>draft?(reach>1000.?.84:.72):.3)*(1.-smoothstep(.25,1.,r)));
}`;

class Renderer {
  constructor(canvas) {
    const g = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!g) throw new Error('This browser has no WebGL 2, which the 3D view needs.');
    this.g = g; this.canvas = canvas; this.count = 0; this.ghosts = 0; this.solid = false; this.light = false;
    this.box = this.program(BOX_VS, BOX_FS); this.hull = this.program(HULL_VS, HULL_FS); this.sea = this.program(HULL_VS, SEA_FS); this.land = this.program(PORT_VS, PORT_FS);
    const f = [];
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      const n = [0, 0, 0]; n[a] = s;
      const quad = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, -.5], [.5, .5], [-.5, .5]];
      for (const [u, v] of (s > 0 ? quad : quad.map(([u, v]) => [v, u]))) {
        const p = [0, 0, 0]; p[a] = s / 2; p[(a + 1) % 3] = u; p[(a + 2) % 3] = v; f.push(...p, ...n);
      }
    }
    this.cube = this.buffer(new Float32Array(f));
    this.solids = this.instances(); this.wires = this.instances();
    this.hullVao = this.mesh(); this.seaVao = this.mesh(); this.landVao = this.mesh([[0, 3], [1, 3], [2, 1]], 28); this.gear = this.instances(); this.gears = 0;
    // `port` is off, or how high chart datum lies above the keel and the tide above datum.
    this.port = null;
  }
  program(vs, fs) {
    const g = this.g, p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
      const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x);
      if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x));
      g.attachShader(p, x);
    }
    g.linkProgram(p);
    const u = {}; for (const n of ['m', 'eye', 'solid', 'draft', 'up', 'tide', 'reach', 'sky', 'day']) u[n] = g.getUniformLocation(p, n);
    return { p, u };
  }
  buffer(data) { const g = this.g, b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); if (data) g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW); return b; }
  layout(parts, stride, div) { const g = this.g; let o = 0; for (const [i, n] of parts) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, stride, o); g.vertexAttribDivisor(i, div); o += n * 4; } }
  instances() {
    const g = this.g, vao = g.createVertexArray(); g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, this.cube); this.layout([[0, 3], [1, 3]], 24, 0);
    const b = this.buffer(); this.layout([[2, 3], [3, 3], [4, 4]], 40, 1); g.bindVertexArray(null);
    return { vao, b };
  }
  mesh(parts = [[0, 3], [1, 3]], stride = 24) {
    const g = this.g, vao = g.createVertexArray(); g.bindVertexArray(vao);
    const b = this.buffer(); this.layout(parts, stride, 0);
    const e = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, e); g.bindVertexArray(null);
    return { vao, b, e, n: 0 };
  }
  setMesh(m, v, i) { const g = this.g; g.bindVertexArray(m.vao); g.bindBuffer(g.ARRAY_BUFFER, m.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(v), g.STATIC_DRAW); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint32Array(i), g.STATIC_DRAW); g.bindVertexArray(null); m.n = i.length; }
  setShip(layout) {
    this.draft = layout.draft; this.setMesh(this.hullVao, layout.hull.vertices, layout.hull.indexes);
    const y = layout.draft, s = 3000; this.setMesh(this.seaVao, [-s, y, -s, 0, 1, 0, s, y, -s, 0, 1, 0, s, y, s, 0, 1, 0, -s, y, s, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
  }
  setPort(scene) {
    const g = this.g; this.setMesh(this.landVao, scene.vertices, scene.indexes);
    g.bindBuffer(g.ARRAY_BUFFER, this.gear.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(scene.boxes), g.STATIC_DRAW); this.gears = scene.boxes.length / 10;
  }
  // Ten numbers a box: centre, size, colour, alpha code.
  setBoxes(solid, ghost) {
    const g = this.g;
    for (const [t, d] of [[this.solids, solid], [this.wires, ghost]]) { g.bindBuffer(g.ARRAY_BUFFER, t.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(d), g.DYNAMIC_DRAW); }
    this.count = solid.length / 10; this.ghosts = ghost.length / 10;
  }
  use(p, cam) { const g = this.g; g.useProgram(p.p); g.uniformMatrix4fv(p.u.m, false, cam.subarray(0, 16)); g.uniform3fv(p.u.eye, cam.subarray(16, 19)); g.uniform1f(p.u.solid, this.solid ? 1 : 0); g.uniform1f(p.u.draft, this.draft); g.uniform1f(p.u.up, 0); g.uniform3fv(p.u.sky, this.sky()); g.uniform1f(p.u.day, this.light ? 1 : 0); g.uniform1f(p.u.tide, this.port?.tide ?? 0); g.uniform1f(p.u.reach, this.port ? 2900 : 900); }
  sky() { return this.light ? [.875, .918, .933] : [.047, .063, .067]; }
  draw(cam, showHull) {
    const g = this.g, c = this.canvas; g.viewport(0, 0, c.width, c.height); g.clearColor(...this.sky(), 1); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.enable(g.DEPTH_TEST); g.disable(g.BLEND); g.enable(g.CULL_FACE); this.use(this.box, cam);
    g.bindVertexArray(this.solids.vao); g.drawArraysInstanced(g.TRIANGLES, 0, 36, this.count);
    const port = showHull && this.port;
    if (port) { g.uniform1f(this.box.u.up, port.up); g.bindVertexArray(this.gear.vao); g.drawArraysInstanced(g.TRIANGLES, 0, 36, this.gears); }
    g.disable(g.CULL_FACE);
    if (port) { this.use(this.land, cam); g.uniform1f(this.land.u.up, port.up); g.bindVertexArray(this.landVao.vao); g.drawElements(g.TRIANGLES, this.landVao.n, g.UNSIGNED_INT, 0); }
    const hull = () => { this.use(this.hull, cam); g.bindVertexArray(this.hullVao.vao); g.drawElements(g.TRIANGLES, this.hullVao.n, g.UNSIGNED_INT, 0); };
    if (showHull && this.solid) hull();
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false);
    this.use(this.box, cam); g.bindVertexArray(this.wires.vao); g.drawArraysInstanced(g.TRIANGLES, 0, 36, this.ghosts);
    this.use(this.sea, cam); g.bindVertexArray(this.seaVao.vao); g.drawElements(g.TRIANGLES, 6, g.UNSIGNED_INT, 0);
    if (showHull && !this.solid) hull();
    g.bindVertexArray(null);
  }
}
