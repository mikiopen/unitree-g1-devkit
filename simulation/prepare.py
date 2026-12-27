"""Build-time only. Extract an anchored, contact-free G1 from MuJoCo Menagerie."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import time
from urllib.request import urlopen
import xml.etree.ElementTree as ET


REV = "98a70c569c4c1b6da467a20012f766ee1f8dc521"
CACHE = Path(__file__).resolve().parent / ".cache" / REV
SOURCE = f"https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/{REV}/unitree_g1/"


def download(name, source=SOURCE, destination=None):
    output = destination or CACHE / name
    if not output.exists():
        for attempt in range(4):
            try:
                with urlopen(source + name, timeout=40) as response:
                    content = response.read()
                if name.endswith(".STL") and (len(content) < 84 or
                        len(content) != 84 + 50 * int.from_bytes(content[80:84], "little")):
                    raise ValueError(f"Invalid binary STL: {name}")
                output.write_bytes(content)
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
    return output


def prepare():
    (CACHE / "assets").mkdir(parents=True, exist_ok=True)
    download("LICENSE", "https://raw.githubusercontent.com/micropython/micropython/v1.29.0/",
             CACHE.parent / "micropython-1.29.0-LICENSE")
    model = ET.parse(download("g1.xml")).getroot()
    meshes = {node.get("name", Path(node.get("file")).stem): node.get("file")
              for node in model.findall("./asset/mesh")}
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(download, ["LICENSE", *("assets/" + f for f in meshes.values())]))

    # Keep the explicit inertias, axes, actuators and IMUs. Render visuals separately.
    visuals = []
    for body in model.iter("body"):
        for geom in body.findall("geom"):
            if geom.get("class") == "visual":
                visuals.append(dict(body=body.get("name"), file=meshes[geom.get("mesh")],
                                    quat=list(map(float, geom.get("quat", "1 0 0 0").split())),
                                    offset=list(map(float, geom.get("pos", "0 0 0").split())),
                                    dark=geom.get("material") == "black"))
            body.remove(geom)
    model.remove(model.find("asset"))
    base = model.find("./worldbody/body")
    base.remove(base.find("freejoint"))
    # Classroom-only single beam. Site +Z points forward in torso coordinates.
    torso = model.find(".//body[@name='torso_link']")
    ET.SubElement(torso, "site", name="lab_beam", pos="0.09 0 0.20", zaxis="1 0 0")
    ET.SubElement(model.find("sensor"), "rangefinder", name="lab_range", site="lab_beam")
    target = ET.SubElement(model.find("worldbody"), "body", name="lab_target",
                           mocap="true", pos="0 0 -10")
    ET.SubElement(target, "geom", type="cylinder", size="0.18 0.6",
                  contype="0", conaffinity="0")
    defaults = model.find("./default/default")
    for group in defaults.findall("default"):
        defaults.remove(group)
    key = model.find("./keyframe/key")
    key.set("qpos", " ".join(key.get("qpos").split()[7:]))
    joints = [p.get("joint") for p in model.findall("./actuator/position")]
    assert joints == [j.get("name") for j in model.findall(".//body/joint")]
    assert len(joints) == 29
    bodies = [body.get("name") for body in model.iter("body")]
    out = dict(xml=ET.tostring(model, encoding="unicode"), visuals=visuals, joints=joints, bodies=bodies,
               source=SOURCE, revision=REV)
    (CACHE.parent / "model.json").write_text(json.dumps(out), encoding="utf-8")
    print(f"Prepared {len(joints)} joints and {len(visuals)} visual meshes.")


if __name__ == "__main__":
    prepare()
