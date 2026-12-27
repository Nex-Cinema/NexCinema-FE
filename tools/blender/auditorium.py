"""Build the original NexCinema recliner. Blender 4.5 LTS or its bpy Python package.

    blender --background --factory-startup --python tools/blender/auditorium.py
    # or, from an isolated Python with bpy 4.5 installed
    python tools/blender/auditorium.py

Separate single and double shells share one arm at each occupied column boundary.
Coordinates below use the stage convention (X across, Y up, -Z towards screen).
"""
import math
import os
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
asset = Path(__file__).resolve().parents[2] / 'src/assets/theatre'
asset.mkdir(exist_ok=True)
cloth = (0.57, 0.015, 0.033)
wine = (0.26, 0.007, 0.018)
piping = (0.81, 0.038, 0.052)
plastic = (0.026, 0.024, 0.030)
rubber = (0.009, 0.010, 0.013)
leather = (0.076, 0.057, 0.058)
trim = (0.33, 0.20, 0.087)
vertices, faces, colors = [], [], []


def rings(layers, rgb, closed=False):
    # Concentric sections produce a rolled seam, rather than a flat chamfer.
    count = len(layers[0])
    start = len(vertices)
    for j, layer in enumerate(layers):
        for point in layer:
            x, y, z = point
            vertices.append((x, -z, y))
            colors.append(rgb[j] if isinstance(rgb, list) else rgb)
    for j in range(len(layers) - 1 + int(closed)):
        a = start + j * count
        b = start + (j + 1) % len(layers) * count
        for k in range(count):
            n = (k + 1) % count
            faces.append((a+k, a+n, b+n, b+k))
    if not closed:
        faces.append(tuple(start+i for i in reversed(range(count))))
        faces.append(tuple(b+i for i in range(count)))


def pad(pos, size, color, radius, bevel, *, tilt=0, wrap=0, taper=0, horizontal=False,
        steps=3, seam=False, bulge=0, cup=False):
    x, y, z = pos
    w, h, d = (v / 2 for v in size)
    sections = [(-d, bevel), (-d+bevel*.32, bevel*.25), (-d+bevel, 0),
                (d-bevel, 0), (d-bevel*.27, bevel*.32), (d, bevel)]
    if steps == 1:
        sections = [sections[i] for i in (0, 2, 3, 5)]
    if seam:
        sections = [(-d*.5, bevel), (-d, 0), (d, 0), (d*.5, bevel)]
    layers = []
    for depth, inset in sections:
        perimeter = []
        for corner in range(4):
            sx = 1 if corner in (0, 3) else -1
            sy = 1 if corner < 2 else -1
            for i in range(steps+1):
                angle = math.pi / 2 * (corner + i / steps)
                u = sx * (w - radius) + (radius - inset) * math.cos(angle)
                v = sy * (h - radius) + (radius - inset) * math.sin(angle)
                u *= 1 + taper * v / h
                offset = depth + tilt * v - wrap * (u / w)**2
                if horizontal:
                    perimeter.append((x+u, y+offset, z-v))
                else:
                    perimeter.append((x+u, y+v, z+offset))
        layers.append(perimeter)
    if bulge:
        for index, sign in ((0, -1), (-1, 1)):
            inner = []
            for px, py, pz in layers[index]:
                u, v = (px-x) * .55, (py-y) * .52
                inner.append((x+u, y+v, z + sign*(d+bulge) + tilt*v - wrap*(u/w)**2))
            layers.insert(0, inner) if index == 0 else layers.append(inner)
    if cup:
        # Continue the top surface into the cup holder, right down to its
        # rubber floor. An uncut lid would show through at grazing angles.
        profile = [(.064, .618, leather), (.061, .623, trim), (.054, .623, trim),
                   (.051, .620, leather), (.049, .613, rubber), (.044, .571, rubber)]
        count = len(layers[0])
        tones = [color] * len(layers)
        for r, height, tone in profile:
            layers.append([(r*math.cos(i*math.tau/count), height,
                           -.265-r*math.sin(i*math.tau/count)) for i in range(count)])
            tones.append(tone)
        color = tones
    rings(layers, color, seam)


