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
});
