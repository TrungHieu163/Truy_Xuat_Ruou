import { expect } from "chai";
import hre from "hardhat";

const { ethers, networkHelpers } = await hre.network.create();

async function deployFixture() {
  const [
    admin,
    producer,
    certifier,
    distributor,
    retailer,
    consumer,
    stranger,
  ] = await ethers.getSigners();
  const contract = await ethers.deployContract("WineTraceability", [
    admin.address,
  ]);

  const PRODUCER_ROLE = await contract.PRODUCER_ROLE();
  const CERTIFIER_ROLE = await contract.CERTIFIER_ROLE();
  const DISTRIBUTOR_ROLE = await contract.DISTRIBUTOR_ROLE();
  const RETAILER_ROLE = await contract.RETAILER_ROLE();
  const DEFAULT_ADMIN_ROLE = await contract.DEFAULT_ADMIN_ROLE();

  await contract.connect(admin).grantRole(PRODUCER_ROLE, producer.address);
  await contract.connect(admin).grantRole(CERTIFIER_ROLE, certifier.address);
  await contract
    .connect(admin)
    .grantRole(DISTRIBUTOR_ROLE, distributor.address);
  await contract.connect(admin).grantRole(RETAILER_ROLE, retailer.address);

  return {
    contract,
    admin,
    producer,
    certifier,
    distributor,
    retailer,
    consumer,
    stranger,
    roles: {
      DEFAULT_ADMIN_ROLE,
      PRODUCER_ROLE,
      CERTIFIER_ROLE,
      DISTRIBUTOR_ROLE,
      RETAILER_ROLE,
    },
  };
}

async function batchBottledFixture() {
  const base = await deployFixture();
  const { contract, producer } = base;

  await contract.connect(producer).registerBatch(createDefaultBatchInput());
  await contract.connect(producer).advanceStage(1n); // Fermenting
  await contract.connect(producer).advanceStage(1n); // Aging
  await contract.connect(producer).advanceStage(1n); // Bottled

  const secrets = [
    "BOTTLE-SECRET-0001",
    "BOTTLE-SECRET-0002",
    "BOTTLE-SECRET-0003",
  ];
  const codeHashes = secrets.map(hashSecret);
  await contract.connect(producer).registerBottles(1n, codeHashes);

  return {
    ...base,
    batchId: 1n,
    secrets,
    codeHashes,
  };
}

