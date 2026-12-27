// Puts the verifier and the vault on a local anvil. Prints the vault address.
import { readFileSync } from "node:fs";
import { concatHex, createPublicClient, createWalletClient, encodeAbiParameters, http, numberToHex, size } from "viem";
import { privateKeyToAccount } from "viem/accounts";
const C = new URL("../../contracts/", import.meta.url).pathname, rpc = process.env.RPC ?? "http://127.0.0.1:8599";
const chain = { id: 19480, name: "local", nativeCurrency: { name: "QMS", symbol: "QMS", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } };
const pub = createPublicClient({ chain, transport: http() });
const w = createWalletClient({ account: privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"), chain, transport: http() });
const code = (f) => JSON.parse(readFileSync(`${C}out/${f}.sol/${f}.json`)).bytecode.object;
const arg = (a) => encodeAbiParameters([{ type: "address" }], [a]);
const put = async (data) => { const r = await pub.waitForTransactionReceipt({ hash: await w.sendTransaction({ data, gas: 30_000_000n }) }); if (r.status !== "success") throw Error("deploy failed"); return r.contractAddress; };
const perm = "0x" + readFileSync(C + "lib/solidity-pqc/helpers/f1600_170.hex", "utf8").trim().replace(/^0x/, "");
const helper = await put(concatHex(["0x61", numberToHex(size(perm), { size: 2 }), "0x80600a5f395ff3", perm]));
const verifier = await put(concatHex([code("MLDSA44Verifier"), arg(await put(concatHex([code("ZKNOX_dilithium"), arg(helper)])))]));
console.log(await put(concatHex([code("PhoneVault"), arg(verifier)])));
