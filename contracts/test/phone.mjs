// Stands in for the phone in tests: prints the ABI-encoded (publicKey, signature) of a seed over a digest.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(new URL("../../web/package.json", import.meta.url));
const { ml_dsa44 } = await import(pathToFileURL(require.resolve("@noble/post-quantum/ml-dsa.js")).href);
const bytes = (h) => Uint8Array.from(Buffer.from(h.slice(2), "hex"));
const { publicKey, secretKey } = ml_dsa44.keygen(bytes(process.argv[2]));
const signature = ml_dsa44.sign(bytes(process.argv[3]), secretKey);
const word = (n) => n.toString(16).padStart(64, "0");
const pad = (b) => Buffer.from(b).toString("hex").padEnd(Math.ceil(b.length / 32) * 64, "0");
const pk = word(publicKey.length) + pad(publicKey);
process.stdout.write("0x" + word(64) + word(64 + pk.length / 2) + pk + word(signature.length) + pad(signature));
