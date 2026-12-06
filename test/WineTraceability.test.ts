import { expect } from "chai";
import hre from "hardhat";

const { ethers } = await hre.network.create();

describe("WineTraceability (Phase 0 smoke test)", function () {
  it("should deploy the placeholder contract", async function () {
    const contract = await ethers.deployContract("WineTraceability");
    const address = await contract.getAddress();
    expect(address).to.be.properAddress;
  });
});
