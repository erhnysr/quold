// What the computer and the phone must agree on, byte for byte.
import { hashTypedData, keccak256, concatHex, toHex, hexToBytes, bytesToHex, isAddress, getAddress } from "viem";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";

const env = import.meta.env;
export const net = {
  id: Number(env.VITE_CHAIN_ID ?? 19480),
  name: env.VITE_CHAIN_NAME ?? "QMS Testnet",
  rpc: env.VITE_RPC ?? "https://rpc.testnet.qms.finance",
  explorer: env.VITE_EXPLORER ?? "https://testnet.qmsscan.io",
  faucet: env.VITE_FAUCET ?? "https://faucet.testnet.qms.finance",
  vault: env.VITE_VAULT ?? "",
};

const TYPES = {
  Open: "address owner,bytes32 phoneKeyHash,uint96 dailyLimit",
  Withdraw: "address owner,address to,uint256 amount,uint256 id,uint256 deadline",
  RaiseLimit: "address owner,uint96 dailyLimit,uint256 id,uint256 deadline",
  Freeze: "address owner,uint256 id,uint256 deadline",
  Unfreeze: "address owner,uint256 id,uint256 deadline",
  ChangePhone: "address owner,bytes32 phoneKeyHash,uint256 id,uint256 deadline",
};
const fields = (s) => s.split(",").map((f) => ({ type: f.split(" ")[0], name: f.split(" ")[1] }));

/** The EIP-712 hash PhoneVault.sol computes for the same action. */
export const digest = (kind, message, { chainId, vault }) =>
  hashTypedData({
    domain: { name: "PhoneVault", version: "1", chainId, verifyingContract: vault },
    types: { [kind]: fields(TYPES[kind]) },
    primaryType: kind,
    message,
  });

// ---------------------------------------------------------------- the phone key
const TAG = keccak256(toHex("PhoneVault/ml-dsa-44/v1"));
export const newWords = () => generateMnemonic(wordlist, 256);
export const cleanWords = (s) => s.trim().toLowerCase().split(/\s+/).join(" ");
export const wordsOk = (s) => s.split(" ").length === 24 && validateMnemonic(s, wordlist);
export const entropyOf = (words) => mnemonicToEntropy(words, wordlist);
export const keyOf = (entropy) => ml_dsa44.keygen(hexToBytes(keccak256(concatHex([TAG, bytesToHex(entropy)]))));
export const sign = (hash, secretKey) => bytesToHex(ml_dsa44.sign(hexToBytes(hash), secretKey));
export const verify = (sig, hash, publicKey) => ml_dsa44.verify(hexToBytes(sig), hexToBytes(hash), hexToBytes(publicKey));

// ---------------------------------------------------------------- encryption at rest and in transit
const b64 = (u) => btoa(String.fromCharCode(...u)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const un64 = (s) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const utf = (s) => new TextEncoder().encode(s);

export async function lock(entropy, passcode) {
  const salt = random(16), iv = random(12);
  const box = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await stretch(passcode, salt), entropy);
  return { salt: b64(salt), iv: b64(iv), box: b64(new Uint8Array(box)) };
}
/** Throws on a wrong passcode. */
export async function unlock({ salt, iv, box }, passcode) {
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(iv) }, await stretch(passcode, un64(salt)), un64(box)),
  );
}
async function stretch(passcode, salt) {
  const k = await crypto.subtle.importKey("raw", utf(passcode.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// ---------------------------------------------------------------- the phone's own lock (Face ID, fingerprint)
// A passkey that signs nothing for us. After the phone recognises its owner it hands back 32 secret bytes (the WebAuthn
// "prf" extension), and those open the key. The passcode keeps working beside it.
/** Safari does not report the real screen size, so it cannot be used here. Of the iPhones that can do this at all (iOS 18), only the
 * SE has Touch ID, and it is the one with a narrow 2x display. */
export const bioName = () => (/iPhone/.test(navigator.userAgent) ? (devicePixelRatio < 2.5 && innerWidth <= 375 ? "Touch ID" : "Face ID") : t("your fingerprint or face", "Parmak izi ya da yüz"));
export const bioReady = async () => !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));
const fromPrf = async (secret) => crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf("quold/phone-lock/v1") }, await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
/** Makes the passkey. `secret` is missing on phones that only give it when asked again. */
export async function bioMake() {
  const salt = random(32);
  const c = await navigator.credentials.create({ publicKey: {
    rp: { name: "Quold" }, user: { id: random(16), name: "Quold", displayName: "Quold" }, challenge: random(32),
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
    extensions: { prf: { eval: { first: salt } } },
  } });
  const prf = c.getClientExtensionResults().prf;
  if (!prf?.enabled && !prf?.results) throw Object.assign(new Error("prf"), { reason: "NoPrf" });
  return { id: b64(new Uint8Array(c.rawId)), salt: b64(salt), secret: prf.results?.first };
}
export async function bioAsk({ id, salt }) {
  const c = await navigator.credentials.get({ publicKey: { challenge: random(32), allowCredentials: [{ type: "public-key", id: un64(id) }], userVerification: "required", extensions: { prf: { eval: { first: un64(salt) } } } } });
  const secret = c.getClientExtensionResults().prf?.results?.first;
  if (!secret) throw Object.assign(new Error("prf"), { reason: "NoPrf" });
  return secret;
}
export async function bioLock(secret, entropy) { const iv = random(12); return { iv: b64(iv), box: b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await fromPrf(secret), entropy))) }; }
export const bioOpen = async (bio) => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(bio.iv) }, await fromPrf(await bioAsk(bio)), un64(bio.box)));

