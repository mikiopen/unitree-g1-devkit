import { exercises } from './exercises.js';

export const lessons = [
  {
    name: '抬臂',
    id: 'raise',
    practice: exercises.raise,
    tune: [
      '右肩角度',
      /^(move\(1\.2, *right_shoulder_roll *= *)(-?\d+(?:\.\d+)?)(?= *\))/gm,
      [-30, -60, -90], '°',
    ],
    title: '让 G1 抬起右臂',
    joint: 'right_shoulder_roll',
    intro:
      '点击「运行代码」，观察右臂从身体一侧抬起。把第 2 行的 -60 改成 -90，再运行一次，手臂会抬得更高吗？',
    code: `# 用 1.2 秒抬起右臂
move(1.2, right_shoulder_roll=-60)

# 保持姿势，读取仿真角度
hold(0.8)
a = angle("right_shoulder_roll")
print("右肩角度", round(a, 1), "°")`,
    tip: '角度以模型零位为基准。向外抬臂时，右肩角度减小，左肩增大。',
  },
  {
    name: '挥手',
    id: 'wave',
    practice: exercises.wave,
    tune: ['挥手次数', /^(for i in range\( *)(\d+)(?= *\) *:)/gm, [1, 2, 3], '次'],
    title: '用循环让 G1 挥手',
    joint: 'right_elbow',
    intro: '先让肩和肘同时运动，再反复弯曲手肘。把 range(2) 改成 range(3)，看看反馈曲线多了几个波峰。',
    code: `# 抬肩、屈肘，然后循环挥手
move(1.2, right_shoulder_pitch=-30,
     right_shoulder_roll=-50,
     right_shoulder_yaw=-60,
     right_elbow=-42)
for i in range(2):
    move(0.46, right_elbow=8)
    move(0.46, right_elbow=-42)
    print("挥手次数", i + 1)
home(1.2)
hold(0.4)`,
    tip: '同一次 move 中的关节一起运动。没有写到的关节继续保持上一次的目标。',
  },
  {
    name: '反馈控制',
    id: 'feedback',
    practice: exercises.feedback,
    tune: [
      '到位误差',
      /^( +count = count \+ 1 if error *< *)(\d+(?:\.\d+)?)(?= +else 0)/gm,
      [0.1, 1, 3],
      '°',
    ],
    title: '手臂到位后再转身',
    joint: 'right_shoulder_roll',
    intro:
      '每隔 0.1 秒读取一次右肩角度。连续三次误差小于 3° 才转腰。把 error < 3 改为 error < 0.1，观察超时分支。',
    code: `goal = -70
move(0.6, right_shoulder_roll=goal)
arm = "right_shoulder_roll"
count = 0
for i in range(10):
    error = abs(goal - angle(arm))
    print("误差", round(error, 2), "°")
    count = count + 1 if error < 3 else 0
    if count == 3:
        print("已到位，开始转腰")
        move(0.9, waist_yaw=35)
        break
    hold(0.1)
else:
    print("等待超时，保持原方向")
hold(0.5)`,
    tip: '在循环中用 hold 推进仿真时间。重力和关节摩擦会让实际角度与目标有偏差。',
  },
  {
    name: '自由编程',
    id: 'compose',
    practice: exercises.compose,
    tune: ['最后一转', /^(for target in \(15, 30, )(-?\d+)(?=\):)/gm, [0, 45, 60], '°'],
    title: '设计自己的动作',
    joint: 'waist_yaw',
    intro: '转腰后试着再抬左臂。删掉 move 前的 #，就能让 Python 执行这一行。点左肩查看抬臂曲线。',
    code: `# 逐段转腰，记录躯干角速度
for target in (15, 30, 45):
    move(0.4, waist_yaw=target)
    print("转速", round(gyro("z"), 1), "°/s")
#move(0.6, left_shoulder_roll=60)
hold(0.6)
home(1.2)
hold(0.4)`,
    tip: '选择曲线上的关节名切换观测对象。下载脚本后，可在本实验室中重新打开。',
  },
  {
    name: '测距迎宾',
    id: 'greet',
    practice: exercises.greet,
    tune: ['连续命中', /^(needed *= *)(\d+)(?= *(?:#|$))/gm, [1, 2, 3], '次'],
    title: '目标靠近时再挥手',
    joint: 'right_elbow',
    scenes: ['approach', 'pass', 'far', 'empty'],
    intro:
      '每 0.1 秒读一次距离，连续三次小于 1.2 米才挥手。切换到「短暂经过」，把 needed 从 3 改成 1 再运行。',
    code: `limit = 1.2
needed = 3
count = 0
for i in range(30):
    d = distance()
    if d is not None and d < limit:
        count += 1
        print("连续命中", count)
    else:
        count = 0
    if count >= needed:
        print("目标靠近，挥手")
        wave()
        break
    hold(0.1)
else:
    print("未持续靠近，保持站姿")`,
    tip: '俯视图中的橙点是目标。曲线上的圆点是代码取样时刻，实心表示命中，空心表示未命中。',
  },
  {
    name: '转腰搜索',
    id: 'search',
    practice: exercises.search,
    tune: ['扫描步长', /^(step *= *)(\d+)(?= *(?:#|$))/gm, [5, 10, 40], '°'],
    title: '转动躯干寻找目标',
    joint: 'waist_yaw',
    scenes: ['left', 'right', 'front', 'empty'],
    intro: '从右向左扫描，记下距离最短时的腰角，再转回去。把步长从 5 改成 40，看看哪些位置会漏检。',
    code: `step = 5
best = None
direction = 0
move(0.8, waist_yaw=-40)
for yaw in range(-40, 41, step):
    move(0.2, waist_yaw=yaw)
    hold(0.1)
    d = distance()
    if d is not None:
        print(yaw, "°", round(d, 2), "m")
        if best is None or d < best:
            best = d
            direction = angle("waist_yaw")
if best is None:
    print("未发现目标，回到起点")
    home()
else:
    print("朝向", round(direction), "°")
    move(1, waist_yaw=direction)
hold(0.4)`,
    tip: '曲线上的圆点标记取样时刻。空心表示未命中。射线扫过目标时，如果代码没取样，就会漏检。',
  },
  {
    name: '虚拟相机',
    id: 'camera',
    practice: exercises.camera,
    tune: ['转腰角度', /^(move\(1, *waist_yaw *= *)(-?\d+(?:\.\d+)?)(?= *\))/gm, [-18, 0, 18], '°'],
    title: '让相机跟着躯干转动',
    vision: true,
    joint: 'waist_yaw',
    scenes: ['lamp-green', 'lamp-red', 'lamp-off'],
    intro: '先拍一张照片，再向左转腰 18°。两次都读画面中心的像素。把 18 改成 -18，观察灯移向哪一边。',
    code: `before = camera()
print("转动前", before.pixel(80, 48))
hold(0.6)

move(1, waist_yaw=18)
hold(0.3)
after = camera()
print("转动后", after.pixel(80, 48))
hold(1)`,
    tip: '点画面可以查看任意像素的红、绿、蓝三个数值。左上角为 (0, 0)，向右 x 增大，向下 y 增大。',
  },
  {
    name: '视觉识别',
    id: 'detect',
    practice: exercises.detect,
    tune: ['最小面积', /^(area *= *)(\d+)(?= *(?:#|$))/gm, [5, 50, 100], ' px'],
    title: '找出指示灯，排除小红点',
    vision: true,
    joint: 'waist_yaw',
    scenes: ['lamp-red', 'lamp-green', 'lamp-off', 'lamp-dim'],
    intro: '切到「主灯熄灭」，把最小面积从 50 降到 5。看识别框落在哪里，再想想怎样过滤小红点。',
    code: `area = 50
contrast = 65
move(0.6, waist_yaw=12)
hold(0.2)
photo = camera()
lamp = photo.detect(area, contrast)
if lamp is None:
    print("没有可信色块")
else:
    print(lamp["color"], lamp["area"], "像素")
    print("中心", lamp["cx"], lamp["cy"])
hold(1.4)`,
    tip: '识别器寻找连在一起的红色或绿色像素。切到「暗红灯」，把颜色阈值从 65 降到 35 再试。',
  },
  {
    name: '任务状态机',
    id: 'retry',
    practice: exercises.retry,
    tune: ['重试间隔', /^(delay *= *)(\d+(?:\.\d+)?)(?= *(?:#|$))/gm, [0.1, 0.5, 1], ' s'],
    task: true,
    title: '识别失败后要不要重试？',
    vision: true,
    joint: 'waist_yaw',
    scenes: ['lamp-blink', 'lamp-red', 'lamp-off', 'lamp-green'],
    intro: '默认指示灯在 0.8 秒后才亮。将等待时间从 1 秒改成 0.1 秒，对比两次检查的结果和状态转换。',
    code: `delay = 1
task = Task()
task.enter("inspect")
hold(0.2)
lamp = camera().detect()
if lamp is None:
    task.enter("retry")
    hold(delay)
    task.enter("inspect")
    lamp = camera().detect()

if lamp is None:
    task.enter("unknown")
elif lamp["color"] == "red":
    task.enter("alert")
else:
    task.enter("ok")
print("检查结果", task.state)
hold(1)
task.finish()`,
    tip: '点击事件记录回看取样时的画面。未识别、正常和告警是三种不同结果。试试从就绪直接跳到正常。',
  },
  {
    name: '自主巡检',
    id: 'patrol',
    practice: exercises.patrol,
    tune: ['重试次数', /^( +result = task.check\(retries=)(\d+)(?=\))/gm, [0, 1, 2], '次'],
    title: '让 G1 独立巡检三个点位',
    vision: true,
    patrol: true,
    joint: 'waist_yaw',
    scenes: ['route-red', 'route-ok', 'route-lost', 'route-block'],
    intro: '先观察 B 点告警后是否继续去 C 点。去掉 if 前的 #，用 break 退出循环，再由 task.finish() 返回起点。',
    code: `route = ("A", "B", "C")
task = Task()
for point in route:
    if not task.go(point):
        print("通道受阻，提前返回")
        break
    move(0.8, waist_yaw=90)
    result = task.check(retries=1)
    print(point, result)
    move(0.8, waist_yaw=0)
    #if result == "alert": break

print("任务结束", task.finish())`,
    tip: '路线用一维位置模拟移动，腰部由 MuJoCo 控制。再切到「通道受阻」，比较两种提前返程的原因。',
  },
];
