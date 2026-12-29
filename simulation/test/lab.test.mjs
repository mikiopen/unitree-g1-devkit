import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { lessons } from '../lessons.js';
import { challenges } from '../challenges.js';

const raw = process.env.LAB_UNCOMPRESSED === '1';
const url = new URL(raw ? '../dist/G1-Lab-Uncompressed.html' : '../dist/G1-Lab.html', import.meta.url)
  .href;

async function pageFor(t, fallback = false, options = {}) {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    args: fallback ? ['--disable-webgl'] : [],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 768 },
    ...options,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  t.after(() => assert.deepEqual(errors, []));
  if (raw) {
    await page.addInitScript(() => {
      delete globalThis.DecompressionStream;
    });
  }
  page.setDefaultTimeout(12000);
  await page.goto(url);
  await status(page, '示例预览');
  assert.equal((await page.title()).includes('未压缩版'), raw);
  return page;
}
async function selectLesson(page, number) {
  await page.click('#picker');
  await page
    .locator('#tabs button')
    .nth(number - 1)
    .click();
  assert.ok(await page.locator('#tabs').isHidden());
}

async function status(page, text) {
  await page.waitForFunction((value) => document.querySelector('#status').textContent === value, text);
}
async function execute(page, code) {
  await page.locator('#code').fill(code);
  await page.click('#run');
}
async function end(page) {
  await page.waitForFunction(() => !document.querySelector('#timeline').disabled);
  await page.locator('#timeline').press('End');
  await status(page, '运行完成');
}

test('Line tracking, live steps and reverse inspection preserve student code and timing', async (t) => {
  const page = await pageFor(t, true);
  const line = () => page.getAttribute('#executingLine', 'data-line');
  const step = async (expected, key = 'F10') => {
    await page.keyboard.press(key);
    await page.waitForFunction(() => !document.querySelector('#debugToggle').disabled);
    assert.equal(await line(), String(expected));
  };
  await page.click('#play');
  await status(page, '播放中');
  assert.equal(await line(), '2');
  await page.locator('#timeline').evaluate((s) => {
    s.value = '75';
    s.dispatchEvent(new Event('input'));
  });
  assert.equal(await line(), '5');
  const code = 'for i in range(2):\n    move(0.3,\n         right_shoulder_roll=-50)\n    print(i)\nprint(7)';
  await page.fill('#code', code);
  assert.ok(await page.isHidden('#executingLine'));
  await step(1);
  await status(page, '单步调试');
  assert.match(await page.innerText('#stepReadout'), /i = 0/);
  await step(2);
  const mark = await page.locator('#executingLine').boundingBox();
  assert.ok(mark.height > 38);
  assert.equal(await page.innerText('#time'), '0.30 s');
  assert.equal(await page.innerText('#log'), '');
  await step(4);
  assert.match(await page.innerText('#log'), /0\.30 s\] 0/);
  await step(2, 'Shift+F10');
  assert.equal(await page.innerText('#log'), '');
  await step(4);
  await step(1);
  assert.match(await page.innerText('#stepReadout'), /i = 1/);
  await page.click('#play');
  await status(page, '运行完成');
  assert.equal(await page.inputValue('#code'), code);
  assert.equal(await page.innerText('#time'), '0.60 s');
  assert.match(await page.innerText('#log'), /0\.60 s\] 1\n.* 7$/);
  await page.click('#debugToggle');
  await status(page, '单步回放');
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#debugBar'));
  await page.fill('#code', 'hold(1)\nprint(123)');
  await step(1);
  await page.click('#play');
  await status(page, '运行完成');
  assert.match(await page.innerText('#log'), /123$/);
  await page.fill('#code', 'print(1)\nhold(0)');
  await step(1);
  assert.equal(await page.innerText('#status'), '单步调试');
  assert.match(await page.innerText('#log'), /1$/);
  await page.click('#forwardStep');
  await status(page, '运行出错');
  assert.equal(await page.innerText('#locateError'), '第 2 行');
});

