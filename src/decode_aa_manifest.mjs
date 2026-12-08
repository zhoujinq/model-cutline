// 解码 Artificial Analysis 页面公开发布的模型清单。
// 输入：stdin 加密字节；argv[2] 页面随附的公开 hex 参数。输出：stdout JSON 字节。
import crypto from "node:crypto";
import zlib from "node:zlib";

const keyHex = process.argv[2] || "";
if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error("manifest key 必须为 64 位 hex");
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const sealed = Buffer.concat(chunks);
if (sealed.length < 17) throw new Error("manifest 内容过短");
const key = Buffer.from(keyHex, "hex");
const iv = crypto.createHash("sha256").update(key).digest().subarray(0, 12);
const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
decipher.setAuthTag(sealed.subarray(sealed.length - 16));
const plain = Buffer.concat([
  decipher.update(sealed.subarray(0, sealed.length - 16)),
  decipher.final(),
]);
const data = JSON.parse(zlib.gunzipSync(plain).toString("utf8"));
if (!Array.isArray(data.models)) throw new Error("manifest 缺少 models 数组");
process.stdout.write(JSON.stringify(data));
