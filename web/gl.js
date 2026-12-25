// The WebGL2 side: draws what the Blood core lays out. No scene logic lives here.
// Each thing is placed by `pose`: x, y, z and its heading, seen from the ship on screen. `sun` turns the
// light the other way, so it stays put while that ship swings.
const TURN = `#version 300 es
vec3 turn(vec3 v,float a){ float c=cos(a), s=sin(a); return vec3(v.x*c-v.z*s,v.y,v.x*s+v.z*c); }`;
const BOX_VS = TURN + `
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec3 at; layout(location=3) in vec3 size; layout(location=4) in vec4 tint; layout(location=5) in float yaw;
uniform mat4 m; uniform vec4 pose; uniform float sun; out vec3 q; flat out vec3 nn; flat out vec3 ln; flat out vec3 sz; flat out vec4 c; out vec3 w;
void main(){ q=p; nn=n; ln=turn(n,yaw+pose.w-sun); sz=size; c=tint; w=turn(at+turn(p*size,yaw),pose.w)+pose.xyz; gl_Position=m*vec4(w,1.); }`;
// tint.a: 1 container, 2 selected container, 3 plain structure, below 1 a ghost drawn as edges.
const BOX_FS = `#version 300 es
precision highp float; in vec3 q; flat in vec3 nn; flat in vec3 ln; flat in vec3 sz; flat in vec4 c; in vec3 w; uniform vec3 eye,sky; uniform float day; out vec4 o;
void main(){
  vec3 a=abs(nn), d=(.5-abs(q))*sz; float e=a.x>.5?min(d.y,d.z):a.y>.5?min(d.x,d.z):min(d.x,d.y);
  float far=length(eye-w), px=max(length(vec2(dFdx(e),dFdy(e))),far*.0009), edge=(1.-smoothstep(.04,.04+px*1.6,e))*min(1.,.22/px);
  if(c.a<.95){ if(edge<.05) discard; o=vec4(c.rgb,c.a*edge); return; }
  float l=.52+.36*max(dot(ln,normalize(vec3(.35,.85,.5))),0.)+.14*max(dot(ln,normalize(vec3(-.5,.2,-.8))),0.);
  vec3 col=c.rgb;
  if(c.a<2.5){
    float k=a.x>.5?q.z*sz.z:q.x*sz.x, rib=smoothstep(-.2,.2,sin(k*22.));
    if(a.y<.5) l*=1.-.13*rib*clamp(1.-far/170.,0.,1.);
    col=mix(col,col*.32,edge*.8);
  } else col=mix(col,col*.65,edge*.6);
  if(c.a>1.5&&c.a<2.5){ l=1.12; col=mix(c.rgb,vec3(1.,.93,.6),.3+.7*(1.-smoothstep(.1,.22,e))); }
  float haze=smoothstep(2500.,8000.,far); o=vec4(mix(col*l,sky,haze),1.);
}`;
const HULL_VS = TURN + `
layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 m; uniform vec4 pose; uniform float sun; out vec3 nn; out vec3 ln; out vec3 w; out vec3 q;
void main(){ nn=turn(n,pose.w); ln=turn(n,pose.w-sun); q=p; w=turn(p,pose.w)+pose.xyz; gl_Position=m*vec4(w,1.); }`;
const HULL_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 ln; in vec3 w; in vec3 q; uniform vec3 eye; uniform float day,solid,draft; out vec4 o;
void main(){
  vec3 n=normalize(nn), v=normalize(eye-w); float d=dot(n,v), f=pow(max(1.-sqrt(d*d+.06),0.),2.);
  vec3 paint=q.y<draft?vec3(.55,.17,.13):q.y<draft+.45?vec3(.86):vec3(.11,.2,.25);
  vec3 s=normalize(ln); float l=.5+.6*max(dot(s,normalize(vec3(.35,.75,.55))),0.)+.18*max(-s.z,0.);
  o=solid>.5?vec4(paint*l,1.):vec4(mix(paint*1.5,mix(vec3(.62,.8,.85),vec3(.13,.27,.33),day),f),.1+.42*f);
}`;
// The port, in metres above chart datum. What floats rises with the tide.
const PORT_VS = TURN + `
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float paint;
uniform mat4 m; uniform vec4 pose; uniform float tide,sun; out vec3 nn; out vec3 w; out vec3 q; flat out int k;
void main(){ nn=turn(n,pose.w-sun); q=p; w=turn(p,pose.w)+pose.xyz; w.y+=paint>=100.?tide:0.; k=int(mod(paint,100.)+.5); gl_Position=m*vec4(w,1.); }`;
const PORT_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; in vec3 q; flat in int k; uniform vec3 eye,sky; uniform float day; out vec4 o;
const vec3 T[21]=vec3[21](vec3(.36,.36,.34),vec3(.47,.46,.43),vec3(.3,.29,.28),vec3(.5,.52,.52),vec3(.66,.66,.62),vec3(.2,.21,.22),vec3(.24,.28,.31),vec3(.56,.58,.58),vec3(.36,.4,.42),vec3(.8,.76,.6),vec3(.74,.6,.24),vec3(.46,.4,.28),vec3(.1,.3,.62),vec3(.06,.42,.27),vec3(.74,.52,.12),vec3(.5,.52,.55),vec3(.3,.37,.43),vec3(.72,.73,.72),vec3(.84,.67,.32),vec3(.47,.25,.19),vec3(.22,.22,.24));
void main(){
  vec3 n=normalize(nn), c=T[k]; float far=length(eye-w), l=.55+.42*max(dot(n,normalize(vec3(.35,.85,.5))),0.)+.12*max(dot(n,normalize(vec3(-.5,.2,-.8))),0.);
  if(k==2||k==20) c*=.86+.14*step(.5,fract(sin(dot(floor(q.xz/2.6),vec2(12.99,78.23)))*43758.5));
  o=vec4(mix(c*l*(1.+.75*day),sky,smoothstep(2500.,8000.,far)),1.);
}`;
const SEA_FS = `#version 300 es
precision highp float; in vec3 nn; in vec3 w; in vec3 q; uniform vec3 eye; uniform float day,solid,draft,reach; out vec4 o;
void main(){
  float r=length(q.xz)/reach, d=length(eye-w); vec2 g=abs(fract(q.xz/20.-.5)-.5)*20.;
  float line=1.-smoothstep(0.,max(d*.0016,.06),min(g.x,g.y));
  o=vec4(mix(mix(reach>1000.?vec3(.045,.15,.19):vec3(.05,.12,.14),vec3(.5,.69,.76),day),mix(vec3(.2,.34,.37),vec3(.3,.49,.57),day),line*.45*(1.-smoothstep(300.,900.,d))),(eye.y>draft?(reach>1000.?.84:.72):.3)*(1.-smoothstep(reach>1000.?.6:.25,1.,r)));
}`;