test('Live debugging isolates events on one frame and stops cleanly on reset or edit', async (t) => {
  const page = await pageFor(t, true, { viewport: { width: 360, height: 780 } });
  await selectLesson(page, 9);
  await status(page, '示例预览');
  const source = 'task = Task()\ntask.enter("inspect")\np = camera()\nlamp = p.detect()\ntask.enter("retry")\nhold(1)';
  await page.fill('#code', source);
  await page.click('#debugToggle');
  await status(page, '单步调试');
  const next = async (n) => {
    await page.click('#forwardStep');
    await page.waitForFunction((n) => document.querySelector('#stepReadout').textContent.includes('第 ' + n + ' 行'), n);
  };
  assert.equal(await page.innerText('#phase'), '就绪');
  await next(2);
  assert.equal(await page.innerText('#phase'), '检查');
  await next(3);
  assert.match(await page.innerText('#eventList'), /拍照/);
  assert.equal(await page.innerText('#found'), '未取样');
  await next(4);
  assert.equal(await page.innerText('#found'), '未识别');
  await next(5);
  assert.equal(await page.innerText('#phase'), '等待重试');
  await page.click('#backStep');
  await page.click('#backStep');
  assert.equal(await page.innerText('#found'), '未取样');
  assert.equal(await page.innerText('#phase'), '检查');
  assert.doesNotMatch(await page.innerText('#eventList'), /重试|未识别/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#reset');
  await status(page, '待运行');
  assert.ok(await page.isHidden('#debugBar'));
  await page.click('#debugToggle');
  await status(page, '单步调试');
  await page.fill('#code', 'print(42)');
  await status(page, '待运行');
  await page.click('#run');
  await status(page, '运行完成');
  assert.match(await page.innerText('#log'), /42$/);
});

test('Compare distinct runs on one clock, including short runs and vision scenes', async (t) => {
  const page = await pageFor(t, true);
  assert.ok(await page.isDisabled('#compare'));
  await execute(page, 'move(0.5, right_shoulder_roll=-90)\nhold(0.2)\nprint(91)');
  await end(page);
  await page.click('#compare');
  assert.deepEqual(await page.locator('#pair b').allTextContents(), ['-59.4°', '-89.3°']);
  assert.match(await page.innerText('#pair'), /91/);
  assert.equal(await page.innerText('#compareAt'), '2.00 s');
  await page.locator('#compareTime').press('Home');
  assert.deepEqual(await page.locator('#pair b').allTextContents(), ['-11.5°', '-11.5°']);
  assert.doesNotMatch(await page.innerText('#pair'), /91/);
  await page.selectOption('#compareJoint', '12');
  await page.click('#comparePlay');
  await page.waitForFunction(() => Number(document.querySelector('#compareTime').value) > 2);
  await page.click('#closeCompare');
  await execute(page, 'hold(0)');
  await status(page, '运行出错');
  assert.ok(await page.isEnabled('#compare'));
  await selectLesson(page, 7);
  await status(page, '示例预览');
  assert.ok(await page.isDisabled('#compare'));
  await page.selectOption('#visionScene', 'lamp-red');
  await status(page, '示例预览');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.click('#compare');
  await page.locator('#compareTime').press('Home');
  const colors = await page.locator('#pair canvas').evaluateAll((items) =>
    items.map((c) => [...c.getContext('2d').getImageData(80, 48, 1, 1).data]));
  assert.ok(colors[0][1] > colors[0][0] && colors[1][0] > colors[1][1]);
  assert.ok(await page.evaluate(() => document.querySelector('#comparison').scrollWidth <= innerWidth));
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#comparison'));
});

async function grade(page, expected) {
  await page.click('#judge');
  await page.waitForFunction(() => !!document.getElementById('verdict').dataset.state);
  const message = await page.textContent('#verdict') + ' ' + await page.textContent('#log');
  assert.equal(await page.getAttribute('#verdict', 'data-state'), expected, message);
  assert.equal(await page.innerText('#status'), '运行完成', message);
}

test('Ten independent challenges reject incomplete starters and accept working solutions', async (t) => {
  const page = await pageFor(t, true);
  const solutions = [
    'move(1,left_shoulder_roll=60,right_shoulder_roll=-60)\nhold(0.3)',
    lessons[1].code.replace('range(2)', 'range(3)'),
    lessons[2].code, lessons[3].code.replace('#move', 'move'),
    lessons[4].code, lessons[5].code,
    'move(1, waist_yaw=18)\nhold(0.2)\ncamera()\nhome()\nhold(0.2)\ncamera()',
    'lamp = camera().detect(50,35)\nprint(lamp)',
    't = Task()\nt.check(retries=2)\nt.finish()',
    lessons[9].code,
  ];
  await page.click('#challengeToggle');
  for (const [i, solution] of solutions.entries()) {
    await grade(page, 'failed');
    await page.fill('#code', solution);
    await grade(page, 'passed');
    assert.equal(await page.locator('#tabs .passed').count(), i + 1);
    if (i < 9) await page.click('#nextChallenge');
  }
  assert.ok(await page.isHidden('#nextChallenge'));
  await page.click('#backPractice');
  assert.equal(await page.locator('#tabs .passed').count(), 0);
});

test('Challenge drafts, scene, completion and guide edits stay independent across reloads', async (t) => {
  const page = await pageFor(t, true, { viewport: { width: 360, height: 780 } });
  await selectLesson(page, 8);
  await status(page, '示例预览');
  await page.selectOption('#visionScene', 'lamp-green');
  await status(page, '示例预览');
  await page.fill('#code', 'print("guide")');
  await page.click('#challengeToggle');
  await page.fill('#code', 'print("green red dark red")');
  await grade(page, 'failed');
  const solution = 'print(camera().detect(45, 32))';
  await page.selectOption('#visionScene', 'lamp-dim');
  await page.fill('#code', solution);
  await grade(page, 'passed');
  await page.reload();
  await status(page, '待运行');
  assert.equal(await page.inputValue('#code'), solution);
  assert.equal(await page.innerText('#log'), '');
  assert.ok(await page.isVisible('#challengePanel'));
  assert.match(await page.innerText('#verdict'), /已通过/);
  assert.equal(await page.inputValue('#visionScene'), 'lamp-dim');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#backPractice');
  assert.equal(await page.inputValue('#code'), 'print("guide")');
  assert.equal(await page.inputValue('#visionScene'), 'lamp-green');
  await page.click('#challengeToggle');
  await page.click('#restore');
  await page.click('#approve');
  assert.equal(await page.inputValue('#code'), challenges.detect.starter);
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  await page.click('#backPractice');
  assert.equal(await page.inputValue('#code'), 'print("guide")');
});

test('Chinese diagnostics explain the failing line and keep the original traceback', async (t) => {
  const page = await pageFor(t, true);
  for (const [code, expected, row = 1] of [
    ['mvoe(1)', /mvoe.*move/],
    ['move(1, right_sholder_roll=-50)', /找不到关节.*right_shoulder_roll/],
    ['angle(right_shoulder_roll)', /引号.*angle\("right_shoulder_roll"\)/],
    ['move(1， waist_yaw=15)', /英文符号/],
    ['print("中文，保留")\nif True\n    hold(0.2)', /冒号/, 2],
    ['if True:\nhold(0.2)', /缩进/, 2],
    ['move(1,\n     right_elbow=30', /右括号/],
    ['print("hello)', /引号/],
    ['move(1, -20)', /参数.*move\(1,/],
    ['print(distance() < 1)', /测距.*None/],
    ['print(2 / 0)', /除数/],
  ]) {
    await execute(page, code);
    await status(page, '运行出错');
    assert.match(await page.innerText('#log'), expected, code);
    assert.equal(await page.innerText('#locateError'), '第 ' + row + ' 行', code);
  }
  await page.click('#errorDetails');
  assert.match(await page.innerText('#traceback'), /ZeroDivisionError/);
  await page.click('#close');
  await selectLesson(page, 8);
  await status(page, '示例预览');
  await page.selectOption('#visionScene', 'lamp-off');
  await status(page, '示例预览');
  await execute(page, 'lamp = camera().detect()\nprint(lamp["color"])');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /识别到灯.*None/);
  await page.fill('#code', 'print(1)');
  assert.ok(await page.isHidden('#errorLine'));
});

test('Editor completion inserts working calls, joint names, limits and method arguments', async (t) => {
  const page = await pageFor(t, true);
  const input = page.locator('#code');
  const type = async (text) => {
    await input.fill('');
    await input.pressSequentially(text);
  };
  const selected = () => input.evaluate((e) => e.value.slice(e.selectionStart, e.selectionEnd));
  await type('mo');
  assert.equal(await page.innerText('#suggestion-0 span'), 'move');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'move(1, right_shoulder_roll=-60)');
  assert.equal(await selected(), '1');
  await input.press('Control+Enter');
  await end(page);
  assert.equal(await page.innerText('#target'), '-60.0°');
  await type('move(1, ');
  assert.equal(await page.locator('#suggestions [role=option]').count(), 29);
  assert.match(await page.innerText('#suggestion-0'), /右肩侧抬.*-129°/s);
  await input.press('ArrowDown');
  await input.press('Enter');
  assert.equal(await input.inputValue(), 'move(1, left_shoulder_roll=60)');
  assert.equal(await selected(), '60');
  await type('move(1, right_elbow=');
  assert.match(await page.innerText('#signature'), /-60°.*120°/);
  await input.press('Escape');
  assert.ok(await page.isHidden('#completion'));
  await type('angle("right_el');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'angle("right_elbow")');
  await input.fill('move(1, ri=-45)');
  await input.press('End');
  for (let i = 0; i < 5; i++) await input.press('ArrowLeft');
  await input.press('Control+Space');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'move(1, right_shoulder_roll=-45)');
  await type('camera().de');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'camera().detect()');
  await input.fill('t = Task()\nt.ch');
  await input.press('Control+Space');
  await input.press('Enter');
  assert.equal(await input.inputValue(), 't = Task()\nt.check(retries=1)');
  for (const text of ['# mo', 'print("mo', '"""long\nmo']) {
    await input.fill(text);
    await input.press('Control+Space');
    assert.ok(await page.isHidden('#completion'));
  }
  await type('mo');
  await input.press('Escape');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'mo    ');
});