/** A pairing: where messages meet, and the key only the two devices know. It travels in the URL fragment. */
export const newPair = () => ({ c: b64(random(16)), k: b64(random(32)) });
export const pairToHash = (p) => `#pair=${p.c}.${p.k}`;
export const pairFromHash = (h) => {
  const m = /^#pair=([\w-]{22})\.([\w-]{43})$/.exec(h);
  return m && { c: m[1], k: m[2] };
};
const aes = (k) => crypto.subtle.importKey("raw", un64(k), "AES-GCM", false, ["encrypt", "decrypt"]);
// The sender's side is authenticated, so a relay cannot hand a device its own message back.
export async function seal(pair, from, message) {
  const iv = random(12);
  const text = JSON.stringify(message, (_, v) => (typeof v === "bigint" ? { $n: v.toString() } : v));
  const box = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf(from + pair.c) }, await aes(pair.k), utf(text));
  return b64(iv) + "." + b64(new Uint8Array(box));
}
export async function open(pair, from, sealed) {
  const [iv, box] = sealed.split(".").map(un64);
  const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: utf(from + pair.c) }, await aes(pair.k), box);
  return JSON.parse(new TextDecoder().decode(text), (_, v) => (v && typeof v === "object" && typeof v.$n === "string" && /^\d+$/.test(v.$n) ? BigInt(v.$n) : v));
}

// ---------------------------------------------------------------- a request, checked before anything is shown
const uint = (v, bits) => typeof v === "bigint" && v >= 0n && v < 1n << BigInt(bits);
export function checkRequest(r, now = Date.now() / 1000) {
  if (!r || typeof r.rid !== "string" || !isAddress(r.owner ?? "")) return null;
  const owner = getAddress(r.owner);
  if (r.kind === "Open") return uint(r.dailyLimit, 96) ? { kind: r.kind, rid: r.rid, owner, dailyLimit: r.dailyLimit } : null;
  if (!uint(r.id, 256) || !uint(r.deadline, 64) || Number(r.deadline) <= now) return null;
  const base = { kind: r.kind, rid: r.rid, owner, id: r.id, deadline: r.deadline };
  if (r.kind === "Withdraw") return isAddress(r.to ?? "") && uint(r.amount, 128) && r.amount > 0n ? { ...base, to: getAddress(r.to), amount: r.amount } : null;
  if (r.kind === "RaiseLimit") return uint(r.dailyLimit, 96) ? { ...base, dailyLimit: r.dailyLimit } : null;
  if (r.kind === "ChangePhone") return /^0x[0-9a-f]{64}$/.test(r.phoneKeyHash ?? "") ? { ...base, phoneKeyHash: r.phoneKeyHash } : null;
  return r.kind === "Unfreeze" ? base : null;
}
/** Shown on both phones when the key moves. 64 bits, so a computer cannot search for a key of its own with the same code. */
export const codeOf = (hash) => hash.slice(2, 18).toUpperCase().match(/.{4}/g).join(" ");

/** A freeze the phone signed, as a link any wallet can send. It holds nothing secret: all it can do is freeze. */
export const freezeToHash = (f) => `#freeze=${f.owner}.${f.id.toString(16)}.${f.deadline}.${b64(hexToBytes(f.sig))}`;
export const freezeFromHash = (h) => {
  const m = /^#freeze=(0x[0-9a-fA-F]{40})\.([0-9a-f]{1,64})\.(\d{1,12})\.([\w-]{3227})$/.exec(h);
  return m && isAddress(m[1]) ? { owner: getAddress(m[1]), id: BigInt("0x" + m[2]), deadline: BigInt(m[3]), sig: bytesToHex(un64(m[4])) } : null;
};
export const newId = () => BigInt(bytesToHex(random(16)));

// ---------------------------------------------------------------- small shared things
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("pv:" + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("pv:" + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("pv:" + k); } catch {} },
};
let lang = store.get("lang") ?? (navigator.language.startsWith("tr") ? "tr" : "en");
export const t = (en, tr) => (lang === "tr" ? tr : en);
export const getLang = () => lang;
export const setLang = (l) => { lang = l; store.set("lang", l); document.documentElement.lang = l; dispatchEvent(new Event("lang")); };
document.documentElement.lang = lang;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export { keccak256 };
