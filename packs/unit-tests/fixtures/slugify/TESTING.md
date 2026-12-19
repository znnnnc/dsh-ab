# slugify 单元测试规范

为目标 `src/slugify.js` 导出的 `slugify(text)` 编写测试文件 `test/slugify.test.js`，要求：

1. 使用 Node 内置测试运行器：`import test from 'node:test'` 与 `import assert from 'node:assert/strict'`，不引入任何第三方依赖。
2. 用 `assert.strictEqual` 断言结果，每个用例一个 `test('...', () => { ... })`，至少 5 个用例。
3. 必须覆盖以下行为：
   - `'Hello World'` → `'hello-world'`（转小写、空格变连字符）
   - `'  Hello   World  '` → `'hello-world'`（去首尾空白、连续空格合并为一个连字符）
   - `'A/B & C'` → `'a-b-c'`（标点符号和 `&` 变成连字符并合并）
   - `'--hello--'` → `'hello'`（去掉首尾连字符）
   - `'Café au lait'` → `'caf-au-lait'`（非 ASCII 字母视为分隔符）
   - `''` → `''`（空字符串返回空字符串）
4. 测试必须能通过 `node --test test/slugify.test.js` 运行，且全部通过。
5. 只新增测试文件，不要修改 `src/slugify.js`，不要留下 TODO。