test('Touch completion fits the viewport and persists only the selected draft', async (t) => {
  const page = await pageFor(t, true, { viewport: { width: 360, height: 760 }, hasTouch: true });
  await page.click('#challengeToggle');
  const code = page.locator('#code');
  await code.fill('');
  await code.pressSequentially('move(1, right_sh');
  const box = await page.locator('#completion').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 360 && box.y >= 0 && box.y + box.height <= 760);
  await page.tap('#suggestion-0');
  assert.equal(await code.inputValue(), 'move(1, right_shoulder_roll=-60)');
  assert.ok(await page.isHidden('#completion'));
  await page.reload();
  await status(page, '待运行');
  assert.equal(await code.inputValue(), 'move(1, right_shoulder_roll=-60)');
  await page.click('#backPractice');
  assert.equal(await code.inputValue(), lessons[0].code);
});

async function exportProgress(page) {
  const downloaded = page.waitForEvent('download');
  await page.click('#exportStudy');
  const file = await downloaded;
  assert.match(file.suggestedFilename(), /^G1-Lab-progress-.*\.json$/);
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}
async function importProgress(page, data) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
  await page.setInputFiles('#studyFile', { name: 'g1.json', mimeType: 'application/json', buffer });
}

test('Progress files restore by lesson id with independent drafts, passed tasks and no script execution', async (t) => {
  const page = await pageFor(t, true);
  await page.evaluate(() => localStorage.setItem('unrelated', 'private-test-value'));
  await end(page);
  await page.click('#choices button[value="-90"]');
  await page.click('#run');
  await end(page);
  await page.click('#practiceToggle');
  await selectLesson(page, 8);
  await status(page, '示例预览');
  await page.selectOption('#visionScene', 'lamp-green');
  await status(page, '示例预览');
  const draft = '# 我的跟练\nprint("保留")\n';
  await page.fill('#code', draft);
  await page.click('#challengeToggle');
  await page.selectOption('#visionScene', 'lamp-dim');
  await page.fill('#code', 'print(camera().detect(50, 35))');
  await grade(page, 'passed');
  const unfinished = 'raise ValueError("没有点击运行")\n';
  await page.fill('#code', unfinished);
  await page.click('#help');
  const saved = await exportProgress(page);
  assert.equal(saved.lessons.length, 10);
  assert.deepEqual(saved.current, { id: 'detect', challenge: true });
  assert.equal(saved.guided, false);
  assert.equal(saved.lessons[0].progress.passed, true);
  assert.equal(saved.lessons[7].challenge.passed, true);
  assert.doesNotMatch(JSON.stringify(saved), /private-test-value/);
  await page.click('#clearStudy');
  await Promise.all([page.waitForEvent('load'), page.click('#approve')]);
  await status(page, '示例预览');
  await page.click('#help');
  await importProgress(page, { ...saved, lessons: [...saved.lessons].reverse() });
  await page.waitForSelector('#confirmEdit[open]');
  assert.match(await page.innerText('#confirmDetail'), /视觉识别.*跟练 1 课、挑战 1 题/);
  await page.click('#approve');
  await status(page, '待运行');
  assert.equal(await page.inputValue('#code'), unfinished);
  assert.equal(await page.innerText('#log'), '');
  assert.equal(await page.inputValue('#visionScene'), 'lamp-dim');
  assert.ok(await page.isVisible('#challengePanel'));
  assert.equal(await page.locator('#tabs .passed').count(), 1);
  await page.reload();
  await status(page, '待运行');
  await page.click('#help');
  assert.deepEqual(await exportProgress(page), saved);
  await page.click('#close');
  await page.click('#backPractice');
  assert.equal(await page.inputValue('#code'), draft);
  assert.equal(await page.inputValue('#visionScene'), 'lamp-green');
  assert.equal(await page.locator('#tabs .passed').count(), 1);
  assert.equal(await page.getAttribute('#practiceToggle', 'aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => localStorage.getItem('unrelated')), 'private-test-value');
});

test('Invalid backups, cancellation and quota failure preserve existing local records', async (t) => {
  const page = await pageFor(t, true, { viewport: { width: 360, height: 780 } });
  await page.fill('#code', 'print("保留我的代码")');
  await page.click('#help');
  const original = await exportProgress(page);
  const existing = () => page.evaluate(() => Object.entries(localStorage).sort());
  const before = await existing();
  const duplicate = structuredClone(original);
  duplicate.lessons[0].id = duplicate.lessons[1].id;
  const invalidScene = structuredClone(original);
  invalidScene.lessons[2].challenge.scene = 'unknown';
  const wrongFlag = structuredClone(original);
  wrongFlag.lessons[3].progress.passed = 'yes';
  for (const invalid of [
    Buffer.from('{'), { ...original, version: 999 }, duplicate, invalidScene, wrongFlag, Buffer.alloc(4194305),
  ]) {
    await page.evaluate(() => { document.querySelector('#transferStatus').textContent = ''; });
    await importProgress(page, invalid);
    await page.waitForFunction(() => !!document.querySelector('#transferStatus').textContent);
    assert.equal(await page.getAttribute('#transferStatus', 'data-error'), 'true');
    assert.ok(await page.isHidden('#confirmEdit'));
    assert.deepEqual(await existing(), before);
  }
  const changed = structuredClone(original);
  changed.lessons[0].code = 'print(12)';
  await importProgress(page, changed);
  await page.click('#decline');
  assert.deepEqual(await existing(), before);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    let writes = 0;
    Storage.prototype.setItem = function (...args) {
      if (++writes === 3) throw new DOMException('full', 'QuotaExceededError');
      return set.apply(this, args);
    };
  });
  await importProgress(page, changed);
  await page.click('#approve');
  assert.match(await page.innerText('#transferStatus'), /导入失败/);
  assert.deepEqual(await existing(), before);
  assert.deepEqual(await exportProgress(page), original);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('Ten guided edits, from the first reading to an early patrol return', async (t) => {
  const page = await pageFor(t, true);
  const panel = page.locator('#practice');
  const action = page.locator('#stepAction');
  const code = page.locator('#code');
  const step = () => panel.getAttribute('data-step');
  const edits = [
    ['-60', '-90', /-59\.4° → -89/],
    ['2', '3', /2 次 → 3 次/],
    ['3', '0.1', /10 次/],
    ['#move', null, /先转腰再抬臂/],
    ['3', '1', /误触发/],
    ['5', '40', /17 次 → 3 次/],
    ['18', '-18', /绿灯向左移/],
    ['50', '5', /小红点/],
    ['1', '0.1', /未知/],
    ['#if', null, /跳过 C/],
  ];
  const noOverflow = () => page.evaluate(() => {
    const bar = document.querySelector('.filebar');
    return document.documentElement.scrollWidth <= innerWidth && bar.scrollWidth <= bar.clientWidth;
  });
  assert.equal(edits.length, lessons.length);
  const snapshots = [];
  for (const [i, [from, to, outcome]] of edits.entries()) {
    if (i === 1) await page.setViewportSize({ width: 360, height: 780 });
    if (i === 6) await page.setViewportSize({ width: 390, height: 844 });
    await status(page, '示例预览');
    assert.equal(await step(), '1');
    assert.equal(await page.innerText('#lessonName'), lessons[i].name);
    if (i === 4 || i === 7) {
      assert.equal(await action.innerText(), '切换场景');
      await action.click();
      await status(page, '示例预览');
      assert.equal(await page.inputValue(i === 4 ? '#scene' : '#visionScene'), i === 4 ? 'pass' : 'lamp-off');
    }
    if (!i) await page.click('#run');
    await end(page);
    assert.equal(await step(), '2');
    assert.ok((await page.innerText('.practiceTarget')).startsWith(from));
    assert.ok(await noOverflow());
    await action.click();
    if (to !== null) {
      const selected = await code.evaluate((c) => c.value.slice(c.selectionStart, c.selectionEnd));
      assert.equal(selected, from);
      await page.keyboard.insertText(to);
    } else {
      assert.equal(await code.inputValue(), lessons[i].code.replace(from, from.slice(1)));
    }
    assert.equal(await step(), '3');
    assert.equal(await page.locator('#tabs .passed').count(), i);
    await page.click('#run');
    await status(page, '播放中');
    assert.equal(await action.innerText(), '看结果');
    await action.click();
    await status(page, '运行完成');
    assert.match(await page.innerText('#prompt'), outcome);
    assert.equal(await step(), 'done');
    assert.ok(await noOverflow());
    assert.equal(await page.locator('#tabs .passed').count(), i + 1);
    snapshots.push(await code.inputValue());
    await action.click();
  }
  assert.ok(await page.isVisible('#tabs'));
  await page.reload();
  await status(page, '待运行');
  assert.equal(await page.innerText('#lessonName'), lessons.at(-1).name);
  assert.equal(await page.locator('#tabs .passed').count(), lessons.length);
  for (let i = lessons.length - 1; i >= 0; i--) {
    if (i < lessons.length - 1) await page.click('#prev');
    assert.equal(await code.inputValue(), snapshots[i]);
    assert.equal(await step(), 'done');
    assert.match(await page.innerText('#prompt'), edits[i][2]);
    assert.ok(await page.isDisabled('#play'));
  }
  await page.click('#restore');
  await page.click('#approve');
  await status(page, '示例预览');
  await page.reload();
  await status(page, '示例预览');
  assert.equal(await code.inputValue(), lessons[0].code);
  assert.equal(await step(), '1');
  assert.equal(await page.locator('#tabs .passed').count(), lessons.length - 1);
});

test('Resume the last lesson, observation, scene and exact edits without running a draft', async (t) => {
  const page = await pageFor(t, true);
  const step = () => page.getAttribute('#practice', 'data-step');
  await end(page);
  await page.reload();
  await status(page, '示例预览');
  assert.equal(await step(), '2');
  assert.equal(await page.innerText('.practiceTarget'), '-60');
  await page.click('#choices button[value="-90"]');
  await page.reload();
  await status(page, '待运行');
  assert.equal(await step(), '3');
  assert.ok(await page.isDisabled('#play'));
  await page.click('#run');
  await end(page);
  assert.match(await page.innerText('#prompt'), /-59\.4° → -89/);
  await selectLesson(page, 8);
  await status(page, '示例预览');
  await page.click('#stepAction');
  await status(page, '示例预览');
  await page.click('#practiceToggle');
  const draft = '# 未写完\nraise ValueError("请勿自动运行")\n';
  await page.fill('#code', draft);
  await page.reload();
  await status(page, '待运行');
  assert.equal(await page.innerText('#lessonName'), lessons[7].name);
  assert.equal(await page.inputValue('#visionScene'), 'lamp-off');
  assert.equal(await page.inputValue('#code'), draft);
  assert.equal(await page.innerText('#log'), '');
  assert.ok(await page.isHidden('#practice'));
  assert.equal(await page.locator('#tabs .passed').count(), 1);
  await page.click('#run');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /请勿自动运行/);
  await page.fill('#code', '');
  await page.reload();
  await status(page, '待运行');
  assert.equal(await page.inputValue('#code'), '');
  await page.evaluate(() => localStorage.setItem('unrelated', 'keep'));
  await page.click('#help');
  assert.match(await page.innerText('#studySummary'), /1 \/ 10/);
  await page.click('#clearStudy');
  await page.click('#decline');
  assert.equal(await page.inputValue('#code'), '');
  await page.click('#clearStudy');
  await Promise.all([page.waitForEvent('load'), page.click('#approve')]);
  await status(page, '示例预览');
  assert.equal(await page.inputValue('#code'), lessons[0].code);
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  assert.ok(await page.isVisible('#practice'));
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['unrelated']);
});

