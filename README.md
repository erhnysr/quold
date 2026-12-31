![Quold](web/public/share.jpg)

# Quold

A vault on [QMS](https://qms.finance) with two keys: your wallet, and an ML-DSA-44 key on your phone.

Small payments leave with the wallet alone, up to a daily limit you set. Anything larger waits until the phone has shown the amount and the recipient and signed. A stolen wallet key is worth one day's limit at most, and nothing once the vault is frozen.

- Site: https://quold.vercel.app
- Try to rob a vault whose wallet key is public: https://quold.vercel.app/challenge
- Contract on QMS Testnet 2: [`0xd08a…77ab`](https://testnet.qmsscan.io/address/0xd08a68656c6457c1b73a902092e0727702a977ab)

**Not audited. Testnet coins only.**

## The rule

One key can only make a vault tighter. Loosening it takes both.

| | Wallet | Phone | Both |
|---|:---:|:---:|:---:|
| Spend within the daily limit | yes | | yes |
| Withdraw any amount | | | yes |
| Lower the limit | yes | | |
| Raise the limit | | | yes |
| Freeze | yes | yes | |
| Unfreeze | | | yes |
| Move to a new phone | | | yes |

What both keys signed can be sent by any address, so draining the wallet's gas does not lock the money in. A freeze stops payments without the phone, never a withdrawal both keys signed.

## How it works

`contracts/src/PhoneVault.sol` holds the coins and checks both signatures. The phone's signature is ML-DSA-44 (FIPS 204), verified in Solidity by [solidity-pqc](contracts/lib/solidity-pqc). There is no owner, no upgrade path and no fee.

`web/app.html` runs next to the wallet. `web/phone.html` runs on the phone: it makes the key, keeps it encrypted under a passcode, and can open it with Face ID or a fingerprint through a passkey (WebAuthn `prf`). The key never leaves the phone.

To approve, you turn the dial of a vault to its end. The metal was drawn once, ahead of time, by `web/art/dial.py`; the page only turns and moves the finished pictures, and a small shader (`web/src/light.js`) decides how much of the light around it has arrived. The dial next to the wallet follows the one on the phone.

The clicks are worked out in the browser from the way small metal parts ring (`web/src/feel.js`), there are no recordings. On an iPhone the taps in the hand come from the system's own switch control, an idea worked out in detail by [haptick](https://github.com/jcruzfff/haptick).

The two pages talk through a small mailbox (`web/relay`). Messages are sealed with AES-GCM under a key that travels only in the QR code, so the mailbox cannot read or change them. If it lies or goes down, requests stop arriving; it cannot move money.

Measured on Testnet 2: opening a vault costs about 7.8 million gas, because the phone's public key is expanded and stored once. An approved withdrawal costs about 0.84 million, a payment within the limit about 79 thousand.

## Known limits

- The contract has not been audited.
- Lose the phone and the 24 words, and whatever is above the daily limit stays locked. There is no recovery path yet.
- The phone key lives in the browser. iOS may clear it if the site is not opened for a long time; the 24 words bring it back.
- The wallet signature is still ECDSA. The vault limits what a broken wallet key can take, it does not repair the wallet.
- Native QMS only, no tokens.

## Run it

```sh
cd web && npm ci
npm run dev                                  # the pages
node server/serve.mjs                        # the mailbox, on port 4173
```

```sh
cd contracts && forge test                   # needs `npm ci` in web first
cd web && node --test test/relay.test.mjs
cd web && sh test/run.sh                     # local chain, two browsers, the whole path
cd web && npm run build && python3 test/challenge.py   # the public vault, on the real testnet
```

`test/run.sh` needs [Foundry](https://getfoundry.sh) and Python with `playwright` and `opencv-python`.

## License

MIT. Code under `contracts/lib` keeps its own license.
