import * as THREE from 'three';
import { projectionColumns, projectionRows } from './projectionGrid.js';

// Both the curved panel and the light sampler use the same SDR frame,
// transfer function and aspect fit. Preserve the full film, including black bars.
const sample = `
  uniform sampler2D stream;
  uniform vec2 fit;
  vec3 frameAt(vec2 screenUV) {
    vec2 p = (screenUV - .5) * fit + .5;
    if (any(lessThan(p,vec2(0.))) || any(greaterThan(p,vec2(1.)))) return vec3(0.);
    return sRGBTransferEOTF(texture2D(stream,p)).rgb;
  }
`;
const quadVS = `
  varying vec2 st;
  void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}
`;
const passFS =
  sample +
  `
  varying vec2 st;
  uniform sampler2D previous;
  uniform float blend;
  void main() {
    vec3 sum=vec3(0.);
    vec2 region=floor(gl_FragCoord.xy);
    // Sixteen samples per tile keep the total sample count at 512 per frame.
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
      vec2 p=(region+(vec2(float(i),float(j))+.5)/4.)/vec2(${projectionColumns}.,${projectionRows}.);
      // Give the simulated projector more range in ordinary graded footage.
      // Keep black frames dark and apply the lift only to the room sampler.
      vec3 signal=clamp((frameAt(p)-.004)/.996,0.,1.);
      sum+=pow(signal,vec3(.68));
    }
    gl_FragColor=vec4(mix(texture2D(previous,st).rgb,sum/16.,blend),1.);
  }`;
const panelVS = `
  varying vec2 st;
  void main(){st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const panelFS =
  sample +
  `
  varying vec2 st;
  void main(){
    gl_FragColor=vec4(frameAt(st),1.);
    #include <colorspace_fragment>
  }`;

export function videoProjection(mesh, screen, lights, invalidate) {
  const original = mesh.material;
  const camera = new THREE.Camera(),
    scene = new THREE.Scene();
  const uniforms = {
    stream: { value: null },
    fit: { value: new THREE.Vector2(1, 1) },
    previous: { value: null },
    blend: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: panelVS, fragmentShader: panelFS });
  const shader = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: quadVS,
    fragmentShader: passFS,
    depthWrite: false,
    depthTest: false,
  });
  const surface = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(surface, shader);
  quad.frustumCulled = false;
  scene.add(quad);
  // A pair of tiny render targets retains the previous light field. Never
  // sample from the target being written or read the trailer back onto the CPU.
  const targets = [0, 1].map(
    () =>
      new THREE.WebGLRenderTarget(projectionColumns, projectionRows, {
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      }),
  );
  let video = null,
    texture = null,
    callback = null,
    next = 0,
    active = true,
    last = -1,
    dirty = false,
    reset = true,
    frameTime = 0,
    previousSize = '',
    playingFallback = false;
  const mark = (time, info) => {
    if (!video) return;
    frameTime = info?.mediaTime ?? video.currentTime;
    dirty = true;
    invalidate();
  };
  const changing = () => {
    reset = true;
  };
  const gone = () => {
    texture?.dispose();
    texture = null;
    uniforms.stream.value = null;
    mesh.material = original;
    lights.film.value = false;
    lights.zones.value = null;
    previousSize = '';
    last = -1;
    dirty = false;
    reset = true;
    invalidate();
  };
  const onSeek = () => {
    reset = true;
    mark();
  };
  const triggered = () => {
    if (!video || 'requestVideoFrameCallback' in video) return;
    playingFallback = !video.paused && !video.ended;
    mark();
  };
  const listen = {
    seeked: onSeek,
    seeking: changing,
    loadeddata: mark,
    resize: onSeek,
    pause: triggered,
    playing: triggered,
    play: triggered,
    ended: triggered,
    emptied: gone,
    error: gone,
  };
  const release = () => {
    if (video) {
      if (callback !== null) video.cancelVideoFrameCallback(callback);
      for (const [name, fn] of Object.entries(listen)) video.removeEventListener(name, fn);
      video.pause();
    }
    callback = null;
    video = null;
    playingFallback = false;
    gone();
  };
  function attach(element) {
    if (element === video) return;
    release();
    if (!element) return;
    video = element;
    for (const [name, fn] of Object.entries(listen)) element.addEventListener(name, fn);
    // VideoTexture tracks uploads. Our viewer renders on demand and needs
    // a separate notification to draw even when the camera is at rest.
    if ('requestVideoFrameCallback' in element) {
      const schedule = (time, info) => {
        if (element !== video) return;
        mark(time, info);
        callback = element.requestVideoFrameCallback(schedule);
      };
      callback = element.requestVideoFrameCallback(schedule);
    } else triggered();
    if (element.readyState >= 2) mark();
  }
  return {
    attach,
    setBounce(enabled) {
      if (active === enabled) return;
      active = enabled;
      reset = true;
      if (video) mark();
    },
    update(renderer) {
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.error) return;
      if (playingFallback) {
        frameTime = video.currentTime;
        dirty ||= frameTime !== last;
        invalidate();
      }
      if (!dirty) return;
      dirty = false;
      const size = video.videoWidth + 'x' + video.videoHeight;
      if (previousSize !== size) {
        texture?.dispose();
        texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.SRGBColorSpace;
        const ratio = (screen.aspectRatio * video.videoHeight) / video.videoWidth;
        uniforms.fit.value.set(Math.max(1, ratio), Math.max(1, 1 / ratio));
        uniforms.stream.value = texture;
        previousSize = size;
        reset = true;
      }
      texture.needsUpdate = true;
      mesh.material = material;
      lights.film.value = true;
      lights.bounce.value = active;
      const delta = frameTime - last;
      if (active && (reset || Math.abs(delta) > 0.0001)) {
        uniforms.previous.value = targets[1 - next].texture;
        // Smooth rapid changes over 85 ms of movie time, but a seek, restart
        // or long stall must show the new scene without light from the old one.
        uniforms.blend.value =
          reset || delta <= 0 || delta > 0.45 ? 1 : 1 - Math.exp(-Math.min(delta, 0.16) / 0.085);
        const prev = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(targets[next]);
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(prev);
        }
        lights.zones.value = targets[next].texture;
        next = 1 - next;
        reset = false;
      }
      last = frameTime;
    },
    dispose() {
      release();
      targets.forEach(t => t.dispose());
      shader.dispose();
      material.dispose();
      surface.dispose();
    },
  };
}
