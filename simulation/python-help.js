// Offline vocabulary shared by the editor and error messages. Brackets in a
// template delimit the editable selection, never text inserted in a script.
export const commands = {
  move: ['移动关节', 'move([1], right_shoulder_roll=-60)', 'move(秒数, 关节名=角度)'],
  hold: ['保持姿势', 'hold([0.5])', 'hold(秒数)'],
  home: ['回到初始姿势', 'home([1])', 'home(秒数)'],
  wave: ['挥一次手', 'wave()'],
  angle: ['读取关节角度', 'angle("[right_shoulder_roll]")', 'angle("关节名")'],
  gyro: ['读取躯干角速度', 'gyro("[z]")', 'gyro("x"、"y" 或 "z")'],
  distance: ['读取距离，单位为米', 'distance()'],
  camera: ['拍照 · 第 07 至 10 课', 'camera()'],
  Task: ['创建巡检任务 · 第 09 至 10 课', 'Task()'],
  print: ['显示结果', 'print(["你好，G1"])'],
  range: ['生成循环序列', 'range([3])'],
  round: ['保留小数位', 'round([3.14], 1)'],
  abs: ['取绝对值', 'abs([-5])'],
};
export const methods = {
  image: {
    detect: ['识别指示灯', 'detect()', 'detect(min_area=50, contrast=65)'],
    pixel: ['查看像素颜色', 'pixel([80], 48)', 'pixel(x, y)'],
    width: ['图像宽度', 'width'],
    height: ['图像高度', 'height'],
  },
  task: {
    go: ['前往检查点', 'go("[A]")', 'go("A", speed=0.8)'],
    check: ['检查指示灯', 'check(retries=[1])', 'check(retries=1)'],
    enter: ['切换任务状态', 'enter("[inspect]")'],
    finish: ['结束任务', 'finish()'],
    state: ['当前任务状态', 'state'],
  },
};

export function example(entry) {
  return entry[1].replace(/[[\]]/g, '');
}

// Only inspect source text. Never evaluate an expression for a suggestion.
const pairs = { '(': ')', '[': ']', '{': '}' };
const symbols = { '，': ',', '：': ':', '（': '(', '）': ')', '＝': '=', '。': '.', '；': ';',
  '“': '"', '”': '"', '‘': "'", '’': "'", '－': '-', '−': '-' };
export function scan(source) {
  const stack = [];
  let quote = '', comment = false, row = 1, issue, quoteRow;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\n') {
      comment = false;
      if (quote.length === 1 && source[i - 1] !== '\\') {
        issue ??= { row: quoteRow, text: '字符串缺少结尾的 ' + quote + '，请把引号补成一对。' };
        quote = '';
      }
      row++;
      continue;
    }
    if (comment) continue;
    if (quote) {
      if (c === '\\' && source[i + 1] !== '\n') i++;
      else if (source.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = '';
      }
      continue;
    }
    if (c === '#') comment = true;
    else if (c === '"' || c === "'") {
      quote = source.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      quoteRow = row;
      i += quote.length - 1;
    } else if (symbols[c]) {
      issue ??= { row, text: '把「' + c + '」换成英文符号「' + symbols[c] + '」。' };
    } else if (pairs[c]) {
      const name = c === '(' ? source.slice(Math.max(0, i - 48), i).match(/([\w]+)\s*$/)?.[1] : '';
      stack.push({ row, at: i, name, close: pairs[c], commas: 0 });
    } else if (')]}'.includes(c)) {
      const open = stack.pop();
      if (open?.close !== c) issue ??= { row, text: open ?
        '括号没有配对，把「' + c + '」换成「' + open.close + '」。' : '多了一个「' + c + '」，检查对应的左括号。' };
    } else if (c === ',' && stack.length) stack.at(-1).commas++;
  }
  return { stack, quote, quoteRow, comment, issue };
}
