import packageInfo from "../../package.json" with { type: "json" };
/** 运行版本只从package.json读取；构建时内联，不增加运行目录依赖。 */
export const VERSION = packageInfo.version;
