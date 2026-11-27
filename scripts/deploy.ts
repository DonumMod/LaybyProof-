import { ethers, network } from "hardhat";
import fs from "fs";
import path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Deploying to ${network.name} with ${deployer.address}`);
  const tokenFactory = await ethers.getContractFactory("DemoToken");
  const token = await tokenFactory.deploy(); await token.waitForDeployment();
  const contractFactory = await ethers.getContractFactory("LaybyProof");
  const layby = await contractFactory.deploy(); await layby.waitForDeployment();
  const result = {
    network: network.name,
    chainId: (await ethers.provider.getNetwork()).chainId.toString(),
    deployer: deployer.address,
    demoToken: await token.getAddress(),
    laybyProof: await layby.getAddress(),
    deployedAt: new Date().toISOString()
  };
  const out = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  console.log(`Saved deployment to ${out}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
