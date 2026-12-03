/**
 * Coopanion 浏览器端入口：记忆和本地设置面板。
 *
 * 真正的实现分别在 life.js、settings.js；tools/build-webui.mjs 会把它们
 * 分别包进 IIFE 内联进 client.js（宿主只发 manifest 声明的这一个 JS 文件）。
 */
import settings from './settings.js';
import life from './life.js';

export default {
  panels: {
    ...settings.panels,
    ...life.panels,
  },
};
