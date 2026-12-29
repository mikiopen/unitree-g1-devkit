"""Python commands for the G1 lab. Angles in degrees, duration in seconds."""
import json as _json
import math as _math
import _g1


def _motion(seconds, command):
    if type(seconds) not in (int, float) or not 0.02 <= seconds <= 30:
        raise ValueError("时长要填写 0.02 到 30 之间的秒数")
    error = _g1.motion(seconds, command)
    if error:
        raise ValueError(error)


def move(seconds, **joints):
    """Interpolate to one or more absolute joint targets."""
    if not joints:
        raise ValueError("请填写关节和角度，例如 move(1, right_shoulder_roll=-50)")
    for name, value in joints.items():
        if type(value) not in (int, float) or not _math.isfinite(value):
            raise ValueError(name + " 需要一个有限的角度数值")
    _motion(seconds, _json.dumps(joints))


def hold(seconds):
    """Keep current targets while the physics simulation advances."""
    _motion(seconds, "{}")


def home(seconds=1):
    """Interpolate all targets back to the initial pose."""
    _motion(seconds, "home")


def angle(name):
    value = _g1.angle(name)
    if value is None:
        raise ValueError("找不到关节 " + str(name) + "，请对照关节表")
    return value


def gyro(axis):
    if axis not in ("x", "y", "z"):
        raise ValueError("躯干角速度轴可选 x、y 或 z")
    return _g1.gyro("xyz".index(axis))


def distance():
    """Return metres to the target surface along the chest beam, or None."""
    return _g1.distance()


def wave():
    """One greeting, then return the four joints to their measured starting angles."""
    start = {name: angle(name) for name in (
        "right_shoulder_pitch", "right_shoulder_roll", "right_shoulder_yaw", "right_elbow"
    )}
    move(0.9, right_shoulder_pitch=-30, right_shoulder_roll=-50,
         right_shoulder_yaw=-60, right_elbow=-42)
    move(0.4, right_elbow=8)
    move(0.4, right_elbow=-42)
    move(0.9, **start)
    hold(0.3)


def _require_camera():
    if not _g1.hasCamera():
        raise ValueError("请切换到第 07 至 10 课使用虚拟相机")


class Image:
    """Snapshot backed by a frame index. Coordinates start at the top left."""
    width = 160
    height = 96

    def __init__(self):
        _require_camera()
        self._frame = _g1.capture()

    def pixel(self, x, y):
        if type(x) is not int or type(y) is not int or not (0 <= x < self.width and 0 <= y < self.height):
            raise ValueError("像素坐标需要整数，x 为 0 到 159，y 为 0 到 95")
        p = _g1.pixel(self._frame, y * self.width + x)
        return (p >> 16, (p >> 8) & 255, p & 255)

    def detect(self, min_area=50, contrast=65):
        if type(min_area) is not int or not 1 <= min_area <= self.width * self.height:
            raise ValueError("最小面积应为 1 到 15360 之间的整数")
        if type(contrast) is not int or not 1 <= contrast <= 255:
            raise ValueError("颜色阈值应为 1 到 255 之间的整数")
        return _json.loads(_g1.detect(self._frame, min_area, contrast))


def camera():
    return Image()


def _check_transition(error):
    if error:
        raise ValueError(error)


class Task:
    """One mission per run. State and event history are shared with the viewer."""
    def __init__(self):
        _require_camera()

    @property
    def state(self):
        return _g1.state()

    def enter(self, name):
        if type(name) is not str:
            raise ValueError("状态名需要字符串")
        _check_transition(_g1.change(name))

    def go(self, point, speed=0.8):
        if point not in ("A", "B", "C"):
            raise ValueError("检查点可选 A、B 或 C")
        if type(speed) not in (int, float) or not 0.5 <= speed <= 1.5:
            raise ValueError("路线速度应在 0.5 到 1.5 米每秒之间")
        _check_transition(_g1.drive(point, speed))
        if self.state == "blocked":
            hold(0.8)
        return self.state == "arrived"

    def check(self, retries=1, min_area=50, contrast=65):
        if type(retries) is not int or not 0 <= retries <= 3:
            raise ValueError("重试次数应为 0 到 3 之间的整数")
        self.enter("inspect")
        for n in range(retries + 1):
            hold(0.2)
            lamp = camera().detect(min_area, contrast)
            if lamp:
                self.enter("ok" if lamp["color"] == "green" else "alert")
                break
            if n == retries:
                self.enter("unknown")
                break
            self.enter("retry")
            hold(0.8)
            self.enter("inspect")
        hold(0.5)
        return self.state

    def finish(self):
        _check_transition(_g1.finish())
        return self.state


def _lab_mark(site):
    _g1.mark(site)


def _lab_value(name, value):
    if type(value) in (bool, float, int, str) or value is None:
        _g1.value(name + " = " + str(value)[:40])


def _lab_loop(site, name, items):
    for item in items:
        _lab_mark(site)
        _lab_value(name, item)
        yield item
