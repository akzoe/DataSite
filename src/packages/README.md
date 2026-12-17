# 深模块

复制或删除 [example](example/index.ts) 即可。运行 `npm run lint:boundaries` 检查引用，`npm run test:packages` 测试公开行为。`npm run verify` 包含两项检查。

```text
src/packages/example/
  index.ts               对外入口
  lib/impl.ts            私有实现
  tests/example.test.ts  通过 ../index 测试
```

1. **外部只引用包根文件。** 包是 `src/packages/` 的直接子目录。应用和其他包可引用 `index.ts`、`client.ts` 等多个小入口。禁止穿透任何子目录。避免用一个桶文件重新导出整个目录。
2. **包内实现可相互引用。** 实现通常放在 `lib/`。包内不嵌套其他包，生产代码不能依赖 `tests/`。
3. **测试走公开入口。** 包内 `tests/` 可引用任意包的根文件及本包的测试夹具，不能直接引用本包或其他包的私有实现。
4. **禁止循环依赖。** 出现环时，先确认谁拥有这项行为，再调整引用方向。仅换一个导出文件无法解除循环。

5. **按运行环境选择入口。** `client.ts` 面向页面，`server.ts` 和 `*.server.ts` 从 Worker 入口检查。Node 工具用 `.mjs` 和带扩展名的纯函数入口。跨环境测试在 [tests](../../tests/) 通过公开入口运行。具体归属见[模块索引](../../docs/DEEP-MODULES.md)。