def part(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = name == 'Loveseat' or len(poly.vertices) == 4
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    # The baked occlusion is part of the vertex colour. The browser only changes
    # the fabric tint and direct lighting, even with hundreds of chairs.
    attr = mesh.color_attributes.new(name='Col', type='BYTE_COLOR', domain='POINT')
    sample_count = 40
    bvh = BVHTree.FromPolygons(vertices, faces)
    for i, vertex in enumerate(mesh.vertices):
        normal = vertex.normal.normalized()
        tangent = normal.orthogonal().normalized()
        bitangent = normal.cross(tangent)
        ao = 0
        for j in range(sample_count):
            r = math.sqrt((j+.5)/sample_count)
            a = j*2.399963
            direction = normal*math.sqrt(1-r*r) + (tangent*math.cos(a)+bitangent*math.sin(a))*r
            _, _, _, length = bvh.ray_cast(vertex.co+normal*.002, direction, .33)
            if length:
                ao += 1-length/.33
        brightness = max(.21, 1-ao/sample_count*1.18) * (.71+.29*min(1, vertex.co.z/.5))
        attr.data[i].color = (*[v * brightness for v in colors[i]], 1)
    mesh.color_attributes.active_color = attr
    mat = bpy.data.materials.new(name + ' • fabric and trim')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    color = nodes.new('ShaderNodeVertexColor')
    color.layer_name = attr.name
    shader = nodes.get('Principled BSDF')
    mat.node_tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = .68
    mesh.materials.append(mat)
    vertices.clear()
    colors.clear()
    faces.clear()
    print(name, len(mesh.vertices), 'vertices', sum(len(p.vertices)-2 for p in mesh.polygons), 'triangles')
    return obj


# Padded back, side bolsters, inset rear upholstery and headrest.
pad((0, .615, .308), (.734, 1.002, .172), wine, .102, .038, tilt=.145, wrap=.052, taper=.018)
pad((0, .685, .371), (.69, .851, .104), cloth, .102, .031, tilt=.145, wrap=.037, bulge=.011)
pad((0, .702, .406), (.661, .793, .021), wine, .085, .005, tilt=.145, wrap=.034, seam=True)
pad((0, .699, .407), (.645, .776, .055), cloth, .078, .018, tilt=.145, wrap=.031, bulge=.009)
pad((0, .659, .174), (.657, .591, .154), cloth, .086, .054, tilt=.145, wrap=.064, bulge=.019)
for side in (-1, 1):
    pad((side*.293, .65, .121), (.102, .556, .135), cloth, .046, .033, tilt=.17, taper=-.045, steps=2)
    pad((side*.218, .643, .072), (.009, .44, .013), wine, .004, .002, tilt=.145, steps=1)
pad((0, .993, .209), (.639, .245, .20), cloth, .081, .051, tilt=.13, wrap=.027, bulge=.019)
pad((0, .99, .165), (.635, .231, .018), piping, .076, .005, tilt=.13, wrap=.026, steps=2, seam=True)
# Hinge, retractable footrest, cushion and rolled welt.
pad((0, .178, -.052), (.64, .276, .689), rubber, .045, .02, steps=1)
pad((0, .231, -.377), (.692, .251, .117), wine, .061, .023, tilt=-.20, steps=2)
pad((0, .365, -.112), (.72, .785, .186), cloth, .096, .044, horizontal=True, tilt=.043)
pad((0, .366, -.112), (.728, .793, .014), wine, .098, .005, horizontal=True, tilt=.043, steps=2, seam=True)
pad((0, .421, -.104), (.675, .732, .095), cloth, .089, .035, horizontal=True, tilt=.04, wrap=-.018, steps=2)
shell = part('Shell')

pad((0, .288, -.011), (.158, .561, .73), plastic, .068, .028, steps=3)
pad((0, .112, -.014), (.153, .15, .699), rubber, .039, .012, steps=1)
pad((0, .556, -.056), (.184, .843, .123), leather, .087, .025, horizontal=True, steps=4, cup=True)
pad((0, .54, -.056), (.187, .846, .012), rubber, .088, .003, horizontal=True, seam=True, steps=4)
part('Arm')


def channel_panel(center, size, rolls, *, front=False):
    # Each cross-section runs from the shoulder down to the lower edge
    # and back inside the case. Reverse the winding on the front inserts.
    cx, cy, cz = center
    w, h = (v / 2 for v in size)
    facing = -1 if front else 1
    tilt, wrap = (.17, .016) if front else (.146, .048)
    layers, tones = [], []
    for i in range(rolls * 6 + 1):
        u = i / (rolls * 3) - 1
        roll = math.sin((i % 6)*math.pi/6) ** .6
        base = cz - wrap*u*u
        edge = max(0, (abs(u)-.84)/.16)
        height = h - .064*edge*edge
        crown = .031 + roll * .009
        section = [(height, -.046), (height, .011), (height-.016, .025),
                   (height-.052, crown), (.43*height, crown+.006), (-.53*height, crown+.005),
                   (.048-height, crown), (.012-height, .024), (-height, .01), (-height, -.046)]
        layers.append([(cx+facing*w*u, cy+v, base + tilt*v + facing*z) for v, z in section])
        tones.append(tuple(c*(.62+.38*roll) for c in cloth))
    rings(layers, tones)


def loveseat():
    # One case and one bench across two 0.93 m bays. The armrest at each
    # outside edge occupies 94 mm of the bay. Keep the centre unobstructed.
    pad((0, .154, -.044), (1.56, .298, .718), rubber, .067, .026, steps=2)
    pad((0, .212, -.37), (1.612, .262, .162), wine, .072, .036, tilt=-.19)
    pad((0, .35, -.106), (1.65, .813, .18), cloth, .106, .044, horizontal=True, tilt=.043)
    pad((0, .345, -.106), (1.658, .821, .016), wine, .109, .005, horizontal=True, tilt=.043, seam=True)
    pad((0, .626, .286), (1.656, .99, .211), wine, .15, .05, tilt=.146, wrap=.058)
    pad((0, .668, .36), (1.618, .903, .122), cloth, .144, .038, tilt=.146, wrap=.058)
    pad((0, .649, .412), (1.554, .814, .014), trim, .123, .003, tilt=.146, wrap=.049, seam=True)
    channel_panel((0, .646, .407), (1.522, .764), 8)

    for side in (-1, 1):
        x = side * .406
        # The two cushion crowns meet over a continuous upholstered base.
        pad((x, .424, -.111), (.811, .763, .119), cloth, .092, .044,
            horizontal=True, tilt=.045, wrap=-.013)
        pad((x, .652, .174), (.81, .607, .208), cloth, .092, .066,
            tilt=.175, wrap=.043, bulge=.021)
        channel_panel((x, .734, .065), (.603, .388), 3, front=True)
        pad((side*.737, .657, .082), (.129, .47, .164), cloth, .064, .041,
            tilt=.183, taper=-.044, steps=2)
        pad((x, 1.007, .213), (.783, .275, .231), cloth, .109, .066,
            tilt=.133, wrap=.033, bulge=.019, steps=4)
        pad((x, 1.007, .167), (.786, .278, .011), wine, .111, .004,
            tilt=.133, wrap=.033, seam=True, steps=4)
    # A deep claret finish for the standalone model. The theatre shader
    # uses the red channel as the base brightness for live seat states.
    for i, (r, g, b) in enumerate(colors):
        if r > 3 * g:
            colors[i] = (.63*r, g*.67, b*1.1)
    part('Loveseat')


loveseat()

# Anonymous seated figures for the optional line-of-sight simulation.
# Profiles are (height, half width, front-to-back radius, offset, colour).
skin = (.24, .11, .067)
hair = (.017, .012, .012)


def loft(sections, ruffle=0):
    layers = []
    for layer, (y, rx, rz, center, _) in enumerate(sections):
        perimeter = []
        for i in range(24):
            angle = i * math.pi / 12
            u, v = math.cos(angle), -math.sin(angle)
            wave = math.sin(i*13 + layer*7) * ruffle
            perimeter.append((u * (rx + wave), y + wave, center + v*(rz + wave)))
        layers.append(perimeter)
    rings(layers, [s[-1] for s in sections])


for long_hair in [False, True]:
    # Red vertex channel carries the clothing tint for per-guest variation.
    loft([(.59, .195, .14, -.09, wine), (.83, .213, .137, -.073, wine),
          (.97, .225, .13, -.059, cloth), (1.014, .199, .117, -.051, cloth),
          (1.051, .14, .089, -.04, cloth), (1.07, .098, .083, -.04, wine),
          (1.079, .082, .078, -.037, cloth)], .003)
    loft([(1.006, .075, .073, -.055, skin), (1.09, .062, .063, -.051, skin),
          (1.177, .071, .068, -.067, skin)])
    loft([(1.11, .043, .067, -.108, skin), (1.165, .08, .087, -.076, skin),
          (1.223, .086, .104, -.061, skin), (1.275, .084, .1, -.061, skin),
          (1.32, .065, .075, -.058, skin)])
    if long_hair:
        loft([(.997, .128, .043, .05, hair), (1.079, .119, .048, .044, hair),
              (1.17, .112, .078, .014, hair), (1.255, .103, .11, -.032, hair),
              (1.313, .086, .104, -.052, hair), (1.35, .059, .076, -.06, hair),
              (1.368, .021, .028, -.058, hair)], .003)
    else:
        for side in (-1, 1):
            pad((side*.085, 1.21, -.049), (.026, .058, .036), skin, .011, .006, steps=1)
        loft([(1.14, .064, .04, .001, hair), (1.194, .079, .082, -.026, hair),
              (1.239, .093, .11, -.051, hair), (1.282, .102, .118, -.057, hair),
              (1.325, .087, .098, -.059, hair), (1.354, .057, .074, -.061, hair),
              (1.366, .019, .028, -.068, hair)], .004)
    part('GuestLong' if long_hair else 'Guest')

bpy.ops.export_scene.gltf(
    filepath=str(asset / 'recliner.glb'), export_format='GLB', export_yup=True,
    export_texcoords=False, export_animations=False, export_vertex_color='ACTIVE',
)
# A standalone pair for asset inspection, with linked armrests on the outside.
if os.environ.get('NEX_LOVESEAT') or os.environ.get('NEX_BLEND'):
    for name in ('Guest', 'GuestLong', 'Shell'):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    left = bpy.data.objects['Arm']
    right = left.copy()
    bpy.context.collection.objects.link(right)
    left.location.x, right.location.x = -.93, .93
    if os.environ.get('NEX_LOVESEAT'):
        bpy.ops.export_scene.gltf(
            filepath=os.environ['NEX_LOVESEAT'], export_format='GLB', export_yup=True,
            export_texcoords=False, export_animations=False, export_vertex_color='ACTIVE',
        )
    if os.environ.get('NEX_BLEND'):
        bpy.ops.wm.save_as_mainfile(filepath=os.environ['NEX_BLEND'])
