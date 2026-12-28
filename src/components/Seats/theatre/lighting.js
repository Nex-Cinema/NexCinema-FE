import * as THREE from 'three';
import { projectionColumns, projectionRows } from './projectionGrid.js';

// The room is rebuilt from the seat grid. Analytic light pools keep sconces,
// steps and the projection in sync without a shadow map per fixture.
export function theatreLights({ room, screen }) {
  const bays = Math.max(4, Math.round(room.depth / 3.2));
  return {
    house: { value: 1 },
    film: { value: false },
    bounce: { value: true },
    zones: { value: null },
    projection: { value: new THREE.Color(0.58, 0.72, 1) },
    auditorium: { value: new THREE.Vector4(room.width / 2, room.height, room.frontZ, room.depth) },
    bank: { value: new THREE.Vector4(room.bankWidth / 2, room.back, room.rise, room.depth / bays) },
    screenSize: {
      value: new THREE.Vector4(screen.width / 2, screen.height / 2, screen.position.y, screen.position.z),
    },
  };
}

const common = `
  uniform float house;
  uniform vec3 projection;
  uniform bool film;
  uniform bool bounce;
  uniform sampler2D zones;
  uniform vec4 auditorium;
  uniform vec4 bank;
  uniform vec4 screenSize;
  varying vec3 point;
  varying vec3 surfaceNormal;
  varying vec3 tint;
  varying vec3 local;
`;

