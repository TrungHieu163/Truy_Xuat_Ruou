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

async function batchAtRetailerFixture() {
  const base = await batchBottledFixture();
  const { contract, producer, distributor, retailer, batchId } = base;

  await contract
    .connect(producer)
    .shipBatch(batchId, distributor.address, "Bordeaux Cellar", "Pallet #1");
  await contract.connect(distributor).receiveBatch(batchId, "Ho Chi Minh Hub");
  await contract
    .connect(distributor)
    .shipBatch(batchId, retailer.address, "Ho Chi Minh Hub", "Cold truck");
  await contract
    .connect(retailer)
    .receiveBatch(batchId, "District 1 Wine Boutique");

  return base;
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

describe("WineTraceability — Module C (Logistics, Condition & Sale)", function () {
  describe("FR-06: Two-step handover (shipBatch, cancelShipment, receiveBatch)", function () {
    it("should ship from producer to distributor and transfer custody upon receiveBatch", async function () {
      const { contract, producer, distributor, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      const shipTx = await contract
        .connect(producer)
        .shipBatch(
          batchId,
          distributor.address,
          "Bordeaux Warehouse",
          "Sealed",
        );
      const shipReceipt = await shipTx.wait();
      const shipBlock = await ethers.provider.getBlock(
        shipReceipt!.blockNumber,
      );

      await expect(shipTx)
        .to.emit(contract, "ShipmentStarted")
        .withArgs(
          batchId,
          producer.address,
          distributor.address,
          "Bordeaux Warehouse",
          "Sealed",
          BigInt(shipBlock!.timestamp),
        );

      // Custodian chưa đổi cho tới khi bên nhận xác nhận
      const inTransitBatch = await contract.getBatch(batchId);
      expect(inTransitBatch.custodian).to.equal(producer.address);
      expect(inTransitBatch.pendingCustodian).to.equal(distributor.address);

      const receiveTx = await contract
        .connect(distributor)
        .receiveBatch(batchId, "Saigon Cold Hub");
      const receiveReceipt = await receiveTx.wait();
      const receiveBlock = await ethers.provider.getBlock(
        receiveReceipt!.blockNumber,
      );

      await expect(receiveTx)
        .to.emit(contract, "ShipmentReceived")
        .withArgs(
          batchId,
          producer.address,
          distributor.address,
          "Saigon Cold Hub",
          BigInt(receiveBlock!.timestamp),
        );

      const receivedBatch = await contract.getBatch(batchId);
      expect(receivedBatch.custodian).to.equal(distributor.address);
      expect(receivedBatch.pendingCustodian).to.equal(ethers.ZeroAddress);
    });

    it("should complete full chain producer -> distributor -> retailer and also direct producer -> retailer", async function () {
      const { contract, producer, distributor, retailer, batchId } =
        await networkHelpers.loadFixture(batchAtRetailerFixture);

      const batchAtRetailer = await contract.getBatch(batchId);
      expect(batchAtRetailer.custodian).to.equal(retailer.address);
      expect(batchAtRetailer.pendingCustodian).to.equal(ethers.ZeroAddress);

      // Tạo lô thứ 2 gửi thẳng từ producer sang retailer (bỏ qua note)
      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      await contract.connect(producer).advanceStage(2n);
      await contract.connect(producer).advanceStage(2n);
      await contract.connect(producer).advanceStage(2n);

      await expect(
        contract
          .connect(producer)
          .shipBatch(2n, retailer.address, "Estate Cellar", ""),
      ).to.emit(contract, "ShipmentStarted");
      await expect(
        contract.connect(retailer).receiveBatch(2n, "Flagship Store"),
      ).to.emit(contract, "ShipmentReceived");

      expect((await contract.getBatch(2n)).custodian).to.equal(
        retailer.address,
      );
      void distributor;
    });

    it("should allow custodian to cancel pending shipment and re-ship", async function () {
      const { contract, producer, distributor, retailer, stranger, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      await expect(contract.connect(producer).cancelShipment(99n))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(99n);

      await expect(
        contract.connect(producer).cancelShipment(batchId),
      ).to.be.revertedWithCustomError(contract, "NotInTransit");

      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Origin", "First try");

      // Pending custodian và stranger không thể tự hủy chuyến hàng
      await expect(
        contract.connect(distributor).cancelShipment(batchId),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");
      await expect(
        contract.connect(stranger).cancelShipment(batchId),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");

      const cancelTx = await contract.connect(producer).cancelShipment(batchId);
      const cancelReceipt = await cancelTx.wait();
      const cancelBlock = await ethers.provider.getBlock(
        cancelReceipt!.blockNumber,
      );

      await expect(cancelTx)
        .to.emit(contract, "ShipmentCancelled")
        .withArgs(batchId, producer.address, BigInt(cancelBlock!.timestamp));

      const afterCancel = await contract.getBatch(batchId);
      expect(afterCancel.custodian).to.equal(producer.address);
      expect(afterCancel.pendingCustodian).to.equal(ethers.ZeroAddress);

      // Gửi lại cho retailer sau khi hủy thành công
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, retailer.address, "Origin", "Re-routed"),
      ).to.emit(contract, "ShipmentStarted");
    });

    it("should reject invalid shipBatch preconditions and inputs", async function () {
      const {
        contract,
        admin,
        producer,
        certifier,
        distributor,
        retailer,
        stranger,
        roles,
        batchId,
      } = await networkHelpers.loadFixture(batchBottledFixture);

      // Batch không tồn tại
      await expect(
        contract
          .connect(producer)
          .shipBatch(999n, distributor.address, "Loc", "Note"),
      )
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(999n);

      // Chưa Bottled (Harvested / Fermenting / Aging)
      await contract.connect(producer).registerBatch(createDefaultBatchInput());
      await expect(
        contract
          .connect(producer)
          .shipBatch(2n, distributor.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidStage");

      await contract.connect(producer).advanceStage(2n); // Fermenting
      await expect(
        contract
          .connect(producer)
          .shipBatch(2n, distributor.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidStage");

      await contract.connect(producer).advanceStage(2n); // Aging
      await expect(
        contract
          .connect(producer)
          .shipBatch(2n, distributor.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidStage");

      // Không phải custodian
      await expect(
        contract
          .connect(stranger)
          .shipBatch(batchId, distributor.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");

      // Người nhận không hợp lệ: ZeroAddress, không có role, certifier, chính mình
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, ethers.ZeroAddress, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidRecipient");

      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, stranger.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidRecipient");

      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, certifier.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidRecipient");

      await contract
        .connect(admin)
        .grantRole(roles.DISTRIBUTOR_ROLE, producer.address);
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, producer.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "InvalidRecipient");

      // Chuỗi location / note không hợp lệ
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, distributor.address, "", "Note"),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");

      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, distributor.address, "L".repeat(129), "Note"),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");

      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, distributor.address, "Loc", "N".repeat(129)),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("note");

      // Đang vận chuyển thì không thể ship tiếp
      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Loc", "Note");
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, retailer.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "BatchInTransit");

      // Recall chặn shipBatch và cancelShipment
      await contract.connect(admin).recallBatch(batchId, "Transit recall");
      await expect(
        contract.connect(producer).cancelShipment(batchId),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
      await expect(
        contract
          .connect(producer)
          .shipBatch(batchId, retailer.address, "Loc", "Note"),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    });

    it("should reject invalid receiveBatch preconditions and inputs", async function () {
      const { contract, admin, producer, distributor, stranger, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      await expect(contract.connect(distributor).receiveBatch(999n, "Hub"))
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(999n);

      // Chưa có chuyến gửi đang chờ
      await expect(
        contract.connect(distributor).receiveBatch(batchId, "Hub"),
      ).to.be.revertedWithCustomError(contract, "NotInTransit");

      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Origin", "Sent");

      // Người lạ hoặc custodian hiện tại không thể nhận thay pendingCustodian
      await expect(
        contract.connect(stranger).receiveBatch(batchId, "Hub"),
      ).to.be.revertedWithCustomError(contract, "NotPendingCustodian");
      await expect(
        contract.connect(producer).receiveBatch(batchId, "Hub"),
      ).to.be.revertedWithCustomError(contract, "NotPendingCustodian");

      // Location rỗng hoặc quá dài
      await expect(contract.connect(distributor).receiveBatch(batchId, ""))
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");
      await expect(
        contract.connect(distributor).receiveBatch(batchId, "H".repeat(129)),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");

      // Lô bị recall khi đang vận chuyển thì không nhận được nữa
      await contract.connect(admin).recallBatch(batchId, "Damaged crate");
      await expect(
        contract.connect(distributor).receiveBatch(batchId, "Hub"),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    });
  });

  describe("FR-07: recordCondition", function () {
    it("should allow custodian to log positive and negative temperatures without mutating batch storage", async function () {
      const { contract, producer, distributor, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Origin", "");
      await contract.connect(distributor).receiveBatch(batchId, "Cold Hub");

      const batchBefore = await contract.getBatch(batchId);

      // Nhiệt độ dương 13.5 C (135), độ ẩm 70%
      const tx1 = await contract
        .connect(distributor)
        .recordCondition(batchId, 135, 70, "Cold Room A", "Stable");
      const receipt1 = await tx1.wait();
      const block1 = await ethers.provider.getBlock(receipt1!.blockNumber);

      await expect(tx1)
        .to.emit(contract, "ConditionRecorded")
        .withArgs(
          batchId,
          distributor.address,
          135n,
          70n,
          "Cold Room A",
          "Stable",
          BigInt(block1!.timestamp),
        );

      // Nhiệt độ âm -5.0 C (-50), độ ẩm biên 0 và 100, note rỗng
      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, -50, 0, "Freezer Alert", ""),
      ).to.emit(contract, "ConditionRecorded");

      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 100, "Humid Cellar", "Max humidity"),
      ).to.emit(contract, "ConditionRecorded");

      // Trạng thái storage của Batch hoàn toàn không đổi
      const batchAfter = await contract.getBatch(batchId);
      expect(batchAfter).to.deep.equal(batchBefore);
    });

    it("should reject non-custodian, invalid humidity/strings, missing batch, and recalled batch", async function () {
      const { contract, admin, producer, distributor, stranger, batchId } =
        await networkHelpers.loadFixture(batchBottledFixture);

      await expect(
        contract
          .connect(producer)
          .recordCondition(999n, 120, 65, "Cellar", "Ok"),
      )
        .to.be.revertedWithCustomError(contract, "BatchNotFound")
        .withArgs(999n);

      // Khi đang vận chuyển, pendingCustodian chưa giữ hàng nên không ghi được; custodian cũ vẫn ghi được
      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Origin", "Transit");
      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 65, "Truck", "Not received yet"),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");
      await expect(
        contract
          .connect(producer)
          .recordCondition(batchId, 120, 65, "Loading Dock", "Before handover"),
      ).to.emit(contract, "ConditionRecorded");

      await contract.connect(distributor).receiveBatch(batchId, "Hub");
      await expect(
        contract
          .connect(producer)
          .recordCondition(batchId, 120, 65, "Old Cellar", "No longer owner"),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");
      await expect(
        contract
          .connect(stranger)
          .recordCondition(batchId, 120, 65, "Hub", "Stranger"),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");

      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 101, "Hub", "Too humid"),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("humidityPercent");

      await expect(
        contract.connect(distributor).recordCondition(batchId, 120, 60, "", ""),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");

      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 60, "L".repeat(129), ""),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("location");

      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 60, "Hub", "N".repeat(129)),
      )
        .to.be.revertedWithCustomError(contract, "InvalidInput")
        .withArgs("note");

      await contract.connect(admin).recallBatch(batchId, "Spoiled");
      await expect(
        contract
          .connect(distributor)
          .recordCondition(batchId, 120, 60, "Hub", "After recall"),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    });
  });

  describe("FR-08: markBottleSold", function () {
    it("should allow holding retailer to mark active bottle sold and reject double sale", async function () {
      const { contract, retailer, batchId } = await networkHelpers.loadFixture(
        batchAtRetailerFixture,
      );

      const tx = await contract.connect(retailer).markBottleSold(1n);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt!.blockNumber);

      await expect(tx)
        .to.emit(contract, "BottleSold")
        .withArgs(batchId, 1n, retailer.address, BigInt(block!.timestamp));

      const bottle = await contract.getBottle(1n);
      expect(bottle.status).to.equal(1n); // Sold
      expect(bottle.soldAt).to.equal(BigInt(block!.timestamp));
      expect(bottle.soldBy).to.equal(retailer.address);

      // Bán lần 2 -> từ chối
      await expect(
        contract.connect(retailer).markBottleSold(1n),
      ).to.be.revertedWithCustomError(contract, "BottleNotActive");
    });

    it("should reject missing bottle, non-retailer custodian, non-custodian retailer, revoked retailer, in-transit, and recalled batch", async function () {
      const {
        contract,
        admin,
        producer,
        distributor,
        retailer,
        consumer,
        stranger,
        roles,
        batchId,
      } = await networkHelpers.loadFixture(batchBottledFixture);

      // Chai không tồn tại
      await expect(contract.connect(retailer).markBottleSold(999n))
        .to.be.revertedWithCustomError(contract, "BottleNotFound")
        .withArgs(999n);

      // Khi producer hoặc distributor đang giữ lô -> không có RETAILER_ROLE -> từ chối
      await expect(contract.connect(producer).markBottleSold(1n))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(producer.address, roles.RETAILER_ROLE);

      await expect(contract.connect(stranger).markBottleSold(1n))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(stranger.address, roles.RETAILER_ROLE);

      await contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, "Origin", "");
      await contract.connect(distributor).receiveBatch(batchId, "Hub");

      await expect(contract.connect(distributor).markBottleSold(1n))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(distributor.address, roles.RETAILER_ROLE);

      // Retailer khác không phải custodian của lô
      await expect(
        contract.connect(retailer).markBottleSold(1n),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");

      // Giao cho retailer
      await contract
        .connect(distributor)
        .shipBatch(batchId, retailer.address, "Hub", "");
      await contract.connect(retailer).receiveBatch(batchId, "Boutique");

      // Cấp thêm RETAILER_ROLE cho consumer để kiểm tra retailer khác không giữ lô
      await contract
        .connect(admin)
        .grantRole(roles.RETAILER_ROLE, consumer.address);
      await expect(
        contract.connect(consumer).markBottleSold(1n),
      ).to.be.revertedWithCustomError(contract, "NotBatchCustodian");

      // Đang vận chuyển sang retailer khác -> BatchInTransit
      await contract
        .connect(retailer)
        .shipBatch(batchId, consumer.address, "Boutique", "Transfer");
      await expect(
        contract.connect(retailer).markBottleSold(1n),
      ).to.be.revertedWithCustomError(contract, "BatchInTransit");
      await contract.connect(retailer).cancelShipment(batchId);

      // Lô bị recall -> BatchRecalledError
      await contract.connect(admin).recallBatch(batchId, "Safety notice");
      await expect(
        contract.connect(retailer).markBottleSold(1n),
      ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

      // Thu hồi RETAILER_ROLE của chính custodian -> bị chặn bởi AccessControl
      await contract
        .connect(admin)
        .revokeRole(roles.RETAILER_ROLE, retailer.address);
      await expect(contract.connect(retailer).markBottleSold(1n))
        .to.be.revertedWithCustomError(
          contract,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(retailer.address, roles.RETAILER_ROLE);
    });
  });
});

describe("WineTraceability — Invariants, Boundaries & End-to-End", function () {
  it("Invariant 1, 2, 3 & 4: stage monotonic, bottle cap enforced, bottles only at Bottled, custody only changes via ship->receive", async function () {
    const { contract, producer, distributor, batchId } =
      await networkHelpers.loadFixture(batchBottledFixture);

    // Invariant 1 & boundary: khi đã Bottled và đang vận chuyển, advanceStage bị chặn bởi BatchInTransit
    await contract
      .connect(producer)
      .shipBatch(batchId, distributor.address, "Cellar", "Transit");
    await expect(
      contract.connect(producer).advanceStage(batchId),
    ).to.be.revertedWithCustomError(contract, "BatchInTransit");

    // Invariant 4: trong khi pending, custodian vẫn là producer; hủy vẫn giữ producer; chỉ receiveBatch mới đổi
    expect((await contract.getBatch(batchId)).custodian).to.equal(
      producer.address,
    );
    await contract.connect(producer).cancelShipment(batchId);
    expect((await contract.getBatch(batchId)).custodian).to.equal(
      producer.address,
    );

    // Invariant 2 & boundary: đăng ký đủ 5/5 chai (lô mặc định có totalBottles = 5, fixture đã đăng ký 3)
    await contract
      .connect(producer)
      .registerBottles(batchId, [hashSecret("s4"), hashSecret("s5")]);
    const batch = await contract.getBatch(batchId);
    expect(batch.registeredBottles).to.equal(batch.totalBottles);
    await expect(
      contract.connect(producer).registerBottles(batchId, [hashSecret("s6")]),
    ).to.be.revertedWithCustomError(contract, "BottleCapExceeded");

    // Invariant 3: lô mới ở Harvested không thể đăng ký chai
    await contract.connect(producer).registerBatch(createDefaultBatchInput());
    await expect(
      contract.connect(producer).registerBottles(2n, [hashSecret("early")]),
    ).to.be.revertedWithCustomError(contract, "InvalidStage");
  });

  it("Invariant 5, 6, 7 & 8: recalled batch blocks all transitions, sold bottle stays sold, events preserved, no plaintext secret", async function () {
    const {
      contract,
      admin,
      producer,
      certifier,
      distributor,
      retailer,
      batchId,
      secrets,
    } = await networkHelpers.loadFixture(batchAtRetailerFixture);

    await contract
      .connect(certifier)
      .issueCertification(
        batchId,
        "Organic",
        ethers.keccak256(ethers.toUtf8Bytes("doc")),
        0n,
      );
    await contract.connect(retailer).markBottleSold(1n);

    // Invariant 8: on-chain chỉ lưu codeHash, không lưu chuỗi mã bí mật rõ
    const bottle1 = await contract.getBottle(1n);
    expect(bottle1.codeHash).to.equal(hashSecret(secrets[0]));
    expect(bottle1.codeHash).to.not.equal(
      ethers.hexlify(ethers.toUtf8Bytes(secrets[0])).padEnd(66, "0"),
    );

    // Invariant 6: chai đã bán không bán lại được
    await expect(
      contract.connect(retailer).markBottleSold(1n),
    ).to.be.revertedWithCustomError(contract, "BottleNotActive");

    // Invariant 5: recall chặn toàn bộ hàm chuyển trạng thái của mọi vai trò (trừ revokeCertification và view)
    await contract.connect(admin).recallBatch(batchId, "Quality recall");

    await expect(
      contract.connect(producer).advanceStage(batchId),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract.connect(producer).registerBottles(batchId, [hashSecret("s4")]),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract
        .connect(certifier)
        .issueCertification(
          batchId,
          "Late Cert",
          ethers.keccak256(ethers.toUtf8Bytes("doc2")),
          0n,
        ),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract
        .connect(retailer)
        .shipBatch(batchId, distributor.address, "Shop", "Return"),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract
        .connect(retailer)
        .recordCondition(batchId, 120, 60, "Shop", "Log"),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract.connect(retailer).markBottleSold(2n),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");
    await expect(
      contract.connect(admin).recallBatch(batchId, "Again"),
    ).to.be.revertedWithCustomError(contract, "BatchRecalledError");

    // revokeCertification vẫn được phép sau recall
    await expect(
      contract.connect(certifier).revokeCertification(batchId, 0n, "Recalled"),
    ).to.emit(contract, "CertificationRevoked");

    // Invariant 7: toàn bộ event trước và sau vẫn truy vấn được đầy đủ
    const recallEvents = await contract.queryFilter(
      contract.filters.BatchRecalled(batchId),
    );
    const soldEvents = await contract.queryFilter(
      contract.filters.BottleSold(batchId),
    );
    expect(recallEvents.length).to.equal(1);
    expect(soldEvents.length).to.equal(1);
  });

  it("Boundary: UTF-8 byte limits (128 valid, 129 rejected) across logistics and recall functions", async function () {
    const { contract, admin, producer, distributor, batchId } =
      await networkHelpers.loadFixture(batchBottledFixture);

    // 64 ký tự 'á' = 128 byte UTF-8 (hợp lệ), 64 'á' + 'a' = 129 byte (từ chối)
    const exact128BytesUtf8 = "á".repeat(64);
    const over129BytesUtf8 = `${"á".repeat(64)}a`;
    expect(Buffer.byteLength(exact128BytesUtf8, "utf8")).to.equal(128);
    expect(Buffer.byteLength(over129BytesUtf8, "utf8")).to.equal(129);

    await expect(
      contract
        .connect(producer)
        .shipBatch(batchId, distributor.address, over129BytesUtf8, ""),
    )
      .to.be.revertedWithCustomError(contract, "InvalidInput")
      .withArgs("location");

    await expect(
      contract
        .connect(producer)
        .shipBatch(
          batchId,
          distributor.address,
          exact128BytesUtf8,
          exact128BytesUtf8,
        ),
    ).to.emit(contract, "ShipmentStarted");

    await expect(
      contract.connect(distributor).receiveBatch(batchId, over129BytesUtf8),
    )
      .to.be.revertedWithCustomError(contract, "InvalidInput")
      .withArgs("location");

    await expect(
      contract.connect(distributor).receiveBatch(batchId, exact128BytesUtf8),
    ).to.emit(contract, "ShipmentReceived");

    await expect(
      contract
        .connect(distributor)
        .recordCondition(
          batchId,
          -32768,
          0,
          exact128BytesUtf8,
          exact128BytesUtf8,
        ),
    ).to.emit(contract, "ConditionRecorded");

    await expect(
      contract
        .connect(distributor)
        .recordCondition(
          batchId,
          32767,
          100,
          exact128BytesUtf8,
          over129BytesUtf8,
        ),
    )
      .to.be.revertedWithCustomError(contract, "InvalidInput")
      .withArgs("note");

    await expect(
      contract.connect(admin).recallBatch(batchId, exact128BytesUtf8),
    ).to.emit(contract, "BatchRecalled");
  });

  it("End-to-end: full wine lifecycle from role grant to consumer verification and ordered event log", async function () {
    const {
      contract,
      admin,
      producer,
      certifier,
      distributor,
      retailer,
      consumer,
      roles,
    } = await networkHelpers.loadFixture(deployFixture);

    // Xác nhận role đã cấp
    expect(
      await contract.hasRole(roles.PRODUCER_ROLE, producer.address),
    ).to.equal(true);
    expect(
      await contract.hasRole(roles.CERTIFIER_ROLE, certifier.address),
    ).to.equal(true);
    expect(
      await contract.hasRole(roles.DISTRIBUTOR_ROLE, distributor.address),
    ).to.equal(true);
    expect(
      await contract.hasRole(roles.RETAILER_ROLE, retailer.address),
    ).to.equal(true);
    void admin;

    // 1. Producer tạo lô & đi hết 4 giai đoạn
    await contract.connect(producer).registerBatch(createDefaultBatchInput());
    await contract.connect(producer).advanceStage(1n);
    await contract.connect(producer).advanceStage(1n);
    await contract.connect(producer).advanceStage(1n);

    // 2. Producer đăng ký 3 chai
    const e2eSecrets = [
      "9f8e7d6c5b4a39281726354453627180",
      "1a2b3c4d5e6f708192a3b4c5d6e7f809",
      "00112233445566778899aabbccddeeff",
    ];
    await contract
      .connect(producer)
      .registerBottles(1n, e2eSecrets.map(hashSecret));

    // 3. Certifier cấp chứng nhận
    const certDocHash = ethers.keccak256(ethers.toUtf8Bytes("e2e-aoc-cert"));
    await contract
      .connect(certifier)
      .issueCertification(1n, "Appellation Verified", certDocHash, 0n);

    // 4. Producer -> Distributor -> ghi điều kiện -> Retailer -> ghi điều kiện
    await contract
      .connect(producer)
      .shipBatch(1n, distributor.address, "Pauillac Estate", "Export Batch");
    await contract
      .connect(distributor)
      .receiveBatch(1n, "Cat Lai Port Warehouse");
    await contract
      .connect(distributor)
      .recordCondition(1n, 132, 68, "Cold Storage #2", "Nominal");

    await contract
      .connect(distributor)
      .shipBatch(1n, retailer.address, "Cat Lai Port Warehouse", "Last mile");
    await contract.connect(retailer).receiveBatch(1n, "Saigon Fine Wine Shop");
    await contract
      .connect(retailer)
      .recordCondition(1n, 140, 65, "Retail Cellar", "Ready for sale");

    // 5. Retailer đánh dấu bán chai #2
    await contract.connect(retailer).markBottleSold(2n);

    // 6. Consumer tra cứu và xác thực công khai (không cần role)
    const [bottle2, batch1] = await contract
      .connect(consumer)
      .getBottleReport(2n);
    expect(bottle2.status).to.equal(1n); // Sold
    expect(bottle2.soldBy).to.equal(retailer.address);
    expect(batch1.custodian).to.equal(retailer.address);
    expect(await contract.isCertificationValid(1n, 0n)).to.equal(true);
    expect(
      await contract.connect(consumer).verifyBottle(2n, e2eSecrets[1]),
    ).to.equal(3n); // Authentic
    expect(
      await contract.connect(consumer).verifyBottle(2n, "fake-secret"),
    ).to.equal(1n); // CodeMismatch

    // 7. Kiểm tra toàn bộ chuỗi event của contract theo đúng thứ tự block/logIndex
    const allLogs = await ethers.provider.getLogs({
      address: await contract.getAddress(),
      fromBlock: 0,
      toBlock: "latest",
    });
    const wineEventNames = allLogs
      .map((log) => {
        try {
          return contract.interface.parseLog(log)?.name ?? "";
        } catch {
          return "";
        }
      })
      .filter((name) => name !== "" && name !== "RoleGranted");

    expect(wineEventNames).to.deep.equal([
      "BatchRegistered",
      "StageAdvanced",
      "StageAdvanced",
      "StageAdvanced",
      "BottlesRegistered",
      "CertificationIssued",
      "ShipmentStarted",
      "ShipmentReceived",
      "ConditionRecorded",
      "ShipmentStarted",
      "ShipmentReceived",
      "ConditionRecorded",
      "BottleSold",
    ]);
  });
});
