import fs from "fs";
import path from "path";
import { artifacts, network } from "hardhat";

async function main() {
  const out = path.join(__dirname, "..", "frontend", "src", "contracts");
  fs.mkdirSync(out, { recursive: true });
  for (const name of ["LaybyProof", "DemoToken"]) {
    const artifact = await artifacts.readArtifact(name);
    fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ abi: artifact.abi }, null, 2));
  }
  const deploymentFile = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (fs.existsSync(deploymentFile)) fs.copyFileSync(deploymentFile, path.join(out, "deployment.json"));
  console.log(`Exported contract ABIs to ${out}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
