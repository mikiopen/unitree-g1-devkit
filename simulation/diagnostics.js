import { commands, example, methods, scan } from './python-help.js';

// A bounded edit distance handles swapped neighbours as well as missing letters.
function likely(word, options) {
  if (!word || word.length > 48) return;
  const a = word.toLowerCase();
  let best, limit = a.length < 3 ? 0 : a.length < 8 ? 1 : 2;
  for (const name of options) {
    if (name === word || Math.abs(name.length - a.length) > limit) continue;
    const b = name.toLowerCase();
    const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
    for (let i = 1; i <= a.length; i++) {
      rows.push([i]);
      for (let j = 1; j <= b.length; j++) {
        rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1,
          rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 2] === b[j - 1] && a[i - 1] === b[j - 2])
          rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
    const score = rows.at(-1).at(-1);
    if (score < limit || (score === limit && !best)) {
      best = name;
      limit = score;
    }
  }
  return best;
}

function syntax(lines, row, indent) {
  const { stack, quote, quoteRow, issue } = scan(lines.join('\n'));
  if (issue && issue.row <= row) return issue;
  if (quote && quoteRow <= row)
    return { row: quoteRow, text: '字符串缺少结尾的 ' + quote + '，请把引号补成一对。' };
  const open = stack.at(-1);
  if (open && open.row <= row)
    return { row: open.row, text: '缺少右括号「' + open.close + '」，检查这一行开始的表达式。' };
  const text = lines[row - 1].split('#')[0].trimEnd();
  let prev = row - 2;
  while (prev >= 0 && /^\s*(#|$)/.test(lines[prev])) prev--;
  const before = lines[prev]?.split('#')[0].trimEnd();
  const block = /^\s*(if|elif|else|for|while|def|try|except|finally|with|class)\b/;
  if (before?.endsWith(':') && text.search(/\S/) <= before.search(/\S/))
    return { row, text: '上一行以冒号结尾。这一行要再缩进一级，按 Tab 加 4 个空格。' };
  if (indent) return { row, text: '缩进没有对齐。同一层的代码要对齐，每深入一层加 4 个空格。' };
  if (block.test(text) && !text.includes(':'))
    return { row, text: '这一行末尾缺少英文冒号「:」。回车后再写缩进的代码。' };
  if (/^\s*(if|elif|while)\b.*[^<>!=]=(?!=)/.test(text))
    return { row, text: '判断两个值是否相等要用 ==，单个 = 用来赋值。' };
  if (/\w+\s*\([^)]*[\d)"']\s+[a-z_]\w*\s*=/i.test(text))
    return { row, text: '参数之间缺少英文逗号。试试 move(1, waist_yaw=20)。' };
  if (text.endsWith(':') && row === lines.length)
    return { row, text: '冒号后还需要一行缩进的代码，可以先写 pass。' };
  return { row, text: '这一行的写法无法识别。检查括号、逗号和冒号，或点「指令」对照示例。' };
}

function reason(message, source, row, limits) {
  const lines = source.split('\n');
  const line = lines[row - 1] ?? '';
  const names = limits.map((j) => j.name);
  const call = line.match(/\b(\w+)\s*\(/)?.[1];
  if (/^(SyntaxError|IndentationError):/.test(message)) {
    const diagnostic = syntax(lines, row || 1, message.startsWith('IndentationError'));
    return { row: diagnostic.row, text: diagnostic.text + ' (' + message.split(':')[0] + ')' };
  }
  if (message.startsWith('NameError:')) {
    const name = message.match(/'([^']+)'/)?.[1];
    if (!name) return '名字未定义。先给变量赋值，再使用它。';
    if (/\bangle\s*\(/.test(line) && names.includes(name))
      return '关节名需要引号。试试 angle("' + name + '")。';
    const variables = Array.from(source.matchAll(/^\s*(?:for\s+|def\s+)?([a-z_]\w*)\s*(?:=(?!=)|\bin\b)/gim),
      (match) => match[1]).slice(0, 80);
    const guess = likely(name, [...Object.keys(commands), 'True', 'False', 'None', ...variables]);
    if (guess) return '找不到 ' + name + '。你想写的是 ' + guess + ' 吗？';
    if (names.includes(name)) return '关节名要写在指令里。试试 angle("' + name + '")。';
    return '找不到 ' + name + '。检查大小写，或在使用前先给它赋值。';
  }
  const joint = message.match(/找不到关节\s+([A-Za-z_]\w*)/);
  if (joint) {
    const guess = likely(joint[1], names);
    return '找不到关节 ' + joint[1] + '。' +
      (guess ? '试试 ' + guess + '。' : '点「指令」查关节表，或在输入时按 Ctrl + 空格。');
  }
  if (/^(TypeError|AttributeError):/.test(message) && message.includes('NoneType')) {
    if (/subscriptable|attribute|iterable/.test(message) && /detect\s*\(/.test(source))
      return '还没有识别到灯。用 if lamp is not None: 判断识别结果后，再读取颜色。';
    if (/\bdistance\s*\(/.test(source))
      return '测距没有命中。先用 d = distance() 取值，判断 d is not None 后再比较距离。';
    return '这里拿到的是空值 None。先判断数据是否存在，再读取或计算。';
  }
  if (message.startsWith('AttributeError:')) {
    const member = message.match(/attribute '(\w+)'/)?.[1];
    const options = /Task/.test(message) ? methods.task : methods.image;
    const guess = likely(member, Object.keys(options));
    if (guess) return '找不到 ' + member + '。试试 .' + example(options[guess]) + '。';
    return '这个对象没有' + (member ? ' ' + member + ' ' : '该') + '属性。检查点号前的变量和方法名。';
  }
  if (message.startsWith('TypeError:')) {
    if (/range\s*\(/.test(line) && /int/.test(message)) return 'range 需要整数。循环 3 次可以写 range(3)。';
    const method = message.match(/(\w+)\(\)/)?.[1] || call;
    const item = [commands, methods.task, methods.image].find((group) => Object.hasOwn(group, method))?.[method];
    if (item && /argument|keyword/.test(message))
      return '请检查 ' + method + ' 的参数。试试 ' + example(item) + '。';
    if (/callable/.test(message)) return '这个值不能当作函数调用。检查是否多写了括号，或用变量覆盖了函数名。';
    return '数据类型不匹配。检查数字外是否多了引号，或函数是否漏写括号。';
  }
  if (message.startsWith('ZeroDivisionError:')) return '除数不能为 0。先判断除数是否为零，再做除法。';
  if (message.startsWith('IndexError:')) return '下标越界了。第一个元素的下标是 0，最后一个可以用 -1。';
  if (message.startsWith('KeyError:')) return '找不到这个键。先用 print 打印结果，再核对键名。';
  if (message.startsWith('ImportError:')) return '当前离线环境无法导入这个模块。点「指令」查看内置函数。';
  if (message.startsWith('MemoryError:')) return '可用内存不足。试着减小列表或循环的规模。';
  if (message.startsWith('OverflowError:')) return '数字超出了可处理的范围。检查数值大小和循环次数。';
  if (message.startsWith('计算超时')) return '计算超时。检查循环能否结束，试试用 range 限制次数或用 break 退出。';
  if (/目标角度应在/.test(message)) return message.replace(/^ValueError:\s*/, '') + '请把目标改到这个范围内。';
  if (/时长要填写/.test(message)) return '时长需为 0.02 到 30 秒之间的数字。试试 hold(0.5)，不要给数字加引号。';
  if (/需要一个有限的角度/.test(message)) return '角度要填数字，例如 right_elbow=-30。不要加引号或度数符号。';
  if (/不能从「就绪」/.test(message))
    return message.replace(/^ValueError:\s*/, '') + (/\bgo\s*\(/.test(source) ? '先用 go 到达检查点。' : '先用 task.enter("inspect") 开始检查。');
  if (/^ValueError:/.test(message) && /[\u3400-\u9fff]/.test(message))
    return message.replace(/^ValueError:\s*/, '');
  if (/^ValueError:/.test(message)) return '参数值不合适。检查数值范围与单位，点「详情」查看原始信息。';
  if (/^[\w.]*Error:/.test(message)) return '这条语句执行失败。检查标红行的输入，点「详情」查看原始信息。';
  return message;
}

export function diagnose(raw, code, limits = []) {
  const lines = raw.trim().split('\n');
  const traceback = lines[0].startsWith('Traceback (most recent call last):');
  let row = 0;
  if (traceback) {
    lines.shift();
    while (/^  File "/.test(lines[0])) {
      const match = lines.shift().match(/^  File "<stdin>", line (\d+)/);
      if (match) row = Number(match[1]);
    }
  }
  // MicroPython may report the first line beyond the end of an unfinished call.
  const source = code.trimEnd();
  row = Math.min(row, source.split('\n').length);
  const hint = reason(lines.join('\n') || raw, source, row, limits);
  return { traceback, row, ...(typeof hint === 'string' ? { text: hint } : hint) };
}
