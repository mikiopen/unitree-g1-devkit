import { parser } from '@lezer/python';

// Insert hooks in the worker's copy only. Keeping newlines intact preserves
// error locations, even in multi-line calls and nested branches.
export function instrument(code, live = false) {
  const plain = { code, sites: [] };
  if (!code || code.includes('_lab_')) return plain;
  const tree = parser.parse(code);
  const sites = [], edits = [], lines = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lines.push(i + 1);
  function row(pos) {
    let lo = 0, hi = lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid] <= pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function site(from, to) {
    sites.push({ line: row(from), last: row(to - 1) });
    return sites.length - 1;
  }
  let valid = true;
  tree.iterate({
    enter(ref) {
      if (ref.type.isError) valid = false;
      if (!valid) return false;
      const { name, from, to } = ref;
      // MicroPython allows top-level await. Synchronous user functions run to
      // completion, then their recorded inner statements can be inspected too.
      let pause = live;
      if (pause) {
        for (let p = ref.node.parent; p; p = p.parent) {
          if (['FunctionDefinition', 'ClassDefinition'].includes(p.name)) {
            pause = false;
            break;
          }
        }
      }
      if (['if', 'elif', 'while', 'in'].includes(name)) {
        const node = ref.node;
        const loop = name === 'in';
        if (loop ? node.parent.name !== 'ForStatement' :
          !['IfStatement', 'WhileStatement'].includes(node.parent.name)) return;
        let end = node.nextSibling;
        while (end && end.name !== 'Body') end = end.nextSibling;
        if (!end || end.from <= node.nextSibling.from) return;
        const n = site(loop ? node.parent.from : from, end.from);
        if (loop) {
          const variable = node.prevSibling;
          const label = variable.name === 'VariableName' ? code.slice(variable.from, variable.to) : 'item';
          edits.push([node.nextSibling.from, '_lab_loop(' + n + ',"' + label + '",(']);
        } else {
          const prefix = pause ? '(await _g1.pause()) or ' : '';
          edits.push([node.nextSibling.from, '(' + prefix + '_lab_mark(' + n + ') or (']);
        }
        edits.push([end.from, '))']);
        return;
      }
      if (!/^(Assign|Update|Expression|Return|Break|Continue|Pass|Raise|Assert|Delete)Statement$/.test(name)) return;
      const first = ref.node.firstChild;
      if (!first || first.name === 'String') return;
      const prefix = pause ? 'await _g1.pause();' : '';
      edits.push([from, prefix + '_lab_mark(' + site(from, to) + ');']);
      if ((name === 'AssignStatement' || name === 'UpdateStatement') &&
          first.name === 'VariableName' && ['AssignOp', 'UpdateOp'].includes(first.nextSibling?.name)) {
        const variable = code.slice(first.from, first.to);
        edits.push([to, ';_lab_value("' + variable + '",' + variable + ')']);
      }
    },
  });
  if (!valid) return plain;
  let start = 0;
  const parts = [];
  for (const [pos, text] of edits.sort((a, b) => a[0] - b[0])) {
    parts.push(code.slice(start, pos), text);
    start = pos;
  }
  return { code: parts.join('') + code.slice(start), sites };
}

// Several instructions may share a physics frame. Keep the output and event
// boundaries, so stepping backward doesn't reveal a later print or detection.
export function recorder(sim, sites) {
  const steps = [];
  let current, truncated = false;
  function close() {
    if (!current) return;
    current.end = sim.frames.length - 1;
    current.logs = sim.logs.length;
    current.events = sim.events.length;
    current.state = sim.frames.at(-1).vision?.state;
    current.station = sim.frames.at(-1).vision?.station;
  }
  return {
    mark(id) {
      if (!sites[id] || truncated) return;
      close();
      if (steps.length >= 4096) {
        truncated = true;
        current = null;
        return;
      }
      current = { ...sites[id], start: sim.frames.length - 1 };
      steps.push(current);
    },
    value(label) {
      if (current && typeof label === 'string') current.value = label.slice(0, 64);
    },
    finish() {
      close();
      return { steps, truncated };
    },
  };
}
