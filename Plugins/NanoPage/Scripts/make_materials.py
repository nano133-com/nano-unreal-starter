# The Nano Page plugin: its two materials, made by the editor with no person at it.
#
#   UnrealEditor-Cmd.exe <the .uproject> -run=pythonscript -script=<this file> -unattended -nosplash -AllowCommandletRendering
#   (never with -nullrhi: the editor needs a renderer to compile a material)
#   (the starter's pc\build.ps1 -Step materials does it)
#
# A packaged game cannot make a material: only the editor compiles one. These two are
# the look of the nano133 kit's character (its toon.ts), for a body that the web page builds and the game draws:
#
#   M_NanoToon  no engine light at all. The colour of each vertex, in three flat tones by the angle to one light.
#               The vertex colours are sRGB bytes. Color (a tint), LightDir (to the light, world) and Tones are parameters.
#   M_NanoInk   one flat colour (Color): the dark line round the body. The game draws the body's hull with its faces
#               turned round, so this material needs no special side.
#
# Run it again after a change: it makes each material new.

import unreal

FOLDER = "/NanoPage/Materials"
lib = unreal.MaterialEditingLibrary
assets = unreal.EditorAssetLibrary


def new_material(name):
    path = FOLDER + "/" + name
    if assets.does_asset_exist(path):
        assets.delete_asset(path)
    made = unreal.AssetToolsHelpers.get_asset_tools().create_asset(name, FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    if made is None:
        raise RuntimeError("could not make " + path)
    made.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    return made, path


def vector(material, name, value, y):
    node = lib.create_material_expression(material, unreal.MaterialExpressionVectorParameter, -900, y)
    node.set_editor_property("parameter_name", name)
    node.set_editor_property("default_value", unreal.LinearColor(value[0], value[1], value[2], 1.0))
    return node


def finish(material, path):
    lib.recompile_material(material)
    if not assets.save_asset(path, only_if_is_dirty=False):
        raise RuntimeError("could not save " + path)
    unreal.log("raft-materials: saved " + path)


# --- M_NanoToon ---
toon, toon_path = new_material("M_NanoToon")
colour = lib.create_material_expression(toon, unreal.MaterialExpressionVertexColor, -900, -200)
tint = vector(toon, "Color", (1.0, 1.0, 1.0), 0)
light = vector(toon, "LightDir", (-0.35, 0.45, 0.82), 200)
tones = vector(toon, "Tones", (0.62, 0.86, 1.0), 400)
normal = lib.create_material_expression(toon, unreal.MaterialExpressionVertexNormalWS, -900, 600)

steps = lib.create_material_expression(toon, unreal.MaterialExpressionCustom, -400, 0)
steps.set_editor_property("description", "Three flat tones")
steps.set_editor_property("output_type", unreal.CustomMaterialOutputType.CMOT_FLOAT3)
names = ["VC", "Tint", "N", "L", "Tones"]
inputs = []
for name in names:
    one = unreal.CustomInput()
    one.set_editor_property("input_name", name)
    inputs.append(one)
steps.set_editor_property("inputs", inputs)
# three.js reads its 3-step ramp at dot * 0.5 + 0.5: under a third is the dark tone, over two thirds the bright one.
steps.set_editor_property(
    "code",
    "float d = dot(normalize(N), normalize(L)) * 0.5 + 0.5;\n"
    "float t = d < 0.3333 ? Tones.x : (d < 0.6667 ? Tones.y : Tones.z);\n"
    "return pow(max(VC, 0.0), 2.2) * Tint * t;",
)
for node, pin in ((colour, "VC"), (tint, "Tint"), (normal, "N"), (light, "L"), (tones, "Tones")):
    if not lib.connect_material_expressions(node, "", steps, pin):
        raise RuntimeError("could not connect " + pin)
if not lib.connect_material_property(steps, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR):
    raise RuntimeError("could not connect the toon's colour")
finish(toon, toon_path)

# --- M_NanoInk ---
ink, ink_path = new_material("M_NanoInk")
line = vector(ink, "Color", (0.012, 0.008, 0.03), 0)
if not lib.connect_material_property(line, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR):
    raise RuntimeError("could not connect the ink's colour")
finish(ink, ink_path)

unreal.log("raft-materials: done")
