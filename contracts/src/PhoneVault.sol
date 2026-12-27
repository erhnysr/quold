// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {IPQVerifier} from "solidity-pqc/interfaces/IPQVerifier.sol";

/// @title PhoneVault
/// @notice Holds native coins behind two keys: the owner's wallet and an ML-DSA-44 (FIPS 204) key on their phone.
///
/// The rule everything here follows: one key can only make a vault tighter, loosening it takes both.
///  - Wallet alone: spend within the daily limit, lower the limit, freeze.
///  - Phone alone: freeze.
///  - Wallet and phone: withdraw any amount, raise the limit, unfreeze, move to a new phone key.
///
/// Whoever steals the wallet key can therefore take at most the daily limit in any 24 hours, and nothing once the
/// vault is frozen. They cannot stop the owner either: actions signed by both keys can be sent by anyone, so a bot
/// that empties the wallet's gas does not lock the vault, and a freeze never blocks a withdrawal both keys signed.
///
/// No owner, no upgrade, no pause, no fees. Not audited.
contract PhoneVault is EIP712 {
    struct Vault {
        bool frozen;
        uint96 dailyLimit;
        uint128 balance;
        /// @dev The verifier's handle for the phone key. Empty until the vault is opened.
        bytes phoneKey;
    }

    /// @notice An approval may not live longer than this, so a forgotten one does not stay dangerous.
    uint256 public constant MAX_APPROVAL_LIFETIME = 1 days;
    /// @dev Spending is recorded per 4-hour slot. The current slot and the 6 before it always cover 24 hours.
    uint256 internal constant SLOT = 4 hours;
    uint256 internal constant SLOTS_BACK = 6;

    bytes32 public constant OPEN_TYPEHASH = keccak256("Open(address owner,bytes32 phoneKeyHash,uint96 dailyLimit)");
    bytes32 public constant WITHDRAW_TYPEHASH =
        keccak256("Withdraw(address owner,address to,uint256 amount,uint256 id,uint256 deadline)");
    bytes32 public constant RAISE_LIMIT_TYPEHASH =
        keccak256("RaiseLimit(address owner,uint96 dailyLimit,uint256 id,uint256 deadline)");
    bytes32 public constant FREEZE_TYPEHASH = keccak256("Freeze(address owner,uint256 id,uint256 deadline)");
    bytes32 public constant UNFREEZE_TYPEHASH = keccak256("Unfreeze(address owner,uint256 id,uint256 deadline)");
    bytes32 public constant CHANGE_PHONE_TYPEHASH =
        keccak256("ChangePhone(address owner,bytes32 phoneKeyHash,uint256 id,uint256 deadline)");

    IPQVerifier public immutable verifier;

    mapping(address owner => Vault) internal _vaults;
    /// @notice Ids of approvals already used. Only a valid phone signature can use one up, so a stolen wallet cannot
    /// cancel an approval that is on its way.
    mapping(address owner => mapping(uint256 id => bool)) public used;
    mapping(address owner => mapping(uint256 slot => uint256)) internal _spentIn;

    event Opened(address indexed owner, bytes32 phoneKeyHash, uint96 dailyLimit);
    event Deposited(address indexed owner, address indexed from, uint256 amount);
    event Spent(address indexed owner, address indexed to, uint256 amount);
    event Withdrawn(address indexed owner, address indexed to, uint256 amount, uint256 id);
    event LimitChanged(address indexed owner, uint96 dailyLimit);
    event Frozen(address indexed owner, bool byPhone);
    event Unfrozen(address indexed owner);
    event PhoneChanged(address indexed owner, bytes32 phoneKeyHash);

    error AlreadyOpen();
    error NotOpen();
    error IsFrozen();
    error NeedsPhone(uint256 available);
    error NotLower();
    error NotHigher();
    error BadAmount();
    error BadRecipient();
    error BadDeadline();
    error AlreadyUsed();
    error BadWalletSignature();
    error BadPhoneSignature();
    error PaymentFailed();

    constructor(IPQVerifier verifier_) EIP712("PhoneVault", "1") {
        verifier = verifier_;
    }

    // ---------------------------------------------------------------- opening and paying in

    /// @notice Opens the sender's vault for one phone key. The phone signs the opening, so a vault cannot end up
    /// behind a key nobody can use. Happens once: afterwards the key only changes through `changePhone`.
    function open(bytes calldata phonePublicKey, uint96 dailyLimit, bytes calldata phoneSignature) external payable {
        Vault storage v = _vaults[msg.sender];
        if (v.phoneKey.length != 0) revert AlreadyOpen();
        bytes32 keyHash = keccak256(phonePublicKey);
        bytes memory key = verifier.register(phonePublicKey);
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(OPEN_TYPEHASH, msg.sender, keyHash, dailyLimit)));
        if (!_phoneSigned(key, digest, phoneSignature)) revert BadPhoneSignature();

        v.phoneKey = key;
        v.dailyLimit = dailyLimit;
        emit Opened(msg.sender, keyHash, dailyLimit);
        if (msg.value != 0) _deposit(msg.sender);
    }

    /// @notice Pays into `owner`'s vault. Anyone can.
    function deposit(address owner) external payable {
        _deposit(owner);
    }

    /// @notice A plain transfer pays into the sender's own vault.
    receive() external payable {
        _deposit(msg.sender);
    }

    function _deposit(address owner) internal {
        if (msg.value == 0) revert BadAmount();
        Vault storage v = _openVault(owner);
        // Every wei here was really sent, and no chain holds 2^128 wei.
        v.balance += uint128(msg.value);
        emit Deposited(owner, msg.sender, msg.value);
    }

    // ---------------------------------------------------------------- the wallet alone

    /// @notice Pays out without the phone, up to the daily limit.
    function spend(address to, uint256 amount) external {
        Vault storage v = _openVault(msg.sender);
        if (v.frozen) revert IsFrozen();
        uint256 free = _available(msg.sender, v.dailyLimit);
        if (amount > free) revert NeedsPhone(free);
        _spentIn[msg.sender][block.timestamp / SLOT] += amount;
        _pay(v, to, amount);
        emit Spent(msg.sender, to, amount);
    }

    /// @notice Lowers the sender's daily limit. Zero means everything needs the phone.
    function lowerLimit(uint96 dailyLimit) external {
        Vault storage v = _openVault(msg.sender);
        if (dailyLimit >= v.dailyLimit) revert NotLower();
        v.dailyLimit = dailyLimit;
        emit LimitChanged(msg.sender, dailyLimit);
    }

    /// @notice Stops spending without the phone. Withdrawals signed by both keys keep working.
    function freeze() external {
        _freeze(msg.sender, false);
    }

    // ---------------------------------------------------------------- the phone alone

    /// @notice The same freeze, signed by the phone and sent by anyone: for an owner whose wallet is already in
    /// somebody else's hands.
    function freezeByPhone(address owner, uint256 id, uint256 deadline, bytes calldata phoneSignature) external {
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(FREEZE_TYPEHASH, owner, id, deadline)));
        _usePhone(owner, digest, id, deadline, phoneSignature);
        _freeze(owner, true);
    }

    function _freeze(address owner, bool byPhone) internal {
        _openVault(owner).frozen = true;
        emit Frozen(owner, byPhone);
    }

    // ---------------------------------------------------------------- both keys

    // Each of these may be sent by anyone. The owner sends it without a wallet signature: the transaction is one.

    /// @notice Pays out any amount.
    function withdraw(
        address owner,
        address to,
        uint256 amount,
        uint256 id,
        uint256 deadline,
        bytes calldata walletSignature,
        bytes calldata phoneSignature
    ) external {
        _useBoth(
            owner,
            keccak256(abi.encode(WITHDRAW_TYPEHASH, owner, to, amount, id, deadline)),
            id,
            deadline,
            walletSignature,
            phoneSignature
        );
        _pay(_vaults[owner], to, amount);
        emit Withdrawn(owner, to, amount, id);
    }

    function raiseLimit(
        address owner,
        uint96 dailyLimit,
        uint256 id,
        uint256 deadline,
        bytes calldata walletSignature,
        bytes calldata phoneSignature
    ) external {
        _useBoth(
            owner,
            keccak256(abi.encode(RAISE_LIMIT_TYPEHASH, owner, dailyLimit, id, deadline)),
            id,
            deadline,
            walletSignature,
            phoneSignature
        );
        Vault storage v = _vaults[owner];
        if (dailyLimit <= v.dailyLimit) revert NotHigher();
        v.dailyLimit = dailyLimit;
        emit LimitChanged(owner, dailyLimit);
    }

    function unfreeze(
        address owner,
        uint256 id,
        uint256 deadline,
        bytes calldata walletSignature,
        bytes calldata phoneSignature
    ) external {
        _useBoth(
            owner,
            keccak256(abi.encode(UNFREEZE_TYPEHASH, owner, id, deadline)),
            id,
            deadline,
            walletSignature,
            phoneSignature
        );
        _vaults[owner].frozen = false;
        emit Unfrozen(owner);
    }

    /// @notice Moves the vault to a new phone key. The new key signs the same message, so it is known to work.
    /// Approvals the old key signed and nobody used stop working.
    function changePhone(
        address owner,
        bytes calldata newPublicKey,
        bytes calldata newPhoneSignature,
        uint256 id,
        uint256 deadline,
        bytes calldata walletSignature,
        bytes calldata phoneSignature
    ) external {
        bytes32 keyHash = keccak256(newPublicKey);
        bytes32 structHash = keccak256(abi.encode(CHANGE_PHONE_TYPEHASH, owner, keyHash, id, deadline));
        _useBoth(owner, structHash, id, deadline, walletSignature, phoneSignature);
        bytes memory key = verifier.register(newPublicKey);
        if (!_phoneSigned(key, _hashTypedDataV4(structHash), newPhoneSignature)) revert BadPhoneSignature();
        _vaults[owner].phoneKey = key;
        emit PhoneChanged(owner, keyHash);
    }

    // ---------------------------------------------------------------- reads

    function vaultOf(address owner)
        external
        view
        returns (bool opened, bool frozen, uint256 balance, uint256 dailyLimit, uint256 available)
    {
        Vault storage v = _vaults[owner];
        opened = v.phoneKey.length != 0;
        (frozen, balance, dailyLimit) = (v.frozen, v.balance, v.dailyLimit);
        if (!frozen) {
            available = _available(owner, dailyLimit);
            if (available > balance) available = balance;
        }
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ---------------------------------------------------------------- internals

    /// @dev What is left of the limit after everything spent in the last 24 to 28 hours. Counting a little further
    /// back than a day is what makes "never more than the limit in any 24 hours" hold without exceptions.
    function _available(address owner, uint256 limit) internal view returns (uint256) {
        uint256 slot = block.timestamp / SLOT;
        uint256 spent;
        for (uint256 i; i <= SLOTS_BACK; ++i) {
            spent += _spentIn[owner][slot - i];
        }
        return spent < limit ? limit - spent : 0;
    }

    function _openVault(address owner) internal view returns (Vault storage v) {
        v = _vaults[owner];
        if (v.phoneKey.length == 0) revert NotOpen();
    }

    function _useBoth(
        address owner,
        bytes32 structHash,
        uint256 id,
        uint256 deadline,
        bytes calldata walletSignature,
        bytes calldata phoneSignature
    ) internal {
        bytes32 digest = _hashTypedDataV4(structHash);
        if (msg.sender != owner && !SignatureChecker.isValidSignatureNow(owner, digest, walletSignature)) {
            revert BadWalletSignature();
        }
        _usePhone(owner, digest, id, deadline, phoneSignature);
    }

    function _usePhone(address owner, bytes32 digest, uint256 id, uint256 deadline, bytes calldata phoneSignature)
        internal
    {
        Vault storage v = _openVault(owner);
        if (block.timestamp > deadline || deadline > block.timestamp + MAX_APPROVAL_LIFETIME) revert BadDeadline();
        if (used[owner][id]) revert AlreadyUsed();
        if (!_phoneSigned(v.phoneKey, digest, phoneSignature)) revert BadPhoneSignature();
        used[owner][id] = true;
    }

    /// @dev False for anything but a valid signature, also when the verifier reverts on a malformed one.
    function _phoneSigned(bytes memory key, bytes32 digest, bytes calldata signature) internal view returns (bool) {
        try verifier.verify(key, digest, signature) returns (bytes4 answer) {
            return answer == IPQVerifierSelector.VERIFY;
        } catch {
            return false;
        }
    }

    function _pay(Vault storage v, address to, uint256 amount) internal {
        if (to == address(0) || to == address(this)) revert BadRecipient();
        if (amount == 0 || amount > v.balance) revert BadAmount();
        v.balance -= uint128(amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert PaymentFailed();
    }
}

library IPQVerifierSelector {
    /// @dev ERC-7913: `verify(bytes,bytes32,bytes)` answers with its own selector.
    bytes4 internal constant VERIFY = 0x024ad318;
}