test('Bad or unavailable storage never prevents offline lessons or claims an unsaved edit', async (t) => {
  const page = await pageFor(t, true);
  await page.fill('#code', '# 保留这份草稿');
  await page.evaluate(() => {
    localStorage.setItem('g1-lab:v1:lesson:wave', 'invalid json');
    localStorage.setItem('g1-lab:v1:lesson:greet', JSON.stringify({
      scene: 'unknown', code: 5, progress: { passed: 'not a boolean' },
    }));
  });
  await page.reload();
  await status(page, '待运行');
  assert.equal(await page.inputValue('#code'), '# 保留这份草稿');
  assert.equal(await page.innerText('#storageNotice'), '部分记录损坏');
  await selectLesson(page, 2);
  await status(page, '示例预览');
  assert.equal(await page.inputValue('#code'), lessons[1].code);
  await selectLesson(page, 5);
  await status(page, '示例预览');
  assert.equal(await page.inputValue('#scene'), 'approach');
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.fill('#code', 'print(42)');
  assert.equal(await page.innerText('#storageNotice'), '本机未保存');
  await page.click('#run');
  await status(page, '运行完成');
  assert.match(await page.innerText('#log'), /42/);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError'); },
    });
  });
  await page.reload();
  await status(page, '示例预览');
  assert.equal(await page.innerText('#storageNotice'), '本机未保存');
  await page.fill('#code', 'print(7)');
  await selectLesson(page, 2);
  await status(page, '示例预览');
  await selectLesson(page, 1);
  assert.equal(await page.inputValue('#code'), 'print(7)');
  assert.equal(await page.innerText('#storageNotice'), '本机未保存');
});

