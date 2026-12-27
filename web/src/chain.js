import { createPublicClient, createWalletClient, custom, http, keccak256, parseAbi, parseEther, BaseError, ContractFunctionRevertedError } from "viem";
import { digest, net, verify } from "./core.js";

export const abi = parseAbi([
  "function open(bytes phonePublicKey, uint96 dailyLimit, bytes phoneSignature) payable",
  "function deposit(address owner) payable",
  "function spend(address to, uint256 amount)",
  "function lowerLimit(uint96 dailyLimit)",
  "function freeze()",
  "function freezeByPhone(address owner, uint256 id, uint256 deadline, bytes phoneSignature)",
  "function changePhone(address owner, bytes newPublicKey, bytes newPhoneSignature, uint256 id, uint256 deadline, bytes walletSignature, bytes phoneSignature)",
  "function withdraw(address owner, address to, uint256 amount, uint256 id, uint256 deadline, bytes walletSignature, bytes phoneSignature)",
  "function raiseLimit(address owner, uint96 dailyLimit, uint256 id, uint256 deadline, bytes walletSignature, bytes phoneSignature)",
  "function unfreeze(address owner, uint256 id, uint256 deadline, bytes walletSignature, bytes phoneSignature)",
  "function vaultOf(address owner) view returns (bool opened, bool frozen, uint256 balance, uint256 dailyLimit, uint256 available)",
  "error AlreadyOpen()", "error NotOpen()", "error IsFrozen()", "error NeedsPhone(uint256 available)", "error NotLower()", "error NotHigher()",
  "error BadAmount()", "error BadRecipient()", "error BadDeadline()", "error AlreadyUsed()", "error BadWalletSignature()", "error BadPhoneSignature()", "error PaymentFailed()",
]);
const shape = ([opened, frozen, balance, dailyLimit, available]) => ({ opened, frozen, balance, dailyLimit, available });

/** The real network, through the visitor's own wallet. */
export function liveChain(provider) {
  const chain = { id: net.id, name: net.name, nativeCurrency: { name: "QMS", symbol: "QMS", decimals: 18 }, rpcUrls: { default: { http: [net.rpc] } }, blockExplorers: { default: { name: "Explorer", url: net.explorer } } };
  const pub = createPublicClient({ chain, transport: http() });
  const wal = provider && createWalletClient({ chain, transport: custom(provider) });
  const where = { chainId: net.id, vault: net.vault };
  let me;
  return {
    where,
    async connect() {
      [me] = await wal.requestAddresses();
      if ((await wal.getChainId()) !== net.id) {
        try { await wal.switchChain({ id: net.id }); } catch (e) { if (e.code === 4001) throw e; await wal.addChain({ chain }); await wal.switchChain({ id: net.id }); }
      }
      return me;
    },
    vaultOf: async (a) => shape(await pub.readContract({ address: net.vault, abi, functionName: "vaultOf", args: [a] })),
    walletBalance: (a) => pub.getBalance({ address: a }),
    /** Dry run first, so a refusal is explained before the wallet asks for anything. */
    async send(functionName, args, value) {
      const { request } = await pub.simulateContract({ address: net.vault, abi, functionName, args, value, account: me });
      const hash = await wal.writeContract(request);
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("reverted");
      return hash;
    },
  };
}

export const reasonOf = (e) => {
  if (e?.reason) return e.reason;
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r?.data?.errorName) return r.data.errorName;
    if (e.walk((x) => x.code === 4001)) return "Declined";
    if (/insufficient funds/i.test(e.message)) return "NoGas";
  }
  return e?.code === 4001 ? "Declined" : "Unknown";
};

/** The same rules in the visitor's browser, for the demo. Signatures are really checked; no network is involved. */
export function demoChain(owner) {
  const where = { chainId: 0, vault: "0x000000000000000000000000000000000000dEaD" };
  const v = { opened: false, frozen: false, balance: 0n, dailyLimit: 0n, key: null, spent: [], used: new Set() };
  const no = (reason) => { throw Object.assign(new Error(reason), { reason }); };
  const available = () => { const s = v.spent.filter((x) => x.at > Date.now() - 864e5).reduce((a, x) => a + x.n, 0n); return v.frozen || s >= v.dailyLimit ? 0n : v.dailyLimit - s; };
  const phone = (kind, m, sig) => {
    if (v.used.has(m.id)) no("AlreadyUsed");
    if (!verify(sig, digest(kind, { owner, ...m }, where), v.key)) no("BadPhoneSignature");
    v.used.add(m.id);
  };
  const pay = (n) => { if (n <= 0n || n > v.balance) no("BadAmount"); v.balance -= n; };
  const calls = {
    open([pk, dailyLimit, sig], value) { if (!verify(sig, digest("Open", { owner, phoneKeyHash: keccak256(pk), dailyLimit }, where), pk)) no("BadPhoneSignature"); Object.assign(v, { opened: true, key: pk, dailyLimit, balance: value }); },
    deposit(_, value) { v.balance += value; },
    spend([, n]) { if (v.frozen) no("IsFrozen"); if (n > available()) no("NeedsPhone"); pay(n); v.spent.push({ at: Date.now(), n }); },
    lowerLimit([l]) { if (l >= v.dailyLimit) no("NotLower"); v.dailyLimit = l; },
    freeze() { v.frozen = true; },
    withdraw([, to, amount, id, deadline, , sig]) { phone("Withdraw", { to, amount, id, deadline }, sig); pay(amount); },
    raiseLimit([, dailyLimit, id, deadline, , sig]) { phone("RaiseLimit", { dailyLimit, id, deadline }, sig); if (dailyLimit <= v.dailyLimit) no("NotHigher"); v.dailyLimit = dailyLimit; },
    unfreeze([, id, deadline, , sig]) { phone("Unfreeze", { id, deadline }, sig); v.frozen = false; },
  };
  return {
    where,
    /** Starts with an open vault, so the visitor can try it at once. */
    begin(pk, dailyLimit, balance) { Object.assign(v, { opened: true, key: pk, dailyLimit, balance }); },
    connect: async () => owner,
    vaultOf: async () => ({ opened: v.opened, frozen: v.frozen, balance: v.balance, dailyLimit: v.dailyLimit, available: available() < v.balance ? available() : v.balance }),
    walletBalance: async () => parseEther("60"),
    async send(name, args, value = 0n) { await new Promise((r) => setTimeout(r, 350)); calls[name](args, value); return null; },
  };
}
