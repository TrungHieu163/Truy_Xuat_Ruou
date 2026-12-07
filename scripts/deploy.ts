import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import hre from "hardhat";

interface DeploymentInfo {
  address: string;
  chainId: number;
  deploymentBlock: number;
  network: string;
  deployedAt: string;
  abi: readonly unknown[];
}

async function main(): Promise<void> {
  const { ethers, networkName } = await hre.network.create();
  const signers = await ethers.getSigners();

  if (signers.length === 0) {
    throw new Error("Không tìm thấy signer để triển khai contract.");
  }

  const admin = signers[0];
  console.log(
    `Triển khai WineTraceability lên mạng "${networkName}" bởi ${admin.address}...`,
  );

  const contract = await ethers.deployContract("WineTraceability", [
    admin.address,
  ]);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();
  const receipt = deployTx ? await deployTx.wait() : null;
  const deploymentBlock = receipt ? receipt.blockNumber : 0;
  const { chainId } = await ethers.provider.getNetwork();

  console.log(
    `Contract đã triển khai tại: ${address} (block #${deploymentBlock}, chainId ${chainId})`,
  );

  // Cấp 4 vai trò demo theo docs/02_ARCHITECTURE_AND_STACK.md mục 5 khi chạy mạng local có đủ tài khoản
  if (signers.length >= 5) {
    const [, producer, certifier, distributor, retailer] = signers;
    const roleAssignments = [
      {
        label: "Producer (#1)",
        role: await contract.PRODUCER_ROLE(),
        account: producer.address,
      },
      {
        label: "Certifier (#2)",
        role: await contract.CERTIFIER_ROLE(),
        account: certifier.address,
      },
      {
        label: "Distributor (#3)",
        role: await contract.DISTRIBUTOR_ROLE(),
        account: distributor.address,
      },
      {
        label: "Retailer (#4)",
        role: await contract.RETAILER_ROLE(),
        account: retailer.address,
      },
    ];

    for (const item of roleAssignments) {
      const tx = await contract
        .connect(admin)
        .grantRole(item.role, item.account);
      await tx.wait();
      console.log(`  Đã cấp quyền ${item.label}: ${item.account}`);
    }
  } else {
    console.log(
      "Bỏ qua cấp quyền 4 tài khoản demo (mạng hiện tại không có đủ 5 signer).",
    );
  }

  const artifact = await hre.artifacts.readArtifact("WineTraceability");
  const deploymentInfo: DeploymentInfo = {
    address,
    chainId: Number(chainId),
    deploymentBlock,
    network: networkName,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const outputPath = path.resolve(
    process.cwd(),
    "frontend",
    "public",
    "deployment.json",
  );
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    `${JSON.stringify(deploymentInfo, null, 2)}\n`,
    "utf8",
  );

  console.log(`Đã ghi thông tin triển khai vào: ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