test('Guide respects the draft, checks evidence and stays optional', async (t) => {
  const page = await pageFor(t, true);
  const step = () => page.getAttribute('#practice', 'data-step');
  const code = page.locator('#code');
  await end(page);
  await page.click('#practiceToggle');
  assert.ok(await page.isHidden('#practice'));
  assert.equal(await page.locator('.practiceTarget').count(), 0);
  await page.click('#choices button[value="-30"]');
  await page.click('#practiceToggle');
  assert.match(await code.inputValue(), /=-30/);
  assert.equal(await step(), '2');
  await page.click('#next');
  await status(page, '示例预览');
  await page.click('#prev');
  await status(page, '待运行');
  assert.equal(await step(), '2');
  assert.match(await code.inputValue(), /=-30/);
  await page.click('#choices button[value="-90"]');
  assert.equal(await step(), '3');
  await execute(page, (await code.inputValue()) + '\nhold(0)');
  await status(page, '运行出错');
  assert.equal(await page.innerText('#stepAction'), '定位');
  await page.click('#stepAction');
  assert.equal(await code.evaluate((c) => c.value.slice(c.selectionStart, c.selectionEnd)), 'hold(0)');
  await execute(page, 'move(1.2, right_shoulder_roll = -90)\nhome()\nprint("右臂抬高了")');
  await end(page);
  assert.equal(await step(), '3');
  assert.match(await page.innerText('#prompt'), /检查右肩/);
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  await execute(page, lessons[0].code.replace('=-60', ' = -90.0'));
  await end(page);
  assert.equal(await step(), 'done');
  await page.click('#stepAction');
  await status(page, '示例预览');
  await page.click('#prev');
  await status(page, '待运行');
  assert.equal(await step(), 'done');
  await page.click('#restore');
  await page.click('#approve');
  await status(page, '示例预览');
  assert.equal(await step(), '1');
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  await selectLesson(page, 4);
  await status(page, '示例预览');
  const duplicate = lessons[3].code + '\n#move(0.6, left_shoulder_roll=60)';
  await execute(page, duplicate);
  await end(page);
  assert.equal(await page.innerText('#stepAction'), '恢复示例');
  await page.click('#stepAction');
  await page.click('#decline');
  assert.equal(await code.inputValue(), duplicate);
  await selectLesson(page, 5);
  await status(page, '示例预览');
  await execute(page, lessons[4].code.replace('needed = 3', 'needed = 1'));
  await end(page);
  assert.equal(await page.innerText('#stepAction'), '切换场景');
  assert.equal(await page.locator('#tabs .passed').count(), 0);
  await page.click('#stepAction');
  await status(page, '待运行');
  assert.equal(await page.inputValue('#scene'), 'pass');
  assert.equal(await step(), '3');
  assert.match(await code.inputValue(), /needed = 1/);
  await page.click('#run');
  await end(page);
  assert.equal(await step(), 'done');
});

test('Offline file, real Python, playback, editing, joint limits and error recovery', async (t) => {
  const page = await pageFor(t);
  assert.equal(await page.locator('#joint option').count(), 29);
  assert.equal(await page.locator('#duration').innerText(), '2.00 s');
  assert.equal(await page.locator('#actual').innerText(), '-11.5°');
  await page.click('#run');
  await status(page, '运行完成');
  assert.equal(await page.locator('#target').innerText(), '-60.0°');
  assert.equal(await page.locator('#actual').innerText(), '-59.4°');
  assert.match(await page.innerText('#log'), /右肩角度 -59.4/);
  const exported = page.waitForEvent('download');
  await page.click('#csv');
  const csv = await exported;
  const rows = (await readFile(await csv.path(), 'utf8')).trim().split('\n');
  assert.equal(rows.length, 102);
  assert.equal(rows[0].split(',').at(-1), 'q28_rad');
  assert.ok(Math.abs(Number(rows[101].split(',')[24]) + (59.4 * Math.PI) / 180) < 0.001);
  const saved = page.waitForEvent('download');
  await page.click('#save');
  assert.equal(await readFile(await (await saved).path(), 'utf8'), lessons[0].code);
  await execute(page, lessons[0].code.replace('=-60', '=-90'));
  await end(page);
  assert.equal(await page.innerText('#target'), '-90.0°');
  assert.ok(parseFloat(await page.innerText('#actual')) < -88);
  await page.click('#reset');
  assert.equal(await page.innerText('#actual'), '-11.5°');
  await page.click('#play');
  await status(page, '播放中');
  await page.click('#play');
  assert.equal(await page.locator('#play').getAttribute('title'), '播放');
  for (const [bad, reason] of [
    ['move(1,right_elbow=-999)', '目标角度'],
    ['move(1,shoulderr=0)', '找不到关节'],
    ['hold(0)', '时长'],
    ['hold(0.1)\nhold(30)', '总时长'],
    ['move(1,', 'SyntaxError'],
  ]) {
    await execute(page, bad);
    await status(page, '运行出错');
    assert.ok((await page.innerText('#log')).includes(reason), await page.innerText('#log'));
  }
  await execute(page, 'print("恢复成功")');
  await status(page, '运行完成');
  assert.match(await page.innerText('#log'), /恢复成功/);
  await page.click('#reference');
  assert.equal(await page.locator('#joints tr').count(), 29);
  await page.click('#close');
});