class Renderer {
  constructor(canvas) {
    const g = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!g) throw new Error('This browser has no WebGL 2, which the 3D view needs.');
    this.g = g; this.canvas = canvas; this.solid = false; this.light = false;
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
    this.seaVao = this.mesh(); this.landVao = this.portMesh(); this.gear = this.instances(); this.up = this.instances(); this.down = this.instances(); this.lorries = this.instances([5, 1]);
    const s = 7000; this.setMesh(this.seaVao, [-s, 0, -s, 0, 1, 0, s, 0, -s, 0, 1, 0, s, 0, s, 0, 1, 0, -s, 0, s, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
    // What to draw: `ships` with their poses, the ship on screen, and the port's pose and tide or null.
    this.ships = []; this.ship = null; this.port = null;
  }
  program(vs, fs) {
    const g = this.g, p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
      const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x);
      if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x));
      g.attachShader(p, x);
    }
    g.linkProgram(p);
    const u = {}; for (const n of ['m', 'eye', 'solid', 'draft', 'pose', 'sun', 'tide', 'reach', 'sky', 'day']) u[n] = g.getUniformLocation(p, n);
    return { p, u };
  }
  buffer(data) { const g = this.g, b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); if (data) g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW); return b; }
  layout(parts, stride, div) { const g = this.g; let o = 0; for (const [i, n] of parts) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, stride, o); g.vertexAttribDivisor(i, div); o += n * 4; } }
  // `more` holds the parts a box has after the usual ten numbers.
  instances(...more) {
    const g = this.g, vao = g.createVertexArray(); g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, this.cube); this.layout([[0, 3], [1, 3]], 24, 0);
    const b = this.buffer(); const wide = 10 + more.length; this.layout([[2, 3], [3, 3], [4, 4], ...more], wide * 4, 1); g.bindVertexArray(null);
    return { vao, b, n: 0, wide };
  }
  mesh(parts = [[0, 3], [1, 3]], stride = 24) {
    const g = this.g, vao = g.createVertexArray(); g.bindVertexArray(vao);
    const b = this.buffer(); this.layout(parts, stride, 0);
    const e = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, e); g.bindVertexArray(null);
    return { vao, b, e, n: 0 };
  }
  portMesh() { return this.mesh([[0, 3], [1, 3], [2, 1]], 28); }
  setMesh(m, v, i) { const g = this.g; g.bindVertexArray(m.vao); g.bindBuffer(g.ARRAY_BUFFER, m.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(v), g.STATIC_DRAW); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint32Array(i), g.STATIC_DRAW); g.bindVertexArray(null); m.n = i.length; }
  setInstances(t, d, how) { const g = this.g; g.bindBuffer(g.ARRAY_BUFFER, t.b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(d), how ?? g.STATIC_DRAW); t.n = d.length / t.wide; }
  addShip() { return { solids: this.instances(), wires: this.instances(), hull: this.mesh(), lines: this.portMesh(), draft: 0, pose: [0, 0, 0, 0], moored: false }; }
  dropShip(s) { const g = this.g; for (const m of [s.solids, s.wires, s.hull, s.lines]) { g.deleteVertexArray(m.vao); g.deleteBuffer(m.b); if (m.e) g.deleteBuffer(m.e); } }
  setHull(s, layout) { s.draft = layout.draft; this.setMesh(s.hull, layout.hull.vertices, layout.hull.indexes); }
  setPort(scene) { this.setMesh(this.landVao, scene.vertices, scene.indexes); this.setInstances(this.gear, scene.boxes); this.setInstances(this.up, scene.up); this.setInstances(this.down, scene.down); }
  // Ten numbers a box: centre, size, colour, alpha code.
  setBoxes(s, solid, ghost) { this.setInstances(s.solids, solid, this.g.DYNAMIC_DRAW); this.setInstances(s.wires, ghost, this.g.DYNAMIC_DRAW); }
  use(p, cam) { const g = this.g; g.useProgram(p.p); g.uniformMatrix4fv(p.u.m, false, cam.subarray(0, 16)); g.uniform3fv(p.u.eye, cam.subarray(16, 19)); g.uniform1f(p.u.solid, this.solid ? 1 : 0); g.uniform1f(p.u.draft, this.ship.draft); g.uniform4fv(p.u.pose, [0, 0, 0, 0]); g.uniform1f(p.u.sun, this.port?.pose[3] ?? 0); g.uniform3fv(p.u.sky, this.sky()); g.uniform1f(p.u.day, this.light ? 1 : 0); g.uniform1f(p.u.tide, this.port?.tide ?? 0); g.uniform1f(p.u.reach, this.port ? 6500 : 900); }
  sky() { return this.light ? [.875, .918, .933] : [.047, .063, .067]; }
  draw(cam, showHull) {
    const g = this.g, c = this.canvas; g.viewport(0, 0, c.width, c.height); g.clearColor(...this.sky(), 1); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    const port = showHull && this.port, ships = port ? this.ships : [this.ship];
    const boxes = (t, pose) => { if (!t.n) return; g.uniform4fv(this.box.u.pose, pose); g.bindVertexArray(t.vao); g.drawArraysInstanced(g.TRIANGLES, 0, 36, t.n); };
    const mesh = (p, m, pose) => { g.uniform4fv(p.u.pose, pose); g.bindVertexArray(m.vao); g.drawElements(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0); };
    g.enable(g.DEPTH_TEST); g.disable(g.BLEND); g.enable(g.CULL_FACE); this.use(this.box, cam);
    for (const s of ships) boxes(s.solids, s.pose);
    if (port) { boxes(this.gear, port.pose); boxes(this.lorries, port.pose); boxes(port.working ? this.down : this.up, port.pose); }
    g.disable(g.CULL_FACE);
    if (port) { this.use(this.land, cam); mesh(this.land, this.landVao, port.pose); for (const s of ships) if (s.moored) mesh(this.land, s.lines, port.pose); }
    const hulls = () => { this.use(this.hull, cam); for (const s of ships) { g.uniform1f(this.hull.u.draft, s.draft); mesh(this.hull, s.hull, s.pose); } };
    if (showHull && this.solid) hulls();
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false);
    this.use(this.box, cam); for (const s of ships) boxes(s.wires, s.pose);
    this.use(this.sea, cam); mesh(this.sea, this.seaVao, port ? [port.pose[0], this.ship.draft, port.pose[2], port.pose[3]] : [0, this.ship.draft, 0, 0]);
    if (showHull && !this.solid) hulls();
    g.bindVertexArray(null);
  }
}
