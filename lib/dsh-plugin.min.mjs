// 兼容旧版 jsDelivr / 市场默认入口：
// 一些列表把 lib/dsh-plugin.min.mjs 当默认入口，但包内从未生成过这个文件。
// 这里做成无损转发，不引入第二套实现，避免访问根路径 404。
export * from './dsh-plugin.mjs';
