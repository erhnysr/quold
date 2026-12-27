// Installs the vault on QMS testnet with a throwaway wallet, then proves it works there.
// Every finished step is written down, so running it again continues where it stopped.
//   node qms.mjs status | deploy | smoke | auto   (auto waits for test coins, then does the rest)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { concatHex, createPublicClient, createWalletClient, encodeAbiParameters, formatEther, http, keccak256, numberToHex, parseEther, size, toHex, bytesToHex, hexToBytes, hashTypedData } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import art from "./artifacts.json";

const RPC = process.env.RPC ?? "https://rpc.testnet.qms.finance", ID = 19480;
const DIR = process.env.DIR ?? join(homedir(), ".qms-vault-test"), KEY = join(DIR, "throwaway-wallet.json"), STATE = join(DIR, "state.json");
const chain = { id: ID, name: "QMS Testnet", nativeCurrency: { name: "QMS", symbol: "QMS", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC, { retryCount: 4 }) });

mkdirSync(DIR, { recursive: true, mode: 0o700 });
if (!existsSync(KEY)) writeFileSync(KEY, JSON.stringify({ wallet: generatePrivateKey(), phone: generatePrivateKey() }), { mode: 0o600, flag: "wx" });
const keys = JSON.parse(readFileSync(KEY, "utf8")), me = privateKeyToAccount(keys.wallet); // never printed
const w = createWalletClient({ account: me, chain, transport: http(RPC) });
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = (k, v) => { state[k] = v; writeFileSync(STATE, JSON.stringify(state, null, 2)); };
const stop = (m) => { console.log("DUR: " + m); process.exit(1); };

if ((await pub.getChainId()) !== ID) stop("yanlis ag");
const mode = process.argv[2] ?? "status", auto = mode === "auto";
const mined = async (hash, what) => { const r = await pub.waitForTransactionReceipt({ hash, timeout: 300_000 }); if (r.status !== "success") stop(what + " basarisiz " + hash); console.log(what, "tamam | gaz", Number(r.gasUsed), "|", hash); return r; };

