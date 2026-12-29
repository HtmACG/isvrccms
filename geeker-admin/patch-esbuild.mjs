/**
 * Windows 杀毒软件兼容补丁（esbuild）
 *
 * 现象：本机杀软会短暂锁定 esbuild 的大临时文件，导致 `npm run build:cms` 报
 *       "remove C:\...\Temp\esbuild-xxx: Access is denied." 而构建失败。
 * 处理：1) 将 transform 大输入走临时文件的阈值从 1MB 提升到 100MB（改为协议内联传输，绕开临时文件）；
 *       2) 输出临时文件清理改为重试直至真正删除，避免残留。
 *
 * 依赖重装（npm install）会还原本补丁；若构建再次出现上述错误，执行：
 *       node patch-esbuild.mjs
 * 本脚本幂等，可重复执行。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "node_modules", "esbuild", "lib", "main.js");
let src = fs.readFileSync(file, "utf8");
let changed = 0;

// 1) 输入阈值
const thresholdOld = 'if ((typeof input === "string" || input instanceof Uint8Array) && input.length > 1024 * 1024) {';
const thresholdNew =
  "// [local patch] raised from 1MB: Windows AV blocks the esbuild binary from deleting\n" +
  "    // large input temp files; passing input inline via the service protocol avoids temp files.\n" +
  '    if ((typeof input === "string" || input instanceof Uint8Array) && input.length > 100 * 1024 * 1024) {';
if (src.includes(thresholdOld)) {
  src = src.replace(thresholdOld, thresholdNew);
  changed++;
}

// 2) fsSync.readFile 清理重试
const syncOld = `      let contents = fs2.readFileSync(tempFile, "utf8");
      try {
        fs2.unlinkSync(tempFile);
      } catch {
      }
      callback(null, contents);`;
const syncNew = `      let contents = fs2.readFileSync(tempFile, "utf8");
      // [local patch] Windows AV may lock freshly-written temp files; retry until truly gone
      let deadline = Date.now() + 15000;
      while (fs2.existsSync(tempFile) && Date.now() < deadline) {
        try {
          fs2.unlinkSync(tempFile);
        } catch {
        }
        if (fs2.existsSync(tempFile)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
      }
      callback(null, contents);`;
if (src.includes(syncOld)) {
  src = src.replace(syncOld, syncNew);
  changed++;
}

// 3) fsAsync.readFile 清理重试
const asyncOld = `      fs2.readFile(tempFile, "utf8", (err, contents) => {
        try {
          fs2.unlink(tempFile, () => callback(err, contents));
        } catch {
          callback(err, contents);
        }
      });`;
const asyncNew = `      fs2.readFile(tempFile, "utf8", (err, contents) => {
        // [local patch] Windows AV may lock freshly-written temp files; retry until truly gone
        let deadline = Date.now() + 15000;
        let tryRemove = () => {
          if (!fs2.existsSync(tempFile) || Date.now() > deadline) return callback(err, contents);
          fs2.unlink(tempFile, () => setTimeout(tryRemove, 150));
        };
        tryRemove();
      });`;
if (src.includes(asyncOld)) {
  src = src.replace(asyncOld, asyncNew);
  changed++;
}

if (changed) {
  fs.writeFileSync(file, src);
  console.log(`esbuild 补丁已应用（${changed} 处）`);
} else if (src.includes("[local patch]")) {
  console.log("esbuild 补丁已存在，无需重复应用");
} else {
  console.log("未匹配到目标代码（esbuild 版本可能已变化），请人工检查 node_modules/esbuild/lib/main.js");
  process.exit(1);
}