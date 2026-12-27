// The vault anyone may try to rob. Its wallet key is published ON PURPOSE: that is the whole experiment.
// It holds free testnet coins and its daily limit is zero, so nothing leaves without the phone's signature.
// The phone key is not here and never was. Do not send anything to this wallet: everyone has its key.
export const openVault = {
  key: "0x955b07a5a3048b31c748f11afcf6f0dae8f29e76396bfa92f1b427639678675a",
  owner: "0x299419426c5B1d6d4583e79a6e0336C2A7e2FeA1",
  /** Both keys signed, 0.1 QMS left: the vault is locked, not broken. */
  proof: "0xc59f9b4e25fdeef7a011cb8bdbc3ec60cddece0c8bc78c75760a36b3c4c2654a",
};