if (auto) {
  const g = await pub.getGasPrice(), need = (g * 40_000_000n) + parseEther("0.006");
  console.log("CUZDAN " + me.address); console.log("GEREKEN en az " + formatEther(need) + " QMS");
  for (let i = 0; !state.vault && (await pub.getBalance({ address: me.address })) < need; i++) { if (!i) console.log("BEKLIYOR test QMS'i gelince kendiliginden devam edecek"); if (i > 1440) stop("iki saat icinde test QMS'i gelmedi"); await new Promise((r) => setTimeout(r, 5000)); }
  console.log("BAKIYE " + formatEther(await pub.getBalance({ address: me.address })));
}
if (mode === "status") {
  const [b, g, head] = await Promise.all([pub.getBalance({ address: me.address }), pub.getGasPrice(), pub.getBlock()]);
  console.log(JSON.stringify({ adres: me.address, bakiye: formatEther(b), gazFiyati: formatEther(g), kurulumIcinYaklasik: formatEther(g * 32_000_000n), blok: Number(head.number), blokGazSiniri: Number(head.gasLimit), kurulanlar: state }, null, 1));
}
const addr = (a) => encodeAbiParameters([{ type: "address" }], [a]);
if (auto || mode === "deploy") {
  const put = async (name, data) => {
    if (state[name]) return console.log(name, "zaten kurulu", state[name]), state[name];
    const gas = await pub.estimateGas({ account: me, data });
    const r = await mined(await w.sendTransaction({ data, gas: (gas * 105n) / 100n }), name);
    save(name, r.contractAddress); return r.contractAddress;
  };
  const helper = await put("helper", concatHex(["0x61", numberToHex(size(art.permutation), { size: 2 }), "0x80600a5f395ff3", art.permutation]));
  const core = await put("dilithium", concatHex([art.ZKNOX_dilithium, addr(helper)]));
  const verifier = await put("verifier", concatHex([art.MLDSA44Verifier, addr(core)]));
  await put("vault", concatHex([art.PhoneVault, addr(verifier)]));
  const linked = await pub.readContract({ address: state.vault, abi: art.abi, functionName: "verifier" });
  if (linked.toLowerCase() !== verifier.toLowerCase()) stop("kasa yanlis dogrulayiciya bagli");
  console.log("KASA", state.vault);
}
if (auto || mode === "smoke") {
  const vault = state.vault ?? stop("once deploy"), abi = art.abi, friend = "0x000000000000000000000000000000000000bEEF";
  const E = (n) => parseEther(n), k = ml_dsa44.keygen(hexToBytes(keccak256(concatHex([toHex("smoke"), keys.phone])))), pk = bytesToHex(k.publicKey);
  const T = { Open: "address owner,bytes32 phoneKeyHash,uint96 dailyLimit", Withdraw: "address owner,address to,uint256 amount,uint256 id,uint256 deadline" };
  const sign = (kind, message) => bytesToHex(ml_dsa44.sign(hexToBytes(hashTypedData({ domain: { name: "PhoneVault", version: "1", chainId: ID, verifyingContract: vault }, types: { [kind]: T[kind].split(",").map((f) => ({ type: f.split(" ")[0], name: f.split(" ")[1] })) }, primaryType: kind, message })), k.secretKey));
  const send = async (what, functionName, args, value) => { const { request } = await pub.simulateContract({ address: vault, abi, functionName, args, value, account: me }); return mined(await w.writeContract(request), what); };
  const refused = async (what, want, functionName, args) => { try { await pub.simulateContract({ address: vault, abi, functionName, args, account: me }); } catch (e) { const n = e.walk?.((x) => x.data?.errorName)?.data?.errorName; if (n === want) return console.log(what, "| reddedildi:", n); stop(what + " beklenmeyen hata: " + (n ?? e.shortMessage)); } stop(what + " REDDEDILMEDI"); };
  const see = async () => { const [opened, frozen, balance, , free] = await pub.readContract({ address: vault, abi, functionName: "vaultOf", args: [me.address] }); return { opened, frozen, balance, free }; };
  const S = BigInt(process.env.UNIT_WEI ?? E("0.001")), limit = S, first = S * 5n;
  if (!(await see()).opened) await send("kasa acma", "open", [pk, limit, sign("Open", { owner: me.address, phoneKeyHash: keccak256(pk), dailyLimit: limit })], first);
  const before = (await see()).balance, deadline = BigInt(Math.floor(Date.now() / 1000) + 1800), id = BigInt(keccak256(toHex(String(Date.now())))) >> 128n;
  if ((await see()).free >= S / 2n) await send("sinir ici, telefonsuz", "spend", [friend, S / 2n]);
  await refused("sinir ustu, telefonsuz", "NeedsPhone", "spend", [friend, S * 2n]);
  const args = (to, n, sig) => [me.address, to, n, id, deadline, "0x", sig], good = sign("Withdraw", { owner: me.address, to: friend, amount: S * 2n, id, deadline });
  await refused("telefon imzasi yok", "BadPhoneSignature", "withdraw", args(friend, S * 2n, "0x"));
  await refused("onay baska aliciya", "BadPhoneSignature", "withdraw", args(me.address, S * 2n, good));
  await refused("onay baska tutara", "BadPhoneSignature", "withdraw", args(friend, S * 3n, good));
  const r = await send("sinir ustu, telefon onayli", "withdraw", args(friend, S * 2n, good));
  await refused("ayni onay ikinci kez", "AlreadyUsed", "withdraw", args(friend, S * 2n, good));
  save("proof", r.transactionHash); console.log("KASADA", formatEther(before), "->", formatEther((await see()).balance)); console.log("HEPSI TAMAM");
}