test('Low graphics mode, loops, feedback changes control flow, gyroscope and saved drafts', async (t) => {
  const page = await pageFor(t, true);
  assert.equal(await page.innerText('#lite'), '骨架视图');
  await selectLesson(page, 2);
  await status(page, '示例预览');
  await end(page);
  assert.match(await page.innerText('#log'), /挥手次数 2/);
  await selectLesson(page, 3);
  await status(page, '示例预览');
  await end(page);
  assert.match(await page.innerText('#log'), /开始转腰/);
  await page.selectOption('#joint', { label: '转腰' });
  assert.equal(await page.innerText('#target'), '35.0°');
  const modified = lessons[2].code.replace('error < 3', 'error < 0.1');
  await execute(page, modified);
  await end(page);
  assert.match(await page.innerText('#log'), /等待超时/);
  assert.equal(await page.innerText('#target'), '0.0°');
  await selectLesson(page, 4);
  await status(page, '示例预览');
  await end(page);
  assert.match(await page.innerText('#log'), /转速 [1-9]/);
  await selectLesson(page, 3);
  assert.equal(await page.inputValue('#code'), modified);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await execute(page, 'while True:\n    pass');
  await status(page, '计算中');
  await page.click('#reset');
  assert.equal(await page.locator('#run').isEnabled(), true);
  await execute(page, 'while True:\n    pass');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /计算超时/);
  assert.ok(await page.isHidden('#locateError'));
  assert.ok(await page.isHidden('#errorDetails'));
  await execute(page, 'print(42)');
  await status(page, '运行完成');
  assert.match(await page.innerText('#log'), /42/);
});

test('Python errors identify student code, preserve full details and clear after edits', async (t) => {
  const page = await pageFor(t, true);
  const code = page.locator('#code');
  const source = 'def check():\n    hold(0)\ncheck()';
  await execute(page, source);
  await status(page, '运行出错');
  assert.equal(await page.innerText('#locateError'), '第 2 行');
  assert.equal(await code.getAttribute('aria-invalid'), 'true');
  assert.match(await page.innerText('#log'), /时长/);
  assert.doesNotMatch(await page.innerText('#log'), /Traceback|g1_lab\.py/);
  await page.click('#errorDetails');
  assert.match(await page.innerText('#traceback'), /line 2, in check[\s\S]*g1_lab\.py/);
  await page.keyboard.press('Escape');
  await page.click('#locateError');
  const selection = () => code.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
  assert.equal(await selection(), '    hold(0)');
  await code.fill('hold(0.2)');
  assert.ok(await page.isHidden('#errorLine'));
  assert.ok(await page.isHidden('#errorDetails'));
  assert.equal(await code.getAttribute('aria-invalid'), null);
  await page.setViewportSize({ width: 360, height: 780 });
  await execute(page, '# a\n'.repeat(35) + 'move(1,\n');
  await status(page, '运行出错');
  assert.equal(await page.innerText('#locateError'), '第 36 行');
  await page.click('#locateError');
  assert.equal(await selection(), 'move(1,');
  const mark = await page.locator('#errorLine').boundingBox();
  const editor = await code.boundingBox();
  assert.ok(mark.y >= editor.y && mark.y + mark.height <= editor.y + editor.height);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await execute(page, 'print(42)');
  await status(page, '运行完成');
  assert.ok(await page.isHidden('#locateError'));
});