const vertexShader =
  common +
  `
  #ifdef RECLINER
    attribute float accent;
    varying float fabric;
    varying float selected;
  #else
    attribute float finish;
    varying float type;
  #endif
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.);
    point = world.xyz;
    local = position;
    vec3 n = normal;
    #ifdef RECLINER
      // The shell has vertex-baked occlusion. Only red upholstery is dyed
      // per instance. Hardware, piping and the cup rims keep their finish.
      fabric = float(color.r > 3. * color.g);
      selected = accent;
      tint = mix(color.rgb, instanceColor * color.r * 1.6, fabric);
    #else
      type = finish;
      tint = instanceColor;
      mat3 m = mat3(instanceMatrix);
      n /= vec3(dot(m[0],m[0]), dot(m[1],m[1]), dot(m[2],m[2]));
    #endif
    surfaceNormal = normalize(mat3(modelMatrix * instanceMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader =
  common +
  `
  #ifdef RECLINER
    varying float fabric;
    varying float selected;
  #else
    varying float type;
  #endif

  float grain(vec2 p) {
    return fract(52.982 * fract(dot(p, vec2(.06711056, .00583715)))) - .5;
  }

  vec3 projectedLight(vec3 color) {
    float peak = max(color.r, max(color.g, color.b));
    float low = min(color.r, min(color.g, color.b));
    // Amplify saturated colors without adding white to the reflected light.
    return color + (color - low) * (.58 * (peak - low) / max(peak, .02));
  }

  void main() {
    vec3 n = normalize(surfaceNormal);
    vec3 v = normalize(cameraPosition - point);
    float width = auditorium.x;
    float height = auditorium.y;
    float side = width - abs(point.x);
    float screenDist = max(0., point.z - screenSize.w);
    float aisle = abs(point.x) - bank.x;
    float level = bank.z * clamp((point.z + bank.y) / max(.01, 2. * bank.y), 0., 1.);
    float lampX = mod(point.z - auditorium.z, bank.w) - bank.w * .5;
    float lampY = point.y - level * .7 - 2.12;
    vec3 amber = vec3(1., .48, .205);
    vec3 warm = vec3(1., .74, .57);
    vec3 L = normalize(vec3(-point.x * .6, screenSize.z - point.y, -screenDist));
    float facing = max(0., dot(n, L));
    float upright = max(n.y, 0.);
    float falloff = 1. / (1. + .06 * screenDist * screenDist);
    float noise = grain(gl_FragCoord.xy);
    // Dark-adapt the room, never the film. Keep a little more reflected
    // colour close to the screen than on the rear wall and back rows.
    float exposure = mix(.065 + .065*falloff, 1., house);
    // Approximate a finite luminous screen with a grid of patches. Evaluate
    // the projected solid angle and receiver normal in world coordinates.
    vec3 energy = vec3(0.), radiance = vec3(0.);
    vec3 roomWash = vec3(0.);
    vec3 spill = film ? vec3(0.) : projection;
    if (film && bounce) {
      const vec2 tileCount = vec2(${projectionColumns}., ${projectionRows}.);
      const float tileAreaFraction = 1. / (tileCount.x * tileCount.y);
      float patchArea = 4.*screenSize.x*screenSize.y*tileAreaFraction;
      for (int i=0; i<${projectionColumns * projectionRows}; i++){
        vec2 uv = (vec2(float(i%${projectionColumns}), float(i/${projectionColumns})) + .5) / tileCount;
        vec3 c = texture2D(zones,uv).rgb;
        vec2 center=(uv*2.-1.)*screenSize.xy;
        vec3 d=vec3(center.x-point.x, center.y+screenSize.z-point.y,-screenDist);
        float inv=inversesqrt(dot(d,d)+.01);
        float weight=(patchArea*0.31831)*screenDist*inv/(dot(d,d)+patchArea*.31831);
        energy+=c*weight*max(dot(n,d*inv),0.);
        radiance+=c*weight;
        roomWash+=c*tileAreaFraction;
      }
      energy = projectedLight(energy);
      radiance = projectedLight(radiance);
      roomWash = projectedLight(roomWash);
      vec2 halfTile = .5 / tileCount;
      vec2 nearUV=clamp(vec2(point.x,point.y-screenSize.z)/(2.*screenSize.xy)+.5,halfTile,1.-halfTile);
      vec3 edgeColor=projectedLight(texture2D(zones,nearUV).rgb);
      vec3 brightSpill = radiance*4.6 + edgeColor*1.2*exp(-.32*screenDist);
      // Compress highlights together to preserve the hue of the brightest spill.
      spill = brightSpill / (1. + .38*max(brightSpill.r, max(brightSpill.g, brightSpill.b)));
      // The projector stays bright when the room lamps are switched off.
      float reflected = mix(.62, 1.25, house) / exposure;
      energy *= reflected;
      radiance *= reflected;
      spill *= reflected;
      // Soft secondary bounce reaches surfaces that face away from the screen,
      // such as the visible seat backs. Keep it strongest near the front.
      float indirect = (.22 + .78/(1. + .037*screenDist*screenDist)) / exposure;
      roomWash = mix(roomWash, edgeColor, .22) * indirect;
    }
    vec3 result;
    #ifdef RECLINER
      vec3 s = normalize(vec3(-.55, 1., .38));
      float up = max(0., dot(n, s));
      float heightAO = smoothstep(.12, 1.14, local.y);
      float rim = 1. - max(dot(n,v), 0.);
      rim *= rim;
      float screenLight = (facing + upright * .42) * (falloff * .90 + .14);
      vec3 illumination = mix(vec3(.021,.018,.029),vec3(.26,.21,.23),house)
        + warm * up * (.08 + house * .38)
        + (!film ? spill*screenLight : energy*3.4 + radiance*(.17+.12*upright));
      illumination += amber * (exp(-side * .72) * .75) * max(dot(n,normalize(vec3(sign(point.x),.7,0.))),0.);
      vec3 coat = mix(vec3(1.),vec3(1.,.62,.58),fabric);
      vec3 reflectLight = normalize(v+L);
      float gloss = pow(max(dot(reflectLight,n),0.),mix(32.,13.,fabric));
      float key = pow(max(dot(normalize(v+s),n),0.),24.);
      vec3 spec = ((.075*gloss + rim*.13) * spill * (.5+falloff) + warm*key*(.014+.027*house));
      result = (tint*illumination + coat * spec * (.22+.78*heightAO))
        * (.42+.58*heightAO);
      if (film){
        result+=spill*(.024+rim*.105+upright*.048)*(.1+.9*heightAO)+energy*.065;
      }
      result *= 1. + noise * .14;
      #ifdef AUDIENCE
        float halo = pow(rim, 4.);
        result = tint * (.018 + house*.044 + facing*.23)
          + spill * (halo*.23 + .002*upright) * (1. + noise*.33)
          + amber * .012 * abs(n.x) * rim;
      #endif
      result += roomWash * (.047 + .04*heightAO) * (1. + noise*.12);
      result *= exposure;
      result += selected * fabric * (vec3(.27,.022,.008) + rim*vec3(.72,.27,.1));
    #else
      vec3 ambience = vec3(.034,.032,.052)+house*vec3(.148,.139,.147);
      vec3 screenLight = !film ? spill*(facing*.55+upright*.085+.102)*falloff : energy*4.+radiance*.19;
      float sconce = exp(-abs(lampX)*1.8 - abs(lampY)*.97-max(0.,side)*1.8);
      float edge = abs(lampX) / (.14 + abs(lampY)*.65);
      float beam = exp(-edge*edge - abs(lampY)*.94 - max(0.,side)*4.) * smoothstep(.03,.5,abs(lampY));
      float cove = exp(-max(side,0.)*1.65 - abs(height-point.y)*3.2);
      vec3 light = ambience + screenLight + warm * ((sconce*1.8 + beam*2.56 + cove*1.2)*house);
      light *= .56 + .44 * max(dot(n, normalize(vec3(-sign(point.x),1.,.25))),0.);
      result = tint * light;
      if (film) result += energy*.12 + radiance*.036;
      if (type > .5 && type < 1.5) {
        // Directional carpet texture, edge falloff and reflected stair lights.
        float walkway = smoothstep(-.16,.12,aisle);
        float pool = exp(-abs(aisle-.65)*2.8);
        float stepLight = exp(-abs(fract((point.z+bank.y)/.69)-.02)*7.);
        float weave = (sin(point.z*205.)*sin(point.x*202.))*.055;
        float edgeAO = .4 + .6*smoothstep(0.,.48,side);
        float footprint = .56 + .44*smoothstep(-.2,.0,aisle);
        result *= (1. + weave + noise*.22)*edgeAO*footprint;
        result += amber * (.023+house*.014) * pool * (.45+stepLight);
        result += spill * (.075*falloff)*exp(-.13*point.x*point.x)*(1.+walkway*.1);
      } else if (type > 1.5 && type < 2.5) {
        // Perforated wall fabric and warm, double-ended wall washers.
        float rib = sin(point.z*90.);
        result *= 1. + (.13*rib + noise*.14);
        result += amber * (.106*beam + .057*sconce + .047*cove) * house;
        result *= .40+.60*smoothstep(.0,.86,point.y-level);
      } else if (type > 3.5 && type < 4.5) {
        vec2 q = abs(vec2(point.x,point.y-screenSize.z))-screenSize.xy;
        result += spill * .135 * exp(-length(max(q,0.))*4.2);
      } else if (type > 4.5 && type < 5.5) {
        float velvet = .46 + .54*smoothstep(-.86,1.,sin(point.x*39.));
        result = tint * (.06+house*.25 + .31*upright) * velvet;
        result += spill * vec3(.045,.028,.034) * (1.-smoothstep(0.,1.25,abs(point.x)-screenSize.x));
      }
      float textureShade = .68 + .32 * max(dot(n, normalize(vec3(-sign(point.x),1.,.25))),0.);
      result += roomWash * .105 * textureShade * (1. + noise*.12);
      result *= exposure;
      // Step markers and the lens stay visible. Wall and ceiling lamps
      // follow the house circuit all the way to black.
      if (type > 2.5 && type < 3.5) result = tint * mix(.038, 1.4, house);
      if (type > 5.5) result = tint * (1.4 * house);
    #endif
    gl_FragColor = vec4(result,1.);
    #include <colorspace_fragment>
  }
`;

export const theatreMaterial = (uniforms, chairs = false) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    vertexColors: chairs,
    defines: chairs ? { RECLINER: 1 } : {},
  });
