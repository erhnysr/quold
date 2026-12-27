// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {IPQVerifier} from "solidity-pqc/interfaces/IPQVerifier.sol";
import {PhoneVault} from "../src/PhoneVault.sol";

/// @dev Accepts exactly the signature keccak256(key, hash), so thousands of random calls stay fast.
contract FakeVerifier is IPQVerifier {
    function register(bytes calldata pk) external pure returns (bytes memory) {
        return pk;
    }

    function verify(bytes calldata key, bytes32 hash, bytes calldata sig) external pure returns (bytes4) {
        return keccak256(sig) == keccak256(abi.encode(keccak256(abi.encode(key, hash))))
            ? this.verify.selector
            : bytes4(0xffffffff);
    }
}

/// @dev Random actions of two owners. Keeps its own log of every unapproved payment.
contract Actions is Test {
    PhoneVault public vault;
    address[2] public owners = [makeAddr("a"), makeAddr("b")];
    bytes constant KEY = "phone";
    uint256 nextId;
    uint256 public paidIn;
    uint256 public paidOut;
    uint256[] public at;
    uint256[] public amount;
    address[] public by;
    bool public overLimit;
    bool public leakedWhileFrozen;

    constructor(PhoneVault v) {
        vault = v;
        for (uint256 i; i < 2; ++i) {
            bytes32 h = keccak256(abi.encode(v.OPEN_TYPEHASH(), owners[i], keccak256(KEY), uint96(10 ether)));
            vm.deal(owners[i], 100 ether);
            bytes memory s = _sig(h);
            vm.prank(owners[i]);
            v.open{value: 100 ether}(KEY, 10 ether, s);
            paidIn += 100 ether;
        }
    }

    function _sig(bytes32 structHash) internal view returns (bytes memory) {
        bytes32 d = keccak256(abi.encodePacked("\x19\x01", vault.domainSeparator(), structHash));
        return abi.encode(keccak256(abi.encode(KEY, d)));
    }

    function wait_(uint32 s) external {
        vm.warp(block.timestamp + bound(s, 1, 9 hours));
    }

    function deposit(uint8 who, uint96 value) external {
        value = uint96(bound(value, 1, 50 ether));
        vm.deal(address(this), value);
        vault.deposit{value: value}(owners[who % 2]);
        paidIn += value;
    }

    function spend(uint8 who, uint96 value) external {
        address o = owners[who % 2];
        (, bool frozen,, uint256 limit,) = vault.vaultOf(o);
        value = uint96(bound(value, 1, 12 ether));
        vm.prank(o);
        vault.spend(address(0xdead), value);
        if (frozen) leakedWhileFrozen = true;
        paidOut += value;
        at.push(block.timestamp);
        amount.push(value);
        by.push(o);
        uint256 sum;
        for (uint256 i; i < at.length; ++i) {
            if (by[i] == o && at[i] + 24 hours >= block.timestamp) sum += amount[i];
        }
        if (sum > limit) overLimit = true;
    }

    function withdraw(uint8 who, uint96 value) external {
        address o = owners[who % 2];
        value = uint96(bound(value, 1, 30 ether));
        uint256 id = nextId++;
        bytes memory s = _sig(
            keccak256(abi.encode(vault.WITHDRAW_TYPEHASH(), o, address(0xdead), uint256(value), id, block.timestamp))
        );
        vm.prank(o);
        vault.withdraw(o, address(0xdead), value, id, block.timestamp, "", s);
        paidOut += value;
    }

    function lower(uint8 who, uint96 limit) external {
        vm.prank(owners[who % 2]);
        vault.lowerLimit(uint96(bound(limit, 0, 20 ether)));
    }

    function raise(uint8 who, uint96 limit) external {
        address o = owners[who % 2];
        limit = uint96(bound(limit, 0, 20 ether));
        uint256 id = nextId++;
        bytes memory s = _sig(keccak256(abi.encode(vault.RAISE_LIMIT_TYPEHASH(), o, limit, id, block.timestamp)));
        vm.prank(o);
        vault.raiseLimit(o, limit, id, block.timestamp, "", s);
    }

    function freeze(uint8 who) external {
        if (who % 4 != 0) return;
        vm.prank(owners[(who / 4) % 2]);
        vault.freeze();
    }

    function unfreeze(uint8 who) external {
        address o = owners[who % 2];
        uint256 id = nextId++;
        bytes memory s = _sig(keccak256(abi.encode(vault.UNFREEZE_TYPEHASH(), o, id, block.timestamp)));
        vm.prank(o);
        vault.unfreeze(o, id, block.timestamp, "", s);
    }
}

contract PhoneVaultInvariants is Test {
    PhoneVault vault;
    Actions actions;

    function setUp() public {
        vm.warp(1_798_000_000);
        vault = new PhoneVault(new FakeVerifier());
        actions = new Actions(vault);
        targetContract(address(actions));
    }

    /// Every coin in the contract belongs to exactly one vault.
    function invariant_booksBalance() public view {
        (,, uint256 a,,) = vault.vaultOf(actions.owners(0));
        (,, uint256 b,,) = vault.vaultOf(actions.owners(1));
        assertEq(a + b, address(vault).balance);
        assertEq(actions.paidIn() - actions.paidOut(), address(vault).balance);
    }

    /// Without the phone, never more than the limit in any 24 hours.
    function invariant_neverOverTheLimitInAnyDay() public view {
        assertFalse(actions.overLimit());
    }

    function invariant_nothingLeavesAFrozenVaultWithoutThePhone() public view {
        assertFalse(actions.leakedWhileFrozen());
    }
}