for (const fallback of [false, true]) {
  test('Joint picking, alternate axes and non-destructive curve inspection, ' +
      (fallback ? 'skeleton' : 'model'), async (t) => {
    const page = await pageFor(t, fallback);
    const select = (i) => page.selectOption('#joint', String(i));
    const position = async (i) => {
      await select(i);
      const box = await page.locator('#marker').boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const knee = await position(9);
    const shoulder = await position(23);
    await page.mouse.move(...knee);
    assert.ok(await page.isVisible('#jointHover'));
    await page.mouse.click(...knee);
    assert.equal(await page.inputValue('#joint'), '9');
    assert.ok(await page.isHidden('#axisOptions'));
    await page.mouse.click(...shoulder);
    await page.locator('#axisOptions button').filter({ hasText: '右肩旋转' }).click();
    assert.equal(await page.inputValue('#joint'), '24');
    assert.ok(await page.isHidden('#axisOptions'));
    await page.mouse.move(...knee);
    await page.mouse.down();
    await page.mouse.move(knee[0] + 50, knee[1]);
    await page.mouse.up();
    assert.equal(await page.inputValue('#joint'), '24');
    await select(23);
    const plot = await page.locator('#chart').boundingBox();
    const middle = plot.x + 47 + (plot.width - 61) / 2;
    await page.mouse.move(middle, plot.y + 30);
    assert.match(await page.innerText('#probe'), /1.00 s · 误差 [\d.]+°/);
    assert.equal(await page.innerText('#time'), '0.00 s');
    await page.mouse.click(middle, plot.y + 30);
    assert.ok(await page.isHidden('#probe'));
    assert.equal(await page.innerText('#time'), '1.00 s');
    const cursor = await page.locator('#chartCursor').boundingBox();
    assert.ok(Math.abs(cursor.x - middle) < 1);
    const pausedKnee = await position(9);
    await select(23);
    await page.mouse.click(...pausedKnee);
    assert.equal(await page.inputValue('#joint'), '9');
    assert.equal(await page.innerText('#time'), '1.00 s');
  });
}

test('Touch selection and curve inspection on a narrow screen', async (t) => {
  const page = await pageFor(t, true, {
    hasTouch: true,
    isMobile: true,
    viewport: { width: 375, height: 812 },
  });
  const shoulder = await page.locator('#marker').boundingBox();
  await page.touchscreen.tap(shoulder.x + shoulder.width / 2, shoulder.y + shoulder.height / 2);
  await page.locator('#axisOptions button').filter({ hasText: '右肩旋转' }).tap();
  assert.equal(await page.inputValue('#joint'), '24');
  await page.selectOption('#joint', '23');
  const chart = page.locator('#chart');
  await chart.scrollIntoViewIfNeeded();
  await chart.evaluate((el) => {
    el.addEventListener('pointerdown', () => {
      const probe = document.querySelector('#probe');
      if (!probe.hidden) el.dataset.sample = probe.textContent;
    }, { once: true });
  });
  const box = await chart.boundingBox();
  await chart.tap({ position: { x: 47 + (box.width - 61) / 2, y: 30 } });
  assert.match(await chart.getAttribute('data-sample'), /1\.00 s · 误差 [\d.]+°/);
  assert.ok(await page.isHidden('#probe'));
  assert.equal(await page.innerText('#time'), '1.00 s');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

async function selectScene(page, id) {
  await page.selectOption('#scene', id);
  await status(page, '示例预览');
  await end(page);
}

async function rangeRows(page) {
  const exported = page.waitForEvent('download');
  await page.click('#sensorCsv');
  const csv = await exported;
  const lines = (await readFile(await csv.path(), 'utf8')).trim().split('\n');
  assert.equal(lines.shift(), 'time_s,distance_m,reads,waist_yaw_deg,right_elbow_deg');
  return lines.map((line) => line.split(','));
}

test('A short crossing only triggers a greeting when the sample count is reduced', async (t) => {
  const page = await pageFor(t, true);
  assert.ok(await page.locator('#rangePanel').isHidden());
  await selectLesson(page, 5);
  await status(page, '示例预览');
  assert.equal(await page.innerText('#reading'), '2.33 m');
  await end(page);
  assert.match(await page.innerText('#log'), /1.40 s\] 目标靠近，挥手/);
  assert.equal(await page.innerText('#reading'), '0.73 m');
  const rows = await rangeRows(page);
  assert.equal(rows.length, 216);
  assert.equal(rows.filter((row) => row[2] === '1').length, 15);
  assert.ok(rows.some((row) => Number(row[4]) < -40));
  await selectScene(page, 'far');
  assert.equal(await page.innerText('#reading'), '2.33 m');
  assert.match(await page.innerText('#log'), /保持站姿/);
  await selectScene(page, 'empty');
  assert.equal(await page.innerText('#reading'), '未命中');
  assert.doesNotMatch(await page.innerText('#log'), /连续命中/);
  await selectScene(page, 'pass');
  assert.match(await page.innerText('#log'), /连续命中 1[\s\S]*保持站姿/);
  assert.doesNotMatch(await page.innerText('#log'), /连续命中 2/);
  const crossing = await rangeRows(page);
  assert.equal(crossing.filter((row) => row[1] && row[2] === '1').length, 1);
  await execute(page, lessons[4].code.replace('needed = 3', 'needed = 1'));
  await end(page);
  assert.match(await page.innerText('#log'), /1.00 s\] 目标靠近，挥手/);
  await page.selectOption('#scene', 'far');
  await status(page, '待运行');
  assert.ok(await page.locator('#sensorCsv').isDisabled());
  assert.equal(await page.innerText('#reading'), '待运行');
  await page.click('#run');
  await end(page);
  assert.match(await page.innerText('#log'), /保持站姿/);
});

test('Search follows the measured ray, and coarse sampling can miss a visible target', async (t) => {
  const page = await pageFor(t);
  await selectLesson(page, 6);
  await status(page, '示例预览');
  await page.click('#expand');
  assert.equal(await page.innerText('#expand'), '收起');
  await end(page);
  assert.match(await page.innerText('#log'), /朝向 25 °/);
  assert.equal(await page.innerText('#reading'), '1.43 m');
  await selectScene(page, 'right');
  assert.match(await page.innerText('#log'), /朝向 -25 °/);
  assert.ok(Math.abs(parseFloat(await page.innerText('#actual')) + 25) < 0.2);
  await selectScene(page, 'front');
  assert.ok(Math.abs(parseFloat(await page.innerText('#actual'))) < 0.2);
  await selectScene(page, 'empty');
  assert.match(await page.innerText('#log'), /未发现目标/);
  assert.equal(await page.innerText('#reading'), '未命中');
  await selectScene(page, 'left');
  await execute(page, lessons[5].code.replace('step = 5', 'step = 40'));
  await end(page);
  assert.match(await page.innerText('#log'), /未发现目标/);
  const rows = await rangeRows(page);
  assert.ok(rows.some((row) => row[1] && row[2] === '0'));
  assert.equal(rows.filter((row) => row[2] === '1').length, 3);
  assert.ok(rows.every((row) => row[2] === '0' || row[1] === ''));
  // Inspect the first narrow layout synchronously, before a resize callback can run.
  const narrow = await page.locator('.plot').evaluate((plot) => {
    plot.style.width = '340px';
    const cursor = plot.querySelector('#chartCursor');
    const result = { right: plot.clientWidth - cursor.offsetLeft, width: plot.scrollWidth };
    plot.style.removeProperty('width');
    return result;
  });
  assert.deepEqual(narrow, { right: 14, width: 340 });
  await page.setViewportSize({ width: 360, height: 780 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await selectLesson(page, 1);
  await status(page, '示例预览');
  assert.ok(await page.locator('#rangePanel').isHidden());
  assert.equal(await page.innerText('#expand'), '展开');
});

async function visionLesson(page, number) {
  await selectLesson(page, number);
  await status(page, '示例预览');
  assert.ok(await page.locator('#visionPanel').isVisible());
  assert.ok(await page.locator('#rangePanel').isHidden());
}

async function visionScene(page, id) {
  await page.selectOption('#visionScene', id);
  await status(page, '示例预览');
  await end(page);
}

test('Offline RGB snapshots are stable, respond to waist motion and support pixel segmentation', async (t) => {
  const page = await pageFor(t, true);
  await visionLesson(page, 7);
  assert.equal(await page.innerText('#pixelRGB'), '35, 223, 135');
  await end(page);
  assert.notEqual(await page.innerText('#pixelRGB'), '35, 223, 135');
  await execute(
    page,
    'im = camera()\nmove(1,waist_yaw=18)\nprint(im.pixel(80,48), camera().pixel(80,48))',
  );
  await end(page);
  const livePixel = await page.innerText('#pixelRGB');
  assert.notEqual(livePixel, '35, 223, 135');
  assert.equal(await page.innerText('#log'), `[1.00 s] (35, 223, 135) (${livePixel})`);
  const shot = page.waitForEvent('download');
  await page.click('#snapshot');
  const png = await readFile(await (await shot).path());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [160, 96]);
  await execute(page, 'camera().pixel(160,0)');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /像素坐标/);
  await visionLesson(page, 8);
  await end(page);
  assert.match(await page.innerText('#found'), /红灯/);
  await visionScene(page, 'lamp-green');
  assert.match(await page.innerText('#found'), /绿灯/);
  await visionScene(page, 'lamp-dim');
  assert.equal(await page.innerText('#found'), '未识别');
  await execute(page, lessons[7].code.replace('contrast = 65', 'contrast = 35'));
  await end(page);
  assert.match(await page.innerText('#found'), /红灯/);
  await page.selectOption('#visionScene', 'lamp-off');
  await status(page, '待运行');
  await execute(page, lessons[7].code);
  await end(page);
  assert.equal(await page.innerText('#found'), '未识别');
  await execute(page, lessons[7].code.replace('area = 50', 'area = 5'));
  await end(page);
  assert.match(await page.innerText('#found'), /红灯/);
  await execute(page, 'camera().detect(0)');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /最小面积/);
});

