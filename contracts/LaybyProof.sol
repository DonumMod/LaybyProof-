// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title LaybyProof
/// @notice Fuji/testnet prototype for transparent lay-by agreements with ERC-20 test tokens.
/// @dev Do not use for real funds or personal data. Metadata is represented by a hash.
contract LaybyProof is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status { Active, Fulfilled, Cancelled }

    struct Agreement {
        address buyer;
        address seller;
        address token;
        string itemDescription;
        uint256 totalAmount;
        uint256 paidAmount;
        uint64 createdAt;
        uint64 dueAt;
        Status status;
        bool accepted;
        bytes32 termsHash;
    }

    uint256 public nextAgreementId = 1;
    mapping(uint256 => Agreement) public agreements;
    mapping(address => uint256[]) private buyerAgreementIds;
    mapping(address => uint256[]) private sellerAgreementIds;

    event AgreementCreated(uint256 indexed agreementId, address indexed buyer, address indexed seller, address token, uint256 totalAmount, uint64 dueAt, bytes32 termsHash);
    event AgreementAccepted(uint256 indexed agreementId, address indexed seller);
    event InstalmentPaid(uint256 indexed agreementId, address indexed payer, uint256 amount, uint256 totalPaid, uint256 outstanding);
    event AgreementCancelled(uint256 indexed agreementId, address indexed cancelledBy, uint256 refundedAmount);
    event AgreementFulfilled(uint256 indexed agreementId, address indexed seller, uint256 releasedAmount);

    error InvalidAddress();
    error InvalidAmount();
    error InvalidDueDate();
    error AgreementNotActive();
    error NotBuyer();
    error NotSeller();
    error NotFullyPaid();
    error AgreementNotAccepted();
    error DueDatePassed();
    error CannotCancelAfterDue();

    function createAgreement(address seller, address token, string calldata itemDescription, uint256 totalAmount, uint64 dueAt, bytes32 termsHash)
        external returns (uint256 agreementId)
    {
        if (seller == address(0) || token == address(0) || seller == msg.sender) revert InvalidAddress();
        if (bytes(itemDescription).length == 0 || bytes(itemDescription).length > 120) revert InvalidAmount();
        if (totalAmount == 0) revert InvalidAmount();
        if (dueAt <= block.timestamp) revert InvalidDueDate();

        agreementId = nextAgreementId++;
        agreements[agreementId] = Agreement({
            buyer: msg.sender,
            seller: seller,
            token: token,
            itemDescription: itemDescription,
            totalAmount: totalAmount,
            paidAmount: 0,
            createdAt: uint64(block.timestamp),
            dueAt: dueAt,
            status: Status.Active,
            accepted: false,
            termsHash: termsHash
        });
        buyerAgreementIds[msg.sender].push(agreementId);
        sellerAgreementIds[seller].push(agreementId);
        emit AgreementCreated(agreementId, msg.sender, seller, token, totalAmount, dueAt, termsHash);
    }

    /// @notice Seller accepts the agreement terms before the buyer can pay.
    function acceptAgreement(uint256 agreementId) external {
        Agreement storage a = agreements[agreementId];
        if (a.status != Status.Active) revert AgreementNotActive();
        if (msg.sender != a.seller) revert NotSeller();
        if (a.accepted) revert AgreementNotActive();
        a.accepted = true;
        emit AgreementAccepted(agreementId, msg.sender);
    }

    function payInstalment(uint256 agreementId, uint256 amount) external nonReentrant {
        Agreement storage a = agreements[agreementId];
        if (a.status != Status.Active) revert AgreementNotActive();
        if (msg.sender != a.buyer) revert NotBuyer();
        if (!a.accepted) revert AgreementNotAccepted();
        if (block.timestamp > a.dueAt) revert DueDatePassed();
        if (amount == 0 || amount > a.totalAmount - a.paidAmount) revert InvalidAmount();
        IERC20(a.token).safeTransferFrom(msg.sender, address(this), amount);
        a.paidAmount += amount;
        emit InstalmentPaid(agreementId, msg.sender, amount, a.paidAmount, a.totalAmount - a.paidAmount);
    }

    /// @notice Buyer may cancel an active agreement before its due date; escrow is returned in full.
    function cancelByBuyer(uint256 agreementId) external nonReentrant {
        Agreement storage a = agreements[agreementId];
        if (a.status != Status.Active) revert AgreementNotActive();
        if (msg.sender != a.buyer) revert NotBuyer();
        if (block.timestamp > a.dueAt) revert CannotCancelAfterDue();
        a.status = Status.Cancelled;
        uint256 refund = a.paidAmount;
        a.paidAmount = 0;
        if (refund > 0) IERC20(a.token).safeTransfer(a.buyer, refund);
        emit AgreementCancelled(agreementId, msg.sender, refund);
    }

    /// @notice Seller can cancel an active agreement and refund the buyer's escrow.
    function cancelBySeller(uint256 agreementId) external nonReentrant {
        Agreement storage a = agreements[agreementId];
        if (a.status != Status.Active) revert AgreementNotActive();
        if (msg.sender != a.seller) revert NotSeller();
        a.status = Status.Cancelled;
        uint256 refund = a.paidAmount;
        a.paidAmount = 0;
        if (refund > 0) IERC20(a.token).safeTransfer(a.buyer, refund);
        emit AgreementCancelled(agreementId, msg.sender, refund);
    }

    /// @notice Seller confirms goods are handed over and receives the escrowed total.
    function confirmFulfilment(uint256 agreementId) external nonReentrant {
        Agreement storage a = agreements[agreementId];
        if (a.status != Status.Active) revert AgreementNotActive();
        if (msg.sender != a.seller) revert NotSeller();
        if (a.paidAmount != a.totalAmount) revert NotFullyPaid();
        a.status = Status.Fulfilled;
        uint256 releaseAmount = a.paidAmount;
        a.paidAmount = 0;
        IERC20(a.token).safeTransfer(a.seller, releaseAmount);
        emit AgreementFulfilled(agreementId, msg.sender, releaseAmount);
    }

    function getBuyerAgreementIds(address buyer) external view returns (uint256[] memory) { return buyerAgreementIds[buyer]; }
    function getSellerAgreementIds(address seller) external view returns (uint256[] memory) { return sellerAgreementIds[seller]; }

    function outstanding(uint256 agreementId) external view returns (uint256) {
        Agreement storage a = agreements[agreementId];
        return a.totalAmount - a.paidAmount;
    }
}