describe("WineTraceability — Module B (Access, Certification, Recall, Views)", function () {
  describe("Deployment & Constructor", function () {
    it("should grant DEFAULT_ADMIN_ROLE to admin and initialize counters to 0", async function () {
      const { contract, admin, roles } =
        await networkHelpers.loadFixture(deployFixture);

      expect(
        await contract.hasRole(roles.DEFAULT_ADMIN_ROLE, admin.address),
      ).to.equal(true);
      expect(await contract.batchCount()).to.equal(0n);
      expect(await contract.bottleCount()).to.equal(0n);
    });

    it("should revert when admin is zero address", async function () {
      const factory = await ethers.getContractFactory("WineTraceability");
      await expect(factory.deploy(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(factory, "InvalidInput")
        .withArgs("admin");
    });
  });

  describe("FR-01: AccessControl role management", function () {
    it("should allow admin to grant and revoke all 4 roles", async function () {
      const { contract, admin, stranger, roles } =
        await networkHelpers.loadFixture(deployFixture);
      const roleList = [
        roles.PRODUCER_ROLE,
        roles.CERTIFIER_ROLE,
        roles.DISTRIBUTOR_ROLE,
        roles.RETAILER_ROLE,
      ];

      for (const role of roleList) {
        await expect(contract.connect(admin).grantRole(role, stranger.address))
          .to.emit(contract, "RoleGranted")
          .withArgs(role, stranger.address, admin.address);
        expect(await contract.hasRole(role, stranger.address)).to.equal(true);

        await expect(contract.connect(admin).revokeRole(role, stranger.address))
          .to.emit(contract, "RoleRevoked")
          .withArgs(role, stranger.address, admin.address);
        expect(await contract.hasRole(role, stranger.address)).to.equal(false);
      }
    });

    it("should reject non-admin attempting to grant or revoke roles", async function () {
      const { contract, producer, stranger, roles } =
        await networkHelpers.loadFixture(deployFixture);

      await expect(
        contract
          .connect(stranger)
          .grantRole(roles.PRODUCER_ROLE, stranger.address),
      )
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(stranger.address, roles.DEFAULT_ADMIN_ROLE);

      await expect(
        contract
          .connect(stranger)
          .revokeRole(roles.PRODUCER_ROLE, producer.address),
      )
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(stranger.address, roles.DEFAULT_ADMIN_ROLE);
    });

    it("should block revoked certifier from calling issueCertification", async function () {
      const { contract, admin, certifier, roles } =
        await networkHelpers.loadFixture(deployFixture);

      await contract
        .connect(admin)
        .revokeRole(roles.CERTIFIER_ROLE, certifier.address);
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("doc"));

      await expect(
        contract
          .connect(certifier)
          .issueCertification(1n, "Organic", docHash, 0n),
      )
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(certifier.address, roles.CERTIFIER_ROLE);
    });
  });

  describe("FR-05, FR-09 & Views: Non-existent batch guards", function () {
    it("should revert with BatchNotFound when batch does not exist", async function () {
      const { contract, admin, certifier, stranger } =
        await networkHelpers.loadFixture(deployFixture);
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("doc"));

      await expect(
        contract
          .connect(certifier)
          .issueCertification(99n, "Organic", docHash, 0n),
      )
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(
        contract.connect(admin).revokeCertification(99n, 0n, "Invalid"),
      )
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(contract.connect(admin).recallBatch(99n, "Quality issue"))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(contract.connect(stranger).getCertifications(99n))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(contract.connect(stranger).isCertificationValid(99n, 0n))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);
    });
  });

  describe("FR-05: issueCertification, revokeCertification & validity views", function () {
    it("should allow certifier to issue non-expiring and expiring certifications and check expiry", async function () {
      const { contract, certifier, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);
      const docHash1 = ethers.keccak256(ethers.toUtf8Bytes("organic-cert-pdf"));
      const docHash2 = ethers.keccak256(ethers.toUtf8Bytes("aoc-cert-pdf"));

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "Organic", docHash1, 0n),
      )
        .to.emit(contract, "CertificationIssued")
        .withArgs(batchId, 0n, certifier.address, "Organic", docHash1, 0n);

      const latestTime = await networkHelpers.time.latest();
      const expiresAt = BigInt(latestTime + 3600);

      await expect(
        contract
          .connect(certifier)
          .issueCertification(
            batchId,
            "Appellation Verified",
            docHash2,
            expiresAt,
          ),
      )
        .to.emit(contract, "CertificationIssued")
        .withArgs(
          batchId,
          1n,
          certifier.address,
          "Appellation Verified",
          docHash2,
          expiresAt,
        );

      const certs = await contract.getCertifications(batchId);
      expect(certs.length).to.equal(2);
      expect(certs[0].certifier).to.equal(certifier.address);
      expect(certs[0].name).to.equal("Organic");
      expect(certs[0].docHash).to.equal(docHash1);
      expect(certs[0].expiresAt).to.equal(0n);
      expect(certs[0].revoked).to.equal(false);

      expect(await contract.isCertificationValid(batchId, 0n)).to.equal(true);
      expect(await contract.isCertificationValid(batchId, 1n)).to.equal(true);

      // Tăng thời gian qua hạn của chứng nhận thứ 2
      await networkHelpers.time.increase(3601);
      expect(await contract.isCertificationValid(batchId, 0n)).to.equal(true);
      expect(await contract.isCertificationValid(batchId, 1n)).to.equal(false);
    });

    it("should reject invalid certification inputs and out-of-bounds index", async function () {
      const { contract, certifier, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("cert-doc"));
      const tooLongName = "A".repeat(129);
      const pastTime = BigInt((await networkHelpers.time.latest()) - 10);

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "", docHash, 0n),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("name");

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, tooLongName, docHash, 0n),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("name");

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "Organic", ethers.ZeroHash, 0n),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("docHash");

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "Organic", docHash, pastTime),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("expiresAt");

      await expect(
        contract.isCertificationValid(batchId, 0n),
      ).to.be.revertedWithCustomError(contract, "CertificationNotFound");

      await expect(
        contract.connect(certifier).revokeCertification(batchId, 0n, "Expired"),
      ).to.be.revertedWithCustomError(contract, "CertificationNotFound");
    });

    it("should allow issuing certifier and admin to revoke, and reject unauthorized or duplicate revocation", async function () {
      const { contract, admin, certifier, stranger, consumer, roles, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("cert-doc"));

      // Cấp thêm quyền CERTIFIER_ROLE cho consumer để kiểm tra certifier khác không thu hồi hộ được
      await contract
        .connect(admin)
        .grantRole(roles.CERTIFIER_ROLE, consumer.address);

      await contract
        .connect(certifier)
        .issueCertification(batchId, "Organic", docHash, 0n);
      await contract
        .connect(certifier)
        .issueCertification(batchId, "Lab Passed", docHash, 0n);

      await expect(
        contract
          .connect(consumer)
          .revokeCertification(batchId, 0n, "Other certifier"),
      ).to.be.revertedWithCustomError(contract, "NotAuthorizedToRevoke");

      await expect(
        contract.connect(stranger).revokeCertification(batchId, 0n, "Stranger"),
      ).to.be.revertedWithCustomError(contract, "NotAuthorizedToRevoke");

      await expect(
        contract.connect(certifier).revokeCertification(batchId, 0n, ""),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("reason");

      await expect(
        contract
          .connect(certifier)
          .revokeCertification(batchId, 0n, "Failed re-audit"),
      )
        .to.emit(contract, "CertificationRevoked")
        .withArgs(batchId, 0n, certifier.address, "Failed re-audit");

      expect(await contract.isCertificationValid(batchId, 0n)).to.equal(false);

      await expect(
        contract
          .connect(certifier)
          .revokeCertification(batchId, 0n, "Duplicate"),
      ).to.be.revertedWithCustomError(contract, "CertificationAlreadyRevoked");

      // Admin cũng có quyền thu hồi chứng nhận
      await expect(
        contract
          .connect(admin)
          .revokeCertification(batchId, 1n, "Admin override"),
      )
        .to.emit(contract, "CertificationRevoked")
        .withArgs(batchId, 1n, admin.address, "Admin override");

      expect(await contract.isCertificationValid(batchId, 1n)).to.equal(false);
    });

    it("should block new certification on recalled batch while still allowing revocation", async function () {
      const { contract, producer, certifier, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("cert-doc"));

      await contract
        .connect(certifier)
        .issueCertification(batchId, "Organic", docHash, 0n);
      await contract
        .connect(producer)
        .recallBatch(batchId, "Cork taint detected");

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "New Cert", docHash, 0n),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

      await expect(
        contract
          .connect(certifier)
          .revokeCertification(batchId, 0n, "Batch recalled"),
      )
        .to.emit(contract, "CertificationRevoked")
        .withArgs(batchId, 0n, certifier.address, "Batch recalled");
    });
  });

  describe("FR-09: recallBatch", function () {
    it("should allow batch producer to recall and block subsequent state transitions", async function () {
      const { contract, producer, certifier, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      // Tạo thêm lô thứ 2 còn ở Harvested để kiểm tra chặn advanceStage sau recall
      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      const harvestBatchId = 2n;

      await expect(
        contract
          .connect(producer)
          .recallBatch(harvestBatchId, "Contaminated grapes"),
      ).to.emit(contract, "BatchRecalled");

      expect((await contract.getBatch(harvestBatchId)).recalled).to.equal(true);

      await expect(
        contract.connect(producer).advanceStage(harvestBatchId),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

      await contract.connect(producer).recallBatch(batchId, "Seal defect");
      const extraHash = hashSecret("EXTRA-BOTTLE");
      const docHash = ethers.keccak256(ethers.toUtf8Bytes("doc"));

      await expect(
        contract.connect(producer).registerBottles(batchId, [extraHash]),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

      await expect(
        contract
          .connect(certifier)
          .issueCertification(batchId, "Organic", docHash, 0n),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

      await expect(
        contract.connect(producer).recallBatch(batchId, "Second recall"),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    });

    it("should allow admin to recall batch and reject other producers, strangers, or invalid reasons", async function () {
      const { contract, admin, stranger, consumer, roles, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      // Cấp PRODUCER_ROLE cho consumer (producer khác, không phải chủ lô)
      await contract
        .connect(admin)
        .grantRole(roles.PRODUCER_ROLE, consumer.address);

      await expect(
        contract.connect(consumer).recallBatch(batchId, "Not my batch"),
      ).to.be.revertedWithCustomError(contract, "NotBatchProducer");

      await expect(
        contract.connect(stranger).recallBatch(batchId, "Stranger recall"),
      ).to.be.revertedWithCustomError(contract, "NotBatchProducer");

      await expect(contract.connect(admin).recallBatch(batchId, ""))
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("reason");

      await expect(
        contract.connect(admin).recallBatch(batchId, "R".repeat(129)),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("reason");

      await expect(
        contract.connect(admin).recallBatch(batchId, "Regulatory recall"),
      ).to.emit(contract, "BatchRecalled");
      expect((await contract.getBatch(batchId)).recalled).to.equal(true);
    });
  });
});

function createDefaultBatchInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "Grand Cru Reserve",
    grapeVariety: "Cabernet Sauvignon",
    appellation: "Pauillac AOC",
    vintage: 2018,
    abvDeciPercent: 135,
    volumeMl: 750,
    totalBottles: 5,
    metadataURI: "/metadata/grand-cru-2018.json",
    metadataHash: ethers.keccak256(
      ethers.toUtf8Bytes("grand-cru-2018-metadata"),
    ),
    ...overrides,
  };
}

function hashSecret(secret: string): string {
  return ethers.solidityPackedKeccak256(["string"], [secret]);
}

describe("WineTraceability — Module A (Production, Query & Verification)", function () {
  describe("FR-02: registerBatch", function () {
    it("should allow producer to register batch with initial state and emit BatchRegistered", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);
      const input = createDefaultBatchInput();

      const tx = await contract.connect(producer).registerBatch(input);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt!.blockNumber);

      await expect(tx)
        .to.emit(contract, "BatchRegistered")
        .withArgs(
          1n,
          producer.address,
          input.name,
          input.vintage,
          input.metadataHash,
          input.metadataURI,
        );

      expect(await contract.batchCount()).to.equal(1n);

      const batch = await contract.getBatch(1n);
      expect(batch.id).to.equal(1n);
      expect(batch.producer).to.equal(producer.address);
      expect(batch.custodian).to.equal(producer.address);
      expect(batch.pendingCustodian).to.equal(ethers.ZeroAddress);
      expect(batch.stage).to.equal(0n); // Harvested
      expect(batch.recalled).to.equal(false);
      expect(batch.vintage).to.equal(2018n);
      expect(batch.abvDeciPercent).to.equal(135n);
      expect(batch.volumeMl).to.equal(750n);
      expect(batch.totalBottles).to.equal(5n);
      expect(batch.registeredBottles).to.equal(0n);
      expect(batch.createdAt).to.equal(BigInt(block!.timestamp));
      expect(batch.name).to.equal(input.name);
      expect(batch.grapeVariety).to.equal(input.grapeVariety);
      expect(batch.appellation).to.equal(input.appellation);
      expect(batch.metadataURI).to.equal(input.metadataURI);
      expect(batch.metadataHash).to.equal(input.metadataHash);
    });

    it("should increment batchId sequentially for multiple batches", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);

      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      await contract
        .connect(producer)
        .registerBatch(
          createDefaultBatchInput({ name: "Estate Reserve 2020" }),
        );

      expect(await contract.batchCount()).to.equal(2n);
      expect((await contract.getBatch(1n)).id).to.equal(1n);
      expect((await contract.getBatch(2n)).id).to.equal(2n);
      expect((await contract.getBatch(2n)).name).to.equal(
        "Estate Reserve 2020",
      );
    });

    it("should reject non-producer or revoked producer", async function () {
      const { contract, admin, producer, stranger, roles } =
        await networkHelpers.loadFixture(deployFixture);
      const input = createDefaultBatchInput();

      await expect(contract.connect(stranger).registerBatch(input))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(stranger.address, roles.PRODUCER_ROLE);

      await contract
        .connect(admin)
        .revokeRole(roles.PRODUCER_ROLE, producer.address);

      await expect(contract.connect(producer).registerBatch(input))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(producer.address, roles.PRODUCER_ROLE);
    });

    it("should reject empty strings and strings exceeding MAX_STRING_BYTES", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);
      const maxLen = Number(await contract.MAX_STRING_BYTES());
      const validMaxStr = "a".repeat(maxLen);
      const tooLongStr = "a".repeat(maxLen + 1);

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ name: "" })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("name");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ grapeVariety: "" })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("grapeVariety");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ appellation: "" })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("appellation");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ metadataURI: "" })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("metadataURI");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ name: tooLongStr })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("name");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ metadataURI: tooLongStr })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("metadataURI");

      // Giá trị biên đúng MAX_STRING_BYTES phải hợp lệ
      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ name: validMaxStr })),
      ).to.emit(contract, "BatchRegistered");
    });

    it("should reject invalid numeric bounds and zero metadataHash, while accepting boundary values", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ vintage: 1899 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("vintage");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ vintage: 2101 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("vintage");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ abvDeciPercent: 0 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("abvDeciPercent");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ abvDeciPercent: 251 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("abvDeciPercent");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ volumeMl: 0 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("volumeMl");

      await expect(
        contract
          .connect(producer)
          .registerBatch(createDefaultBatchInput({ totalBottles: 0 })),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("totalBottles");

      await expect(
        contract
          .connect(producer)
          .registerBatch(
            createDefaultBatchInput({ metadataHash: ethers.ZeroHash }),
          ),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("metadataHash");

      // Giá trị biên hợp lệ: vintage 1900 & 2100, abv 1 & 250
      await expect(
        contract
          .connect(producer)
          .registerBatch(
            createDefaultBatchInput({ vintage: 1900, abvDeciPercent: 1 }),
          ),
      ).to.emit(contract, "BatchRegistered");

      await expect(
        contract
          .connect(producer)
          .registerBatch(
            createDefaultBatchInput({ vintage: 2100, abvDeciPercent: 250 }),
          ),
      ).to.emit(contract, "BatchRegistered");
    });
  });

  describe("FR-03: advanceStage", function () {
    it("should advance sequentially from Harvested to Bottled and emit StageAdvanced", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);
      await contract.connect(producer).registerBatch(createDefaultBatchInput());

      for (const expectedStage of [1n, 2n, 3n]) {
        const tx = await contract.connect(producer).advanceStage(1n);
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt!.blockNumber);

        await expect(tx)
          .to.emit(contract, "StageAdvanced")
          .withArgs(
            1n,
            expectedStage,
            producer.address,
            BigInt(block!.timestamp),
          );
        expect((await contract.getBatch(1n)).stage).to.equal(expectedStage);
      }

      await expect(
        contract.connect(producer).advanceStage(1n),
      ).to.be.revertedWithCustomError(contract, "InvalidStage");
    });

    it("should reject non-owner producer, non-existent batch, and recalled batch", async function () {
      const { contract, admin, producer, stranger, roles } =
        await networkHelpers.loadFixture(deployFixture);

      await expect(contract.connect(producer).advanceStage(99n))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      await contract
        .connect(admin)
        .grantRole(roles.PRODUCER_ROLE, stranger.address);

      await expect(
        contract.connect(stranger).advanceStage(1n),
      ).to.be.revertedWithCustomError(contract, "NotBatchProducer");

      await contract.connect(admin).recallBatch(1n, "Batch spoiled");
      await expect(
        contract.connect(producer).advanceStage(1n),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    });
  });

  describe("FR-04: registerBottles", function () {
    it("should register bottles incrementally once Bottled and emit BottlesRegistered", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);
      await contract
        .connect(producer)
        .registerBatch(createDefaultBatchInput({ totalBottles: 5 }));

      // Chưa tới Bottled -> từ chối
      await expect(
        contract.connect(producer).registerBottles(1n, [hashSecret("s1")]),
      ).to.be.revertedWithCustomError(contract, "InvalidStage");

      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);

      const batch1Hashes = [
        hashSecret("secret-1"),
        hashSecret("secret-2"),
        hashSecret("secret-3"),
      ];
      await expect(contract.connect(producer).registerBottles(1n, batch1Hashes))
        .to.emit(contract, "BottlesRegistered")
        .withArgs(1n, 1n, 3n, producer.address);

      const batch2Hashes = [hashSecret("secret-4"), hashSecret("secret-5")];
      await expect(contract.connect(producer).registerBottles(1n, batch2Hashes))
        .to.emit(contract, "BottlesRegistered")
        .withArgs(1n, 4n, 2n, producer.address);

      expect(await contract.bottleCount()).to.equal(5n);
      const batch = await contract.getBatch(1n);
      expect(batch.registeredBottles).to.equal(5n);

      const bottle4 = await contract.getBottle(4n);
      expect(bottle4.batchId).to.equal(1n);
      expect(bottle4.codeHash).to.equal(hashSecret("secret-4"));
      expect(bottle4.status).to.equal(0n); // Active
      expect(bottle4.soldAt).to.equal(0n);
      expect(bottle4.soldBy).to.equal(ethers.ZeroAddress);

      // Vượt totalBottles -> từ chối
      await expect(
        contract
          .connect(producer)
          .registerBottles(1n, [hashSecret("secret-6")]),
      ).to.be.revertedWithCustomError(contract, "BottleCapExceeded");
    });

    it("should reject empty array, over MAX_BOTTLES_PER_CALL, zero hash, unauthorized caller, and recalled batch", async function () {
      const { contract, admin, producer, stranger } =
        await networkHelpers.loadFixture(deployFixture);
      await contract
        .connect(producer)
        .registerBatch(createDefaultBatchInput({ totalBottles: 150 }));
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);

      await expect(
        contract.connect(producer).registerBottles(99n, [hashSecret("x")]),
      )
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(
        contract.connect(stranger).registerBottles(1n, [hashSecret("x")]),
      ).to.be.revertedWithCustomError(contract, "NotBatchProducer");

      await expect(contract.connect(producer).registerBottles(1n, []))
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("codeHashes");

      const maxPerCall = Number(await contract.MAX_BOTTLES_PER_CALL());
      const tooMany = Array.from({ length: maxPerCall + 1 }, (_, i) =>
        hashSecret(`over-${i}`),
      );
      await expect(
        contract.connect(producer).registerBottles(1n, tooMany),
      ).to.be.revertedWithCustomError(contract, "TooManyBottles");

      await expect(
        contract
          .connect(producer)
          .registerBottles(1n, [hashSecret("ok"), ethers.ZeroHash]),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("codeHash");

      await contract.connect(producer).recallBatch(1n, "Label defect");
      await expect(
        contract
          .connect(producer)
          .registerBottles(1n, [hashSecret("after-recall")]),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
      expect(await contract.bottleCount()).to.equal(0n);
      void admin;
    });

    it("should support registering MAX_BOTTLES_PER_CALL (100) bottles in one transaction", async function () {
      const { contract, producer } =
        await networkHelpers.loadFixture(deployFixture);
      await contract
        .connect(producer)
        .registerBatch(createDefaultBatchInput({ totalBottles: 100 }));
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);

      const hundredHashes = Array.from({ length: 100 }, (_, i) =>
        hashSecret(`bulk-secret-${i + 1}`),
      );
      const tx = await contract
        .connect(producer)
        .registerBottles(1n, hundredHashes);
      const receipt = await tx.wait();

      expect(await contract.bottleCount()).to.equal(100n);
      expect(receipt!.gasUsed).to.be.greaterThan(0n);
      expect(await contract.verifyBottle(100n, "bulk-secret-100")).to.equal(3n);
    });
  });

  describe("FR-10 & FR-11: Query views and verifyBottle", function () {
    it("should revert getBatch, getBottle, getBottleReport for missing IDs", async function () {
      const { contract, stranger } =
        await networkHelpers.loadFixture(deployFixture);

      await expect(contract.connect(stranger).getBatch(1n))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(1n);

      await expect(contract.connect(stranger).getBottle(1n))
        .to.be.revertedWithCustomError(contract, "BottleNotFound")
        .withArgs(1n);

      await expect(contract.connect(stranger).getBottleReport(1n))
        .to.be.revertedWithCustomError(contract, "BottleNotFound")
        .withArgs(1n);
    });

    it("should return bottle report and verify codes accurately including recall precedence", async function () {
      const { contract, admin, producer, stranger } =
        await networkHelpers.loadFixture(deployFixture);
      const secret = "8f3c2a1b9e4d7065aabbccddeeff0011";

      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);
      await contract.connect(producer).advanceStage(1n);
      await contract
        .connect(producer)
        .registerBottles(1n, [hashSecret(secret)]);

      const [bottle, batch] = await contract
        .connect(stranger)
        .getBottleReport(1n);
      expect(bottle.batchId).to.equal(1n);
      expect(bottle.codeHash).to.equal(hashSecret(secret));
      expect(batch.id).to.equal(1n);
      expect(batch.name).to.equal("Grand Cru Reserve");

      // VerifyResult: NotFound=0, CodeMismatch=1, BatchRecalled=2, Authentic=3
      expect(
        await contract.connect(stranger).verifyBottle(999n, secret),
      ).to.equal(0n);
      expect(
        await contract.connect(stranger).verifyBottle(1n, "wrong-code"),
      ).to.equal(1n);
      expect(await contract.connect(stranger).verifyBottle(1n, "")).to.equal(
        1n,
      );
      expect(
        await contract.connect(stranger).verifyBottle(1n, secret),
      ).to.equal(3n);

      // Sau khi recall, ưu tiên trả BatchRecalled ngay cả khi mã đúng hoặc sai
      await contract.connect(admin).recallBatch(1n, "Contamination suspected");
      expect(
        await contract.connect(stranger).verifyBottle(1n, secret),
      ).to.equal(2n);
      expect(
        await contract.connect(stranger).verifyBottle(1n, "wrong-code"),
      ).to.equal(2n);
    });
  });
});
