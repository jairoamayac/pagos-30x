// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PassportAnchor
/// @notice Registro público de huellas (SHA-256) de extractos del Pasaporte Financiero.
/// @dev Solo guarda hashes y fechas. Nunca datos personales.
contract PassportAnchor {
    struct Record {
        uint64 issuedAt;
        uint64 expiresAt;
        bool revoked;
        bool exists;
    }

    address public immutable issuer;
    mapping(bytes32 => Record) private records;

    event Anchored(bytes32 indexed digest, uint64 issuedAt, uint64 expiresAt);
    event Revoked(bytes32 indexed digest);

    error NotIssuer();
    error AlreadyAnchored();
    error NotFound();
    error InvalidDates();

    constructor(address _issuer) {
        issuer = _issuer;
    }

    modifier onlyIssuer() {
        if (msg.sender != issuer) revert NotIssuer();
        _;
    }

    function anchor(bytes32 digest, uint64 issuedAt, uint64 expiresAt) external onlyIssuer {
        if (records[digest].exists) revert AlreadyAnchored();
        if (expiresAt <= issuedAt) revert InvalidDates();
        records[digest] = Record(issuedAt, expiresAt, false, true);
        emit Anchored(digest, issuedAt, expiresAt);
    }

    function revoke(bytes32 digest) external onlyIssuer {
        if (!records[digest].exists) revert NotFound();
        records[digest].revoked = true;
        emit Revoked(digest);
    }

    function lookup(bytes32 digest)
        external
        view
        returns (bool exists, uint64 issuedAt, uint64 expiresAt, bool revoked)
    {
        Record memory r = records[digest];
        return (r.exists, r.issuedAt, r.expiresAt, r.revoked);
    }
}