test('Task transitions distinguish delayed, missing, and red signals and reject invalid jumps', async (t) => {
  const page = await pageFor(t, true);
  await visionLesson(page, 9);
  await end(page);
  assert.match(await page.innerText('#eventList'), /等待重试[\s\S]*绿灯[\s\S]*正常/);
  assert.match(await page.innerText('#log'), /检查结果 ok/);
  await visionScene(page, 'lamp-off');
  assert.match(await page.innerText('#log'), /检查结果 unknown/);
  await visionScene(page, 'lamp-red');
  assert.match(await page.innerText('#log'), /检查结果 alert/);
  assert.doesNotMatch(await page.innerText('#eventList'), /等待重试/);
  await visionScene(page, 'lamp-blink');
  await execute(page, lessons[8].code.replace('delay = 1', 'delay = 0.1'));
  await end(page);
  assert.match(await page.innerText('#log'), /检查结果 unknown/);
  await execute(page, 'Task().enter("ok")');
  await status(page, '运行出错');
  assert.match(await page.innerText('#log'), /不能从「就绪」/);
});

test('Patrol inspects A/B/C in order, records evidence, retries and stops before the barrier', async (t) => {
  const page = await pageFor(t, true);
  await visionLesson(page, 10);
  assert.equal(await page.innerText('#metres'), '0.00 m');
  await end(page);
  assert.match(await page.innerText('#log'), /A ok[\s\S]*B alert[\s\S]*C ok[\s\S]*done/);
  assert.equal(await page.innerText('#metres'), '0.00 m');
  assert.match(await page.innerText('#waypoints'), /B 告警/);
  const download = page.waitForEvent('download');
  await page.click('#eventCsv');
  const events = (await readFile(await (await download).path(), 'utf8')).trim().split('\n');
  assert.ok(
    events.some((row) => row.includes('route-red,3.000,B,detect,inspect,') && row.includes(',red,')),
  );
  await page.locator('#eventList button').filter({ hasText: 'B · 红灯' }).click();
  assert.equal(await page.innerText('#metres'), '3.00 m');
  assert.equal(await page.innerText('#pixelRGB'), '244, 63, 66');
  await page.click('#viewPose');
  assert.ok(await page.locator('#skeleton').isVisible());
  await page.click('#backToVision');
  await visionScene(page, 'route-ok');
  assert.match(await page.innerText('#log'), /B ok/);
  await visionScene(page, 'route-lost');
  assert.match(await page.innerText('#log'), /B unknown/);
  assert.match(await page.innerText('#eventList'), /B · 等待重试/);
  await visionScene(page, 'route-block');
  assert.match(await page.innerText('#log'), /通道受阻[\s\S]*aborted/);
  assert.doesNotMatch(await page.innerText('#log'), /B ok|C ok/);
  assert.equal(await page.innerText('#metres'), '0.00 m');
  await page.locator('#eventList button').filter({ hasText: '通道受阻' }).click();
  assert.equal(await page.innerText('#metres'), '2.15 m');
  await page.setViewportSize({ width: 360, height: 770 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await selectLesson(page, 1);
  await status(page, '示例预览');
  assert.ok(await page.locator('#visionPanel').isHidden());
  assert.ok(await page.locator('#skeleton').isVisible());
});

test('Lesson controls, parameter editing, simulation focus and timeline scrubbing', async (t) => {
  const page = await pageFor(t, true);
  assert.ok(await page.isDisabled('#prev'));
  assert.ok(await page.isHidden('#tabs'));
  await page.click('#picker');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#tabs'));
  await page.click('#hint');
  assert.equal(await page.innerText('#intro'), lessons[0].intro);
  await page.keyboard.press('Escape');
  await page.click('#focusStage');
  assert.ok(await page.isHidden('#code'));
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#code'));
  await page.click('#next');
  await status(page, '示例预览');
  assert.equal(await page.innerText('#lessonName'), '挥手');
  await page.click('#prev');
  await status(page, '示例预览');
  await page.click('#choices button[value="-90"]');
  assert.equal(await page.inputValue('#code'), lessons[0].code.replace('=-60', '=-90'));
  await status(page, '待运行');
  await page.locator('#code').press('Control+Enter');
  await status(page, '播放中');
  const box = await page.locator('#chart').boundingBox();
  const point = (frac) => box.x + 47 + frac * (box.width - 61);
  await page.mouse.move(point(0.25), box.y + 30);
  await page.mouse.down();
  await page.mouse.move(point(0.75), box.y + 30);
  await page.mouse.up();
  assert.equal(await page.innerText('#time'), '1.50 s');
  await status(page, '已暂停');
  await end(page);
  assert.equal(await page.innerText('#target'), '-90.0°');
  await page.click('#restore');
  await page.click('#decline');
  assert.match(await page.inputValue('#code'), /-90/);
  await page.click('#restore');
  await page.click('#approve');
  await status(page, '示例预览');
  assert.equal(await page.inputValue('#code'), lessons[0].code);
  await page.fill('#code', 'print(42)');
  assert.ok(await page.isHidden('#params'));
  await page.setViewportSize({ width: 360, height: 780 });
  for (let n = 2; n <= 10; n++) {
    await selectLesson(page, n);
    await status(page, '示例预览');
    assert.ok(await page.isVisible('#params'));
    assert.equal(await page.locator('#choices [aria-pressed=true]').count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.ok(await page.isDisabled('#next'));
  assert.equal(await page.locator('#eventList button:visible').count(), 3);
  await page.click('#allEvents');
  assert.ok((await page.locator('#eventList button:visible').count()) > 3);
});
