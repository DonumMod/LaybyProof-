// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Unlimited mint demo token for local/Fuji testing ONLY. No real value.
contract DemoToken is ERC20 {
    constructor() ERC20("LaybyProof Demo Token", "LPT") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}
