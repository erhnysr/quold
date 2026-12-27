// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {MLDSA44Verifier} from "solidity-pqc/mldsa/MLDSA44Verifier.sol";
import {ZKNOX_dilithium} from "solidity-pqc/mldsa/ZKNOX_dilithium.sol";
import {PhoneVault} from "../src/PhoneVault.sol";

contract Reenterer {
    PhoneVault immutable vault;
    bool public blocked;

    constructor(PhoneVault v) payable {
        vault = v;
    }

    function open(bytes calldata pk, uint96 limit, bytes calldata sig) external {
        vault.open{value: address(this).balance}(pk, limit, sig);
    }

    function go(uint256 amount) external {
        vault.spend(address(this), amount);
    }

    receive() external payable {
        try vault.spend(address(this), msg.value) {}
        catch {
            blocked = true;
        }
    }
}

contract Refuser {}

/// @notice The vault against somebody who holds the owner's wallet key, with the real ML-DSA-44 verifier and real
/// signatures from test/phone.mjs.
contract PhoneVaultTest is Test {
    PhoneVault vault;
    address owner;
    uint256 ownerKey;
    address thief = makeAddr("thief");
    address friend = makeAddr("friend");
    address relayer = makeAddr("relayer");
    bytes32 constant PHONE = keccak256("phone");
    bytes32 constant OTHER = keccak256("another phone");
    uint256 deadline;

    function setUp() public {
        vm.warp(1_798_000_000);
        deadline = block.timestamp + 10 minutes;
        bytes memory code = vm.parseBytes(vm.readFile("lib/solidity-pqc/helpers/f1600_170.hex"));
        bytes memory init = abi.encodePacked(hex"61", uint16(code.length), hex"80600a5f395ff3", code);
        address helper;
        assembly {
            helper := create(0, add(init, 32), mload(init))
        }
        vault = new PhoneVault(new MLDSA44Verifier(new ZKNOX_dilithium(helper)));
        (owner, ownerKey) = makeAddrAndKey("owner");
        vm.deal(owner, 250 ether);
        _open(owner, 10 ether, 240 ether);
    }

    // ------------------------------------------------------------ helpers

    function _phone(bytes32 seed, bytes32 digest) internal returns (bytes memory pk, bytes memory sig) {
        string[] memory cmd = new string[](4);
        (cmd[0], cmd[1], cmd[2], cmd[3]) = ("node", "test/phone.mjs", vm.toString(seed), vm.toString(digest));
        return abi.decode(vm.ffi(cmd), (bytes, bytes));
    }

    function _sig(bytes32 seed, bytes32 digest) internal returns (bytes memory sig) {
        (, sig) = _phone(seed, digest);
    }

    function _wallet(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ownerKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function _digest(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", vault.domainSeparator(), structHash));
    }

    function _open(address who, uint96 limit, uint256 value) internal {
        (bytes memory pk,) = _phone(PHONE, 0);
        bytes memory sig = _sig(PHONE, _digest(keccak256(abi.encode(vault.OPEN_TYPEHASH(), who, keccak256(pk), limit))));
        vm.prank(who);
        vault.open{value: value}(pk, limit, sig);
    }

    function _withdrawDigest(address to, uint256 amount, uint256 id, uint256 until) internal view returns (bytes32) {
        return _digest(keccak256(abi.encode(vault.WITHDRAW_TYPEHASH(), owner, to, amount, id, until)));
    }

    function _balance() internal view returns (uint256 b) {
        (,, b,,) = vault.vaultOf(owner);
    }

    function _available() internal view returns (uint256 a) {
        (,,,, a) = vault.vaultOf(owner);
    }

    // ------------------------------------------------------------ the owner's day

    function test_smallPaymentNeedsNoPhone() public {
        vm.prank(owner);
        vault.spend(friend, 4 ether);
        assertEq(friend.balance, 4 ether);
        assertEq(_balance(), 236 ether);
        assertEq(_available(), 6 ether);
    }

    function test_largePaymentWithThePhone() public {
        bytes memory sig = _sig(PHONE, _withdrawDigest(friend, 50 ether, 7, deadline));
        vm.prank(owner);
        vault.withdraw(owner, friend, 50 ether, 7, deadline, "", sig);
        assertEq(friend.balance, 50 ether);
        assertEq(_available(), 10 ether, "an approved payment does not use up the daily limit");
    }

    // ------------------------------------------------------------ a thief with the wallet key

    function test_thief_cannotTakeMoreThanTheLimit() public {
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(PhoneVault.NeedsPhone.selector, 10 ether));
        vault.spend(thief, 10 ether + 1);
    }

    function test_thief_cannotSplitThePayment() public {
        uint256 ok;
        vm.startPrank(owner);
        for (uint256 i; i < 40; ++i) {
            try vault.spend(thief, 1 ether) {
                ++ok;
            } catch {}
        }
        assertEq(ok, 10);
        assertEq(thief.balance, 10 ether);
    }

    function test_thief_cannotUseTheMidnightTrick() public {
        // Spend the limit at the very end of a slot, then try again at every later moment inside 24 hours.
        vm.warp((block.timestamp / 1 days + 1) * 1 days - 1);
        uint256 start = vm.getBlockTimestamp(); // block.timestamp would be re-read after each warp
        vm.startPrank(owner);
        vault.spend(thief, 10 ether);
        for (uint256 t; t < 24 hours; t += 10 minutes) {
            vm.warp(start + t);
            vm.expectRevert(abi.encodeWithSelector(PhoneVault.NeedsPhone.selector, 0));
            vault.spend(thief, 1);
        }
        vm.warp(start + 28 hours);
        vault.spend(thief, 10 ether);
    }

    function test_thief_cannotWithdrawWithoutThePhone() public {
        bytes32 digest = _withdrawDigest(thief, 240 ether, 1, deadline);
        bytes[4] memory tries = [bytes(""), _wallet(digest), new bytes(2420), _sig(OTHER, digest)];
        for (uint256 i; i < tries.length; ++i) {
            vm.prank(owner);
            vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
            vault.withdraw(owner, thief, 240 ether, 1, deadline, "", tries[i]);
        }
        assertEq(_balance(), 240 ether);
    }

    function test_thief_cannotChangeWhatThePhoneApproved() public {
        bytes memory sig = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, deadline));
        vm.startPrank(owner);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.withdraw(owner, thief, 50 ether, 1, deadline, "", sig);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.withdraw(owner, friend, 51 ether, 1, deadline, "", sig);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.withdraw(owner, friend, 50 ether, 2, deadline, "", sig);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.withdraw(owner, friend, 50 ether, 1, deadline + 1, "", sig);
    }

    function test_thief_cannotReplayAnApproval() public {
        bytes memory sig = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, deadline));
        vm.startPrank(owner);
        vault.withdraw(owner, friend, 50 ether, 1, deadline, "", sig);
        vm.expectRevert(PhoneVault.AlreadyUsed.selector);
        vault.withdraw(owner, friend, 50 ether, 1, deadline, "", sig);
    }

    function test_thief_cannotReplayOnAnotherVaultOrChain() public {
        bytes memory sig = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, deadline));
        PhoneVault second = new PhoneVault(vault.verifier());
        PhoneVault first = vault;
        vault = second;
        vm.deal(owner, 100 ether);
        _open(owner, 10 ether, 100 ether);
        vm.prank(owner);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        second.withdraw(owner, friend, 50 ether, 1, deadline, "", sig);
        vm.chainId(1);
        vm.prank(owner);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        first.withdraw(owner, friend, 50 ether, 1, deadline, "", sig);
    }

    function test_thief_cannotReplaceThePhone() public {
        (bytes memory pk,) = _phone(OTHER, 0);
        bytes32 openDigest =
            _digest(keccak256(abi.encode(vault.OPEN_TYPEHASH(), owner, keccak256(pk), uint96(240 ether))));
        bytes memory openSig = _sig(OTHER, openDigest);
        bytes32 digest =
            _digest(keccak256(abi.encode(vault.CHANGE_PHONE_TYPEHASH(), owner, keccak256(pk), 1, deadline)));
        bytes memory sig = _sig(OTHER, digest);
        vm.startPrank(owner);
        vm.expectRevert(PhoneVault.AlreadyOpen.selector);
        vault.open(pk, 240 ether, openSig);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.changePhone(owner, pk, sig, 1, deadline, "", sig);
    }

    function test_thief_cannotRaiseTheLimitOrUnfreeze() public {
        bytes memory limitSig = _sig(
            OTHER, _digest(keccak256(abi.encode(vault.RAISE_LIMIT_TYPEHASH(), owner, uint96(240 ether), 1, deadline)))
        );
        bytes memory unfreezeSig =
            _sig(OTHER, _digest(keccak256(abi.encode(vault.UNFREEZE_TYPEHASH(), owner, 1, deadline))));
        vm.startPrank(owner);
        vault.freeze();
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.raiseLimit(owner, 240 ether, 1, deadline, "", limitSig);
        vm.expectRevert(PhoneVault.NotLower.selector);
        vault.lowerLimit(10 ether);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.unfreeze(owner, 1, deadline, "", unfreezeSig);
        vm.expectRevert(PhoneVault.IsFrozen.selector);
        vault.spend(thief, 1);
    }

    function test_thief_cannotReenter() public {
        Reenterer r = new Reenterer{value: 100 ether}(vault);
        (bytes memory pk,) = _phone(PHONE, 0);
        r.open(
            pk,
            10 ether,
            _sig(
                PHONE,
                _digest(keccak256(abi.encode(vault.OPEN_TYPEHASH(), address(r), keccak256(pk), uint96(10 ether))))
            )
        );
        r.go(6 ether);
        assertTrue(r.blocked());
        assertEq(address(r).balance, 6 ether);
        assertEq(address(vault).balance, 240 ether + 94 ether);
    }

    // ------------------------------------------------------------ a thief with the phone, and strangers

    function test_phoneAloneMovesNothing() public {
        bytes32 digest = _withdrawDigest(thief, 50 ether, 1, deadline);
        bytes memory sig = _sig(PHONE, digest);
        (, uint256 thiefKey) = makeAddrAndKey("thief");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(thiefKey, digest);
        vm.startPrank(thief);
        vm.expectRevert(PhoneVault.BadWalletSignature.selector);
        vault.withdraw(owner, thief, 50 ether, 1, deadline, "", sig);
        vm.expectRevert(PhoneVault.BadWalletSignature.selector);
        vault.withdraw(owner, thief, 50 ether, 1, deadline, abi.encodePacked(r, s, v), sig);
        vm.expectRevert(PhoneVault.NotOpen.selector);
        vault.spend(thief, 1);
    }

    // ------------------------------------------------------------ getting out with a stolen wallet

    function test_rescue_whileABotEmptiesTheWallet() public {
        // The thief drains the limit, freezes the vault and lowers the limit to be a nuisance. The wallet has no gas.
        vm.startPrank(owner);
        vault.spend(thief, 10 ether);
        vault.lowerLimit(0);
        vault.freeze();
        vm.stopPrank();
        vm.deal(owner, 0);

        address safe = makeAddr("safe");
        bytes32 digest = _withdrawDigest(safe, 230 ether, 99, deadline);
        bytes memory phoneSig = _sig(PHONE, digest);
        vm.prank(relayer);
        vault.withdraw(owner, safe, 230 ether, 99, deadline, _wallet(digest), phoneSig);
        assertEq(safe.balance, 230 ether);
        assertEq(_balance(), 0);
    }

    function test_rescue_freezeFromThePhoneAlone() public {
        bytes memory sig = _sig(PHONE, _digest(keccak256(abi.encode(vault.FREEZE_TYPEHASH(), owner, 5, deadline))));
        vm.prank(relayer);
        vault.freezeByPhone(owner, 5, deadline, sig);
        vm.prank(owner);
        vm.expectRevert(PhoneVault.IsFrozen.selector);
        vault.spend(thief, 1);
        assertEq(_available(), 0);
    }

    function test_freezeSignatureDoesNotUnfreeze() public {
        bytes memory sig = _sig(PHONE, _digest(keccak256(abi.encode(vault.FREEZE_TYPEHASH(), owner, 5, deadline))));
        vm.startPrank(owner);
        vault.freeze();
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.unfreeze(owner, 5, deadline, "", sig);
    }

    // ------------------------------------------------------------ settings with both keys

    function test_unfreezeAndRaiseTheLimit() public {
        bytes memory a = _sig(PHONE, _digest(keccak256(abi.encode(vault.UNFREEZE_TYPEHASH(), owner, 1, deadline))));
        bytes memory b = _sig(
            PHONE, _digest(keccak256(abi.encode(vault.RAISE_LIMIT_TYPEHASH(), owner, uint96(20 ether), 2, deadline)))
        );
        vm.startPrank(owner);
        vault.freeze();
        vault.unfreeze(owner, 1, deadline, "", a);
        vault.raiseLimit(owner, 20 ether, 2, deadline, "", b);
        vault.spend(friend, 20 ether);
        assertEq(friend.balance, 20 ether);
    }

    function test_changePhone_oldApprovalsStopWorking() public {
        bytes memory old = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, deadline));
        (bytes memory pk,) = _phone(OTHER, 0);
        bytes32 digest =
            _digest(keccak256(abi.encode(vault.CHANGE_PHONE_TYPEHASH(), owner, keccak256(pk), 2, deadline)));
        bytes memory byNew = _sig(OTHER, digest);
        bytes memory byOld = _sig(PHONE, digest);
        vm.startPrank(owner);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.changePhone(owner, pk, byOld, 2, deadline, "", byOld); // the new key has to prove itself
        vault.changePhone(owner, pk, byNew, 2, deadline, "", byOld);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.withdraw(owner, friend, 50 ether, 1, deadline, "", old);
        vm.stopPrank();
        bytes memory fresh = _sig(OTHER, _withdrawDigest(friend, 50 ether, 1, deadline));
        vm.prank(owner);
        vault.withdraw(owner, friend, 50 ether, 1, deadline, "", fresh);
        assertEq(friend.balance, 50 ether);
    }

    // ------------------------------------------------------------ edges

    function test_deadlines() public {
        bytes memory late = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, deadline));
        uint256 far = block.timestamp + 1 days + 1;
        bytes memory long = _sig(PHONE, _withdrawDigest(friend, 50 ether, 1, far));
        vm.startPrank(owner);
        vm.expectRevert(PhoneVault.BadDeadline.selector);
        vault.withdraw(owner, friend, 50 ether, 1, far, "", long);
        vm.warp(deadline + 1);
        vm.expectRevert(PhoneVault.BadDeadline.selector);
        vault.withdraw(owner, friend, 50 ether, 1, deadline, "", late);
    }

    function test_openNeedsAWorkingPhone() public {
        (bytes memory pk,) = _phone(PHONE, 0);
        bytes memory sig =
            _sig(OTHER, _digest(keccak256(abi.encode(vault.OPEN_TYPEHASH(), friend, keccak256(pk), uint96(1)))));
        vm.prank(friend);
        vm.expectRevert(PhoneVault.BadPhoneSignature.selector);
        vault.open(pk, 1, sig);
    }

    function test_moneyCannotGoWhereNobodyCanUseIt() public {
        vm.deal(friend, 1 ether);
        vm.prank(friend);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        assertFalse(ok, "no vault to credit");
        address refuser = address(new Refuser());
        vm.startPrank(owner);
        vm.expectRevert(PhoneVault.PaymentFailed.selector);
        vault.spend(refuser, 1 ether);
        vm.expectRevert(PhoneVault.BadRecipient.selector);
        vault.spend(address(0), 1 ether);
        vm.expectRevert(PhoneVault.BadRecipient.selector);
        vault.spend(address(vault), 1 ether);
        (ok,) = address(vault).call{value: 10 ether}("");
        assertTrue(ok);
        assertEq(_balance(), 250 ether);
        assertEq(_available(), 10 ether, "a failed payment gives its limit back");
    }
}
