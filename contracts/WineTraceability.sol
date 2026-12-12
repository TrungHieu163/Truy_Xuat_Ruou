// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title WineTraceability
/// @author Wine Traceability Team
/// @notice Supply chain traceability and anti-counterfeiting contract for fine wine batches and bottles.
contract WineTraceability is AccessControl {
    // ===== ERRORS =====
    error BatchNotFound(uint256 batchId);
    error BottleNotFound(uint256 bottleId);
    error NotBatchProducer();
    error NotBatchCustodian();
    error NotPendingCustodian();
    error InvalidInput(string field);
    error InvalidStage();
    error BatchRecalledError();
    error BatchInTransit();
    error NotInTransit();
    error InvalidRecipient();
    error TooManyBottles();
    error BottleCapExceeded();
    error BottleNotActive();
    error CertificationNotFound();
    error CertificationAlreadyRevoked();
    error NotAuthorizedToRevoke();

    // ===== ENUMS & STRUCTS =====
    enum Stage {
        Harvested,
        Fermenting,
        Aging,
        Bottled
    }

    enum BottleStatus {
        Active,
        Sold
    }

    enum VerifyResult {
        NotFound,
        CodeMismatch,
        BatchRecalled,
        Authentic
    }

    struct BatchInput {
        string name;
        string grapeVariety;
        string appellation;
        uint16 vintage; // hợp lệ: 1900..2100
        uint16 abvDeciPercent; // 135 = 13.5%; hợp lệ: 1..250
        uint16 volumeMl; // > 0
        uint32 totalBottles; // > 0
        string metadataURI;
        bytes32 metadataHash;
    }

    struct Batch {
        uint256 id;
        address producer; // người tạo lô
        address custodian; // bên đang giữ hàng (ban đầu = producer)
        address pendingCustodian; // != address(0) khi đang vận chuyển
        Stage stage;
        bool recalled;
        uint16 vintage;
        uint16 abvDeciPercent;
        uint16 volumeMl;
        uint32 totalBottles;
        uint32 registeredBottles;
        uint64 createdAt;
        string name;
        string grapeVariety;
        string appellation;
        string metadataURI;
        bytes32 metadataHash;
    }

    struct Certification {
        address certifier;
        string name; // ví dụ "Organic", "Appellation Verified"
        bytes32 docHash; // hash tài liệu chứng nhận
        uint64 issuedAt;
        uint64 expiresAt; // 0 = không hết hạn
        bool revoked;
    }

    struct Bottle {
        uint256 batchId;
        bytes32 codeHash; // keccak256(abi.encodePacked(secret)); secret không lưu on-chain
        BottleStatus status;
        uint64 soldAt;
        address soldBy;
    }

    // ===== EVENTS =====
    event BatchRegistered(
        uint256 indexed batchId,
        address indexed producer,
        string name,
        uint16 vintage,
        bytes32 metadataHash,
        string metadataURI
    );
    event StageAdvanced(uint256 indexed batchId, Stage newStage, address indexed by, uint64 at);
    event BottlesRegistered(
        uint256 indexed batchId,
        uint256 firstBottleId,
        uint256 count,
        address indexed by
    );
    event CertificationIssued(
        uint256 indexed batchId,
        uint256 index,
        address indexed certifier,
        string name,
        bytes32 docHash,
        uint64 expiresAt
    );
    event CertificationRevoked(
        uint256 indexed batchId,
        uint256 index,
        address indexed by,
        string reason
    );
    event ShipmentStarted(
        uint256 indexed batchId,
        address indexed from,
        address indexed to,
        string location,
        string note,
        uint64 at
    );
    event ShipmentCancelled(uint256 indexed batchId, address indexed by, uint64 at);
    event ShipmentReceived(
        uint256 indexed batchId,
        address indexed from,
        address indexed to,
        string location,
        uint64 at
    );
    event ConditionRecorded(
        uint256 indexed batchId,
        address indexed by,
        int16 temperatureDeciC,
        uint16 humidityPercent,
        string location,
        string note,
        uint64 at
    );
    event BottleSold(
        uint256 indexed batchId,
        uint256 indexed bottleId,
        address indexed retailer,
        uint64 at
    );
    event BatchRecalled(uint256 indexed batchId, address indexed by, string reason, uint64 at);

    // ===== CONSTANTS =====
    bytes32 public constant PRODUCER_ROLE = keccak256("PRODUCER_ROLE");
    bytes32 public constant CERTIFIER_ROLE = keccak256("CERTIFIER_ROLE");
    bytes32 public constant DISTRIBUTOR_ROLE = keccak256("DISTRIBUTOR_ROLE");
    bytes32 public constant RETAILER_ROLE = keccak256("RETAILER_ROLE");

    uint256 public constant MAX_STRING_BYTES = 128;
    uint256 public constant MAX_BOTTLES_PER_CALL = 100;

    // ===== STATE =====
    uint256 internal _batchCount;
    uint256 internal _bottleCount;

    mapping(uint256 => Batch) internal _batches;
    mapping(uint256 => Certification[]) internal _certifications;
    mapping(uint256 => Bottle) internal _bottles;

    // ===== MODIFIERS =====
    modifier onlyExistingBatch(uint256 batchId) {
        if (_batches[batchId].id == 0) revert BatchNotFound(batchId);
        _;
    }

    modifier onlyExistingBottle(uint256 bottleId) {
        if (_bottles[bottleId].batchId == 0) revert BottleNotFound(bottleId);
        _;
    }

    modifier notRecalled(uint256 batchId) {
        if (_batches[batchId].recalled) revert BatchRecalledError();
        _;
    }

    modifier notInTransit(uint256 batchId) {
        if (_batches[batchId].pendingCustodian != address(0)) revert BatchInTransit();
        _;
    }

    modifier inTransit(uint256 batchId) {
        if (_batches[batchId].pendingCustodian == address(0)) revert NotInTransit();
        _;
    }

    modifier onlyBatchProducer(uint256 batchId) {
        if (msg.sender != _batches[batchId].producer) revert NotBatchProducer();
        _;
    }

    modifier onlyBatchCustodian(uint256 batchId) {
        if (msg.sender != _batches[batchId].custodian) revert NotBatchCustodian();
        _;
    }

    modifier onlyPendingCustodian(uint256 batchId) {
        if (msg.sender != _batches[batchId].pendingCustodian) revert NotPendingCustodian();
        _;
    }

    // ===== CONSTRUCTOR =====
    /// @notice Initializes the contract and grants DEFAULT_ADMIN_ROLE to the admin address.
    /// @param admin Address that receives DEFAULT_ADMIN_ROLE.
    constructor(address admin) {
        if (admin == address(0)) revert InvalidInput("admin");
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ===== MODULE: ACCESS & CERTIFICATION & RECALL (B) =====

    /// @notice Issues a certification for an existing, non-recalled wine batch (FR-05).
    /// @param batchId ID of the batch to certify.
    /// @param name Name of the certification (e.g. "Organic", "Appellation Verified").
    /// @param docHash Keccak-256 hash of the off-chain certification document.
    /// @param expiresAt Unix timestamp when the certification expires (0 means no expiration).
    function issueCertification(
        uint256 batchId,
        string calldata name,
        bytes32 docHash,
        uint64 expiresAt
    ) external onlyRole(CERTIFIER_ROLE) onlyExistingBatch(batchId) notRecalled(batchId) {
        _validateRequiredString(name, "name");
        if (docHash == bytes32(0)) revert InvalidInput("docHash");
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert InvalidInput("expiresAt");

        uint256 index = _certifications[batchId].length;
        _certifications[batchId].push(
            Certification({
                certifier: msg.sender,
                name: name,
                docHash: docHash,
                issuedAt: uint64(block.timestamp),
                expiresAt: expiresAt,
                revoked: false
            })
        );

        emit CertificationIssued(batchId, index, msg.sender, name, docHash, expiresAt);
    }

    /// @notice Revokes an existing certification for a batch (FR-05). Allowed even if batch is recalled.
    /// @param batchId ID of the batch.
    /// @param index Index of the certification in the batch's certification array.
    /// @param reason Reason for revocation.
    function revokeCertification(
        uint256 batchId,
        uint256 index,
        string calldata reason
    ) external onlyExistingBatch(batchId) {
        if (index >= _certifications[batchId].length) revert CertificationNotFound();

        Certification storage cert = _certifications[batchId][index];
        // Chỉ certifier đã cấp hoặc admin mới được thu hồi chứng nhận
        if (msg.sender != cert.certifier && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotAuthorizedToRevoke();
        }
        if (cert.revoked) revert CertificationAlreadyRevoked();
        _validateRequiredString(reason, "reason");

        cert.revoked = true;

        emit CertificationRevoked(batchId, index, msg.sender, reason);
    }

    /// @notice Recalls a batch and blocks further state transitions (FR-09).
    /// @param batchId ID of the batch to recall.
    /// @param reason Reason for recalling the batch.
    function recallBatch(
        uint256 batchId,
        string calldata reason
    ) external onlyExistingBatch(batchId) notRecalled(batchId) {
        // Chỉ producer tạo lô hoặc admin mới có quyền thu hồi lô
        if (msg.sender != _batches[batchId].producer && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotBatchProducer();
        }
        _validateRequiredString(reason, "reason");

        _batches[batchId].recalled = true;

        emit BatchRecalled(batchId, msg.sender, reason, uint64(block.timestamp));
    }

    /// @notice Returns all certifications issued for a batch.
    /// @param batchId ID of the batch.
    /// @return Array of Certification structs for the batch.
    function getCertifications(
        uint256 batchId
    ) external view onlyExistingBatch(batchId) returns (Certification[] memory) {
        return _certifications[batchId];
    }

    /// @notice Checks whether a specific certification is currently valid (not revoked and not expired).
    /// @param batchId ID of the batch.
    /// @param index Index of the certification.
    /// @return True if the certification is active and unexpired, false otherwise.
    function isCertificationValid(
        uint256 batchId,
        uint256 index
    ) external view onlyExistingBatch(batchId) returns (bool) {
        if (index >= _certifications[batchId].length) revert CertificationNotFound();

        Certification storage cert = _certifications[batchId][index];
        return !cert.revoked && (cert.expiresAt == 0 || cert.expiresAt > block.timestamp);
    }

    /// @notice Returns the total number of registered batches.
    /// @return Total batch count.
    function batchCount() external view returns (uint256) {
        return _batchCount;
    }

    /// @notice Returns the total number of registered bottles.
    /// @return Total bottle count.
    function bottleCount() external view returns (uint256) {
        return _bottleCount;
    }

    // ===== MODULE: PRODUCTION (A) =====

    /// @notice Registers a new wine batch in the Harvested stage (FR-02).
    /// @param input Batch metadata and production parameters.
    /// @return batchId Newly assigned batch ID starting from 1.
    function registerBatch(
        BatchInput calldata input
    ) external onlyRole(PRODUCER_ROLE) returns (uint256 batchId) {
        _validateRequiredString(input.name, "name");
        _validateRequiredString(input.grapeVariety, "grapeVariety");
        _validateRequiredString(input.appellation, "appellation");
        _validateRequiredString(input.metadataURI, "metadataURI");

        if (input.vintage < 1900 || input.vintage > 2100) revert InvalidInput("vintage");
        if (input.abvDeciPercent == 0 || input.abvDeciPercent > 250) {
            revert InvalidInput("abvDeciPercent");
        }
        if (input.volumeMl == 0) revert InvalidInput("volumeMl");
        if (input.totalBottles == 0) revert InvalidInput("totalBottles");
        if (input.metadataHash == bytes32(0)) revert InvalidInput("metadataHash");

        batchId = ++_batchCount;
        _batches[batchId] = Batch({
            id: batchId,
            producer: msg.sender,
            custodian: msg.sender,
            pendingCustodian: address(0),
            stage: Stage.Harvested,
            recalled: false,
            vintage: input.vintage,
            abvDeciPercent: input.abvDeciPercent,
            volumeMl: input.volumeMl,
            totalBottles: input.totalBottles,
            registeredBottles: 0,
            createdAt: uint64(block.timestamp),
            name: input.name,
            grapeVariety: input.grapeVariety,
            appellation: input.appellation,
            metadataURI: input.metadataURI,
            metadataHash: input.metadataHash
        });

        emit BatchRegistered(
            batchId,
            msg.sender,
            input.name,
            input.vintage,
            input.metadataHash,
            input.metadataURI
        );
    }

    /// @notice Advances a batch to the next production stage up to Bottled (FR-03).
    /// @param batchId ID of the batch to advance.
    function advanceStage(
        uint256 batchId
    )
        external
        onlyExistingBatch(batchId)
        onlyBatchProducer(batchId)
        notRecalled(batchId)
        notInTransit(batchId)
    {
        Batch storage batch = _batches[batchId];
        if (batch.stage == Stage.Bottled) revert InvalidStage();

        // Tiến tuần tự từng giai đoạn: Harvested -> Fermenting -> Aging -> Bottled
        Stage nextStage = Stage(uint8(batch.stage) + 1);
        batch.stage = nextStage;

        emit StageAdvanced(batchId, nextStage, msg.sender, uint64(block.timestamp));
    }

    /// @notice Registers bottle secret hashes for a bottled batch (FR-04).
    /// @param batchId ID of the bottled batch.
    /// @param codeHashes Array of keccak256 hashes of bottle secret codes.
    function registerBottles(
        uint256 batchId,
        bytes32[] calldata codeHashes
    ) external onlyExistingBatch(batchId) onlyBatchProducer(batchId) notRecalled(batchId) {
        Batch storage batch = _batches[batchId];
        if (batch.stage != Stage.Bottled) revert InvalidStage();

        uint256 count = codeHashes.length;
        if (count == 0) revert InvalidInput("codeHashes");
        if (count > MAX_BOTTLES_PER_CALL) revert TooManyBottles();
        if (uint256(batch.registeredBottles) + count > uint256(batch.totalBottles)) {
            revert BottleCapExceeded();
        }

        uint256 firstBottleId = _bottleCount + 1;
        for (uint256 i = 0; i < count; ++i) {
            bytes32 codeHash = codeHashes[i];
            if (codeHash == bytes32(0)) revert InvalidInput("codeHash");

            uint256 bottleId = firstBottleId + i;
            _bottles[bottleId] = Bottle({
                batchId: batchId,
                codeHash: codeHash,
                status: BottleStatus.Active,
                soldAt: 0,
                soldBy: address(0)
            });
        }

        _bottleCount += count;
        batch.registeredBottles += uint32(count);

        emit BottlesRegistered(batchId, firstBottleId, count, msg.sender);
    }

    /// @notice Returns full details of a batch (FR-10).
    /// @param batchId ID of the batch.
    /// @return Batch struct data.
    function getBatch(
        uint256 batchId
    ) external view onlyExistingBatch(batchId) returns (Batch memory) {
        return _batches[batchId];
    }

    /// @notice Returns full details of a bottle (FR-10).
    /// @param bottleId ID of the bottle.
    /// @return Bottle struct data.
    function getBottle(
        uint256 bottleId
    ) external view onlyExistingBottle(bottleId) returns (Bottle memory) {
        return _bottles[bottleId];
    }

    /// @notice Returns both bottle and batch details in a single RPC call (FR-10).
    /// @param bottleId ID of the bottle.
    /// @return bottle Bottle struct data.
    /// @return batch Associated Batch struct data.
    function getBottleReport(
        uint256 bottleId
    )
        external
        view
        onlyExistingBottle(bottleId)
        returns (Bottle memory bottle, Batch memory batch)
    {
        bottle = _bottles[bottleId];
        batch = _batches[bottle.batchId];
    }

    /// @notice Verifies a bottle's authenticity against its secret code hash without revealing the secret on-chain (FR-11).
    /// @param bottleId ID of the bottle to verify.
    /// @param secret Plaintext secret code entered by the consumer.
    /// @return Verification result enum value.
    function verifyBottle(
        uint256 bottleId,
        string calldata secret
    ) external view returns (VerifyResult) {
        Bottle storage bottle = _bottles[bottleId];
        if (bottle.batchId == 0) return VerifyResult.NotFound;
        if (_batches[bottle.batchId].recalled) return VerifyResult.BatchRecalled;
        if (keccak256(abi.encodePacked(secret)) != bottle.codeHash) {
            return VerifyResult.CodeMismatch;
        }
        return VerifyResult.Authentic;
    }

    // ===== MODULE: LOGISTICS & SALE (C) =====

    /// @notice Initiates a two-step batch handover to a distributor or retailer (FR-06).
    /// @param batchId ID of the bottled batch to ship.
    /// @param to Address of the recipient (must hold DISTRIBUTOR_ROLE or RETAILER_ROLE).
    /// @param location Current dispatch location.
    /// @param note Optional shipment note.
    function shipBatch(
        uint256 batchId,
        address to,
        string calldata location,
        string calldata note
    )
        external
        onlyExistingBatch(batchId)
        onlyBatchCustodian(batchId)
        notRecalled(batchId)
        notInTransit(batchId)
    {
        Batch storage batch = _batches[batchId];
        if (batch.stage != Stage.Bottled) revert InvalidStage();
        // Ngăn gửi cho chính mình, địa chỉ 0, hoặc địa chỉ không có vai trò phân phối/bán lẻ
        if (
            to == address(0) ||
            to == msg.sender ||
            (!hasRole(DISTRIBUTOR_ROLE, to) && !hasRole(RETAILER_ROLE, to))
        ) {
            revert InvalidRecipient();
        }
        _validateRequiredString(location, "location");
        _validateOptionalString(note, "note");

        batch.pendingCustodian = to;

        emit ShipmentStarted(batchId, msg.sender, to, location, note, uint64(block.timestamp));
    }

    /// @notice Cancels an active pending shipment before the recipient confirms receipt (FR-06).
    /// @param batchId ID of the batch currently in transit.
    function cancelShipment(
        uint256 batchId
    )
        external
        onlyExistingBatch(batchId)
        onlyBatchCustodian(batchId)
        notRecalled(batchId)
        inTransit(batchId)
    {
        _batches[batchId].pendingCustodian = address(0);

        emit ShipmentCancelled(batchId, msg.sender, uint64(block.timestamp));
    }

    /// @notice Confirms receipt of an in-transit batch and transfers custody to the recipient (FR-06).
    /// @param batchId ID of the batch being received.
    /// @param location Receiving location.
    function receiveBatch(
        uint256 batchId,
        string calldata location
    )
        external
        onlyExistingBatch(batchId)
        inTransit(batchId)
        onlyPendingCustodian(batchId)
        notRecalled(batchId)
    {
        _validateRequiredString(location, "location");

        Batch storage batch = _batches[batchId];
        address previousCustodian = batch.custodian;
        // Chỉ đổi custodian khi bên nhận chủ động xác nhận để tránh gửi nhầm địa chỉ
        batch.custodian = msg.sender;
        batch.pendingCustodian = address(0);

        emit ShipmentReceived(
            batchId,
            previousCustodian,
            msg.sender,
            location,
            uint64(block.timestamp)
        );
    }

    /// @notice Logs storage or transit environmental conditions without mutating storage (FR-07).
    /// @param batchId ID of the batch.
    /// @param temperatureDeciC Temperature in tenths of a degree Celsius (125 = 12.5 C, may be negative).
    /// @param humidityPercent Relative humidity percentage (0..100).
    /// @param location Location where the measurement was recorded.
    /// @param note Optional observation note.
    function recordCondition(
        uint256 batchId,
        int16 temperatureDeciC,
        uint16 humidityPercent,
        string calldata location,
        string calldata note
    ) external onlyExistingBatch(batchId) onlyBatchCustodian(batchId) notRecalled(batchId) {
        if (humidityPercent > 100) revert InvalidInput("humidityPercent");
        _validateRequiredString(location, "location");
        _validateOptionalString(note, "note");

        // Chỉ phát event để tiết kiệm gas thay vì lưu mảng lịch sử điều kiện trong storage
        emit ConditionRecorded(
            batchId,
            msg.sender,
            temperatureDeciC,
            humidityPercent,
            location,
            note,
            uint64(block.timestamp)
        );
    }

    /// @notice Marks an active bottle as sold by the retailer currently holding its batch (FR-08).
    /// @param bottleId ID of the bottle to mark as sold.
    function markBottleSold(
        uint256 bottleId
    ) external onlyExistingBottle(bottleId) onlyRole(RETAILER_ROLE) {
        Bottle storage bottle = _bottles[bottleId];
        uint256 batchId = bottle.batchId;

        if (msg.sender != _batches[batchId].custodian) revert NotBatchCustodian();
        if (_batches[batchId].recalled) revert BatchRecalledError();
        if (_batches[batchId].pendingCustodian != address(0)) revert BatchInTransit();
        if (bottle.status != BottleStatus.Active) revert BottleNotActive();

        uint64 soldAt = uint64(block.timestamp);
        bottle.status = BottleStatus.Sold;
        bottle.soldAt = soldAt;
        bottle.soldBy = msg.sender;

        emit BottleSold(batchId, bottleId, msg.sender, soldAt);
    }

    // ===== INTERNAL HELPERS =====
    /// @dev Kiểm tra chuỗi bắt buộc không rỗng và không vượt quá MAX_STRING_BYTES.
    function _validateRequiredString(string calldata value, string memory field) internal pure {
        uint256 len = bytes(value).length;
        if (len == 0 || len > MAX_STRING_BYTES) revert InvalidInput(field);
    }

    /// @dev Kiểm tra chuỗi tùy chọn không vượt quá MAX_STRING_BYTES.
    function _validateOptionalString(string calldata value, string memory field) internal pure {
        if (bytes(value).length > MAX_STRING_BYTES) revert InvalidInput(field);
    }
}
