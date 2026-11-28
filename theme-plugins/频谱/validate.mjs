import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const dir = process.cwd();
const manifestPath = path.join(dir, "plugin.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const folder = path.basename(dir);
const errors = [];

if (manifest.id !== manifest.name) errors.push("plugin.json: id 必须等于 name");
if (manifest.id !== folder) errors.push(`目录名必须等于插件名：目录=${folder}，id=${manifest.id}`);
if (!manifest.version) errors.push("plugin.json: 缺少 version");
for (const file of ["webview.js", "style.css"]) {
  if (!fs.existsSync(path.join(dir, file))) errors.push(`缺少文件：${file}`);
}
if (manifest.settings !== undefined && !Array.isArray(manifest.settings)) {
  errors.push("plugin.json: settings 必须是数组");
}
for (const item of manifest.settings ?? []) {
  if (!item.key || !item.label) errors.push("settings 项缺少 key/label");
  if (!["boolean", "number", "select", "text"].includes(item.type)) errors.push(`settings ${item.key}: 非法 type`);
  if (item.type === "select" && !Array.isArray(item.options)) errors.push(`settings ${item.key}: select 需要 options`);
}

if (errors.length) {
  console.error("校验失败：");
  for (const error of errors) console.error("- " + error);
  process.exit(1);
}

console.log(`OK: ${manifest.name} v${manifest.version}`);
console.log(`目录：${dir}`);
console.log(`设置项：${(manifest.settings ?? []).map((item) => item.key).join(", ") || "无"}`);
