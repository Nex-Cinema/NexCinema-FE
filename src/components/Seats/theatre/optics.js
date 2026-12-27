import * as THREE from 'three';

// Soft falloff around the physical light sources. Camera-facing quads use
// depth testing, so a hidden lamp never shines over a nearer chair.
export function addPracticalLights(group, locations, lights) {
  const geometry = new THREE.PlaneGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: lights,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    transparent: true,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv = uv-.5;
        vec4 origin = modelViewMatrix * instanceMatrix[3];
        origin.xy += position.xy * vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        gl_Position = projectionMatrix * origin;
      }
    `,
    fragmentShader: `
      uniform float house;
      varying vec2 vUv;
      void main() {
        float r = length(vUv)*2.;
        float glow = pow(max(0.,1.-r),3.5);
        gl_FragColor=vec4(1.,.6,.29,glow*(.105+.345*house));
      }
    `,
  });
  const glow = new THREE.InstancedMesh(geometry, material, locations.length);
  const matrix = new THREE.Matrix4();
  locations.forEach(([x, y, z, w, h], i) => {
    matrix.makeScale(w, h, 1).setPosition(x, y, z);
    glow.setMatrixAt(i, matrix);
  });
  group.add(glow);
}

// Integrate a few samples through the projection frustum, concentrating the
// light near the lens. Only the small faces enclosing the beam are shaded.
export function addProjectionBeam(parent, room, screen, uniforms) {
  const { backZ, height } = room;
  const origin = new THREE.Vector3(0, height - 0.93, backZ - 0.34);
  const end = new THREE.Vector3().copy(screen.position);
  const direction = new THREE.Vector3().subVectors(end, origin).normalize();
  const shader = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      source: { value: origin },
      axis: { value: direction },
    },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 world;
      void main(){
        world=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform vec3 source;
      uniform vec3 axis;
      uniform float house;
      uniform vec4 screenSize;
      uniform vec3 projection;
      uniform bool film;
      uniform bool bounce;
      uniform sampler2D zones;
      void main(){
        vec3 ray = normalize(world-cameraPosition);
        float facing = dot(ray,axis);
        float reach=source.z-screenSize.w;
        float scatter=0.;
        for(int i=0;i<8;i++) {
          vec3 p=world-source+ray*(float(i)+.5)*.45;
          float u=clamp(-p.z/reach,0.,1.);
          vec2 off=vec2(p.x,p.y-u*(screenSize.z-source.y));
          vec2 r=abs(off)/(.055+screenSize.xy*u);
          scatter+=(1.-smoothstep(.32,1.,max(r.x,r.y))) * (1.-u) / (.2+u);
        }
        float show=1.-smoothstep(.5,.99,facing);
        float amount=scatter*.009*show*(1.-house*.53);
        vec3 beamColor=projection;
        if(film) beamColor = bounce ? texture2D(zones, vec2(.5)).rgb*1.9 : vec3(0.);
        gl_FragColor=vec4(beamColor,amount);
      }
    `,
  });
  const beam = new THREE.BufferGeometry();
  const vertices = [];
  for (const p of [origin, end]) {
    const w = p === origin ? 0.085 : screen.width * 0.5;
    const h = p === origin ? 0.056 : screen.height * 0.5;
    for (const [x, y] of [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ])
      vertices.push(x, p.y + y, p.z);
  }
  beam.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  beam.setIndex([0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const shaft = new THREE.Mesh(beam, shader);
  parent.add(shaft);
}
