// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PassportAnchor} from "../PassportAnchor.sol";

/// Pruebas sin dependencias externas (sin forge-std): cada función test* falla si revierte.
contract PassportAnchorTest {
    PassportAnchor internal anchor;
    bytes32 internal constant DIGEST = keccak256("extracto-de-prueba");

    function setUp() public {
        anchor = new PassportAnchor(address(this));
    }

    function _expectRevert(bytes memory call, bytes4 selector) internal {
        (bool ok, bytes memory ret) = address(anchor).call(call);
        require(!ok, "debia revertir");
        require(ret.length >= 4 && bytes4(ret) == selector, "error inesperado");
    }

    function testIssuerIsSet() public view {
        require(anchor.issuer() == address(this), "issuer");
    }

    function testAnchorAndLookup() public {
        anchor.anchor(DIGEST, 1_000, 2_000);
        (bool exists, uint64 issuedAt, uint64 expiresAt, bool revoked) = anchor.lookup(DIGEST);
        require(exists && issuedAt == 1_000 && expiresAt == 2_000 && !revoked, "registro");
    }

    function testUnknownDigestDoesNotExist() public view {
        (bool exists,,,) = anchor.lookup(keccak256("otro"));
        require(!exists, "no deberia existir");
    }

    function testRevoke() public {
        anchor.anchor(DIGEST, 1_000, 2_000);
        anchor.revoke(DIGEST);
        (bool exists,,, bool revoked) = anchor.lookup(DIGEST);
        require(exists && revoked, "revocado");
    }

    function testRejectsDuplicate() public {
        anchor.anchor(DIGEST, 1_000, 2_000);
        _expectRevert(abi.encodeCall(PassportAnchor.anchor, (DIGEST, 1_000, 2_000)), PassportAnchor.AlreadyAnchored.selector);
    }

    function testRejectsInvalidDates() public {
        _expectRevert(abi.encodeCall(PassportAnchor.anchor, (DIGEST, 2_000, 2_000)), PassportAnchor.InvalidDates.selector);
    }

    function testRevokeUnknownFails() public {
        _expectRevert(abi.encodeCall(PassportAnchor.revoke, (DIGEST)), PassportAnchor.NotFound.selector);
    }

    function testOnlyIssuerCanWrite() public {
        PassportAnchor other = new PassportAnchor(address(0xBEEF));
        anchor = other;
        _expectRevert(abi.encodeCall(PassportAnchor.anchor, (DIGEST, 1_000, 2_000)), PassportAnchor.NotIssuer.selector);
        _expectRevert(abi.encodeCall(PassportAnchor.revoke, (DIGEST)), PassportAnchor.NotIssuer.selector);
    }
}
