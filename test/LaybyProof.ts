import { expect } from "chai";
import { ethers } from "hardhat";

describe("LaybyProof", function () {
  async function setup() {
    const [buyer, seller, other] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("DemoToken");
    const token = await Token.deploy();
    const Layby = await ethers.getContractFactory("LaybyProof");
    const layby = await Layby.deploy();
    await token.mint(buyer.address, ethers.parseUnits("1000", 18));
    return { buyer, seller, other, token, layby };
  }
  async function create(ctx: any, amount = ethers.parseUnits("100", 18)) {
    const due = BigInt(Math.floor(Date.now() / 1000) + 86400 * 30);
    await ctx.layby.connect(ctx.buyer).createAgreement(ctx.seller.address, await ctx.token.getAddress(), "Demo item", amount, due, ethers.keccak256(ethers.toUtf8Bytes("demo terms")));
    return 1;
  }

  it("creates an agreement and tracks a partial instalment", async () => {
    const c = await setup(); const id = await create(c);
    await c.layby.connect(c.seller).acceptAgreement(id);
    const amount = ethers.parseUnits("25", 18);
    await c.token.connect(c.buyer).approve(await c.layby.getAddress(), amount);
    await c.layby.connect(c.buyer).payInstalment(id, amount);
    const a = await c.layby.agreements(id);
    expect(a.paidAmount).to.equal(amount);
    expect(await c.layby.outstanding(id)).to.equal(ethers.parseUnits("75", 18));
  });

  it("refunds escrow on buyer cancellation", async () => {
    const c = await setup(); const id = await create(c);
    await c.layby.connect(c.seller).acceptAgreement(id);
    const amount = ethers.parseUnits("20", 18);
    await c.token.connect(c.buyer).approve(await c.layby.getAddress(), amount);
    await c.layby.connect(c.buyer).payInstalment(id, amount);
    await c.layby.connect(c.buyer).cancelByBuyer(id);
    expect((await c.layby.agreements(id)).status).to.equal(2);
    expect(await c.token.balanceOf(c.buyer.address)).to.equal(ethers.parseUnits("1000", 18));
  });

  it("releases escrow to seller only after fully paid and seller fulfilment", async () => {
    const c = await setup(); const id = await create(c, ethers.parseUnits("30", 18));
    const total = ethers.parseUnits("30", 18);
    await c.layby.connect(c.seller).acceptAgreement(id);
    await c.token.connect(c.buyer).approve(await c.layby.getAddress(), total);
    await c.layby.connect(c.buyer).payInstalment(id, ethers.parseUnits("10", 18));
    await expect(c.layby.connect(c.seller).confirmFulfilment(id)).to.be.reverted;
    await c.layby.connect(c.buyer).payInstalment(id, ethers.parseUnits("20", 18));
    await c.layby.connect(c.seller).confirmFulfilment(id);
    expect(await c.token.balanceOf(c.seller.address)).to.equal(total);
    expect((await c.layby.agreements(id)).status).to.equal(1);
  });

  it("rejects payment by non-buyer", async () => {
    const c = await setup(); const id = await create(c);
    await c.layby.connect(c.seller).acceptAgreement(id);
    await expect(c.layby.connect(c.other).payInstalment(id, 1)).to.be.reverted;
  });
});
