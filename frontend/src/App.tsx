import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { ArrowDownToLine, ArrowUpRight, BadgeCheck, CircleHelp, FileCheck2, HandCoins, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import laybyArtifact from "./contracts/LaybyProof.json";
import tokenArtifact from "./contracts/DemoToken.json";
import deployment from "./contracts/deployment.json";

declare global { interface Window { okxwallet?: any; ethereum?: any } }
const FUJI = { chainId: 43113, chainIdHex: "0xa869", name: "Avalanche Fuji C-Chain", rpc: "https://api.avax-test.network/ext/bc/C/rpc", explorer: "https://explorer-test.avax.network/c-chain" };
const LOCAL = { chainId: 31337, chainIdHex: "0x7a69", name: "Local Hardhat", rpc: "http://127.0.0.1:8545" };
const LAYBY_ADDRESS = (import.meta.env.VITE_LAYBY_CONTRACT || (deployment as any).laybyProof || "") as string;
const TOKEN_ADDRESS = (import.meta.env.VITE_DEMO_TOKEN || (deployment as any).demoToken || "") as string;
const DEPLOYMENT_CHAIN_ID = Number((deployment as any).chainId);
const DEPLOYMENT_NETWORK_NAME = DEPLOYMENT_CHAIN_ID === LOCAL.chainId ? LOCAL.name : DEPLOYMENT_CHAIN_ID === FUJI.chainId ? FUJI.name : `${(deployment as any).network} (chain ID ${DEPLOYMENT_CHAIN_ID})`;
const fmt = (v: bigint) => Number(ethers.formatUnits(v, 18)).toLocaleString(undefined, { maximumFractionDigits: 4 });
const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;

type Agreement = { id: bigint; itemDescription: string; buyer: string; seller: string; token: string; total: bigint; paid: bigint; created: bigint; due: bigint; status: number; accepted: boolean; termsHash: string };

export default function App() {
  const [account, setAccount] = useState("");
  const [chainId, setChainId] = useState<number | null>(null);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [contract, setContract] = useState<ethers.Contract | null>(null);
  const [token, setToken] = useState<ethers.Contract | null>(null);
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [balance, setBalance] = useState("0");
  const [seller, setSeller] = useState("");
  const [item, setItem] = useState("");
  const [total, setTotal] = useState("100");
  const [due, setDue] = useState(30);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "error" | "info"; text: string } | null>(null);
  const [view, setView] = useState<"all" | "buyer" | "seller">("all");

  const wallet = useMemo(() => window.okxwallet || window.ethereum, []);
  const isFuji = chainId === FUJI.chainId;
  const isDeploymentNetwork = chainId === DEPLOYMENT_CHAIN_ID;
  const isAllowedNetwork = isDeploymentNetwork && (isFuji || (import.meta.env.VITE_ALLOW_LOCAL === "true" && chainId === LOCAL.chainId));

  const setupContracts = useCallback((p: ethers.BrowserProvider) => {
    if (!ethers.isAddress(LAYBY_ADDRESS) || !ethers.isAddress(TOKEN_ADDRESS)) return;
    setContract(new ethers.Contract(LAYBY_ADDRESS, (laybyArtifact as any).abi, p));
    setToken(new ethers.Contract(TOKEN_ADDRESS, (tokenArtifact as any).abi, p));
  }, []);

  const refresh = useCallback(async () => {
    if (!provider || !account || !contract || !token) return;
    try {
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== DEPLOYMENT_CHAIN_ID) {
        setAgreements([]);
        setBalance("0");
        setNotice({ type: "error", text: `This frontend is configured for ${DEPLOYMENT_NETWORK_NAME} (chain ID ${DEPLOYMENT_CHAIN_ID}), but your wallet is on chain ${network.chainId}. Switch networks before using the app.` });
        return;
      }
      const bal = await token.balanceOf(account); setBalance(fmt(bal));
      const ids: bigint[] = await contract.getBuyerAgreementIds(account);
      const sellerIds: bigint[] = await contract.getSellerAgreementIds(account);
      const all = [...new Set([...ids, ...sellerIds].map(String))].map(BigInt).sort((a,b) => a > b ? -1 : 1);
      const rows: Agreement[] = await Promise.all(all.map(async (id) => {
        const a = await contract.agreements(id);
        return { id, itemDescription: a.itemDescription, buyer: a.buyer, seller: a.seller, token: a.token, total: a.totalAmount, paid: a.paidAmount, created: a.createdAt, due: a.dueAt, status: Number(a.status), accepted: a.accepted, termsHash: a.termsHash };
      }));
      setAgreements(rows);
    } catch (e: any) { setNotice({ type: "error", text: e.shortMessage || e.message || "Could not load chain data." }); }
  }, [provider, account, contract, token, chainId]);

  useEffect(() => {
    if (!wallet) return;
    const onAccounts = (accounts: string[]) => {
      const nextAccount = accounts?.[0] || "";
      setAccount(nextAccount);
      if (nextAccount) {
        setProvider(new ethers.BrowserProvider(wallet, "any"));
      } else {
        setProvider(null);
        setContract(null);
        setToken(null);
        setAgreements([]);
        setBalance("0");
      }
    };
    const onChain = (hex: string) => {
      setChainId(Number(hex));
      setProvider(new ethers.BrowserProvider(wallet, "any"));
      setContract(null);
      setToken(null);
    };
    wallet.on?.("accountsChanged", onAccounts); wallet.on?.("chainChanged", onChain);
    wallet.request({ method: "eth_accounts" }).then((a: string[]) => onAccounts(a)).catch(() => {});
    wallet.request({ method: "eth_chainId" }).then((c: string) => onChain(c)).catch(() => {});
    return () => { wallet.removeListener?.("accountsChanged", onAccounts); wallet.removeListener?.("chainChanged", onChain); };
  }, [wallet]);

  useEffect(() => { if (provider) setupContracts(provider); }, [provider, setupContracts]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function connect() {
    if (!wallet) { setNotice({ type: "error", text: "Install OKX Wallet (recommended) or another EVM wallet, then refresh." }); return; }
    try {
      const accounts = await wallet.request({ method: "eth_requestAccounts" });
      const p = new ethers.BrowserProvider(wallet, "any");
      const net = await p.getNetwork(); setChainId(Number(net.chainId)); setAccount(accounts[0]); setProvider(p);
      setNotice({ type: "ok", text: `Wallet connected. Use ${DEPLOYMENT_NETWORK_NAME} (chain ID ${DEPLOYMENT_CHAIN_ID}).` });
    } catch (e: any) { setNotice({ type: "error", text: e.shortMessage || e.message || "Wallet connection failed." }); }
  }

  async function switchToDeploymentNetwork() {
    if (!wallet) return;
    const network = DEPLOYMENT_CHAIN_ID === LOCAL.chainId ? LOCAL : FUJI;
    try {
      await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: network.chainIdHex }] });
    } catch (e: any) {
      if (e.code === 4902) {
        const params = network.chainId === LOCAL.chainId
          ? [{ chainId: network.chainIdHex, chainName: network.name, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: [network.rpc] }]
          : [{ chainId: FUJI.chainIdHex, chainName: FUJI.name, nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 }, rpcUrls: [FUJI.rpc], blockExplorerUrls: [FUJI.explorer] }];
        await wallet.request({ method: "wallet_addEthereumChain", params });
      }
      else setNotice({ type: "error", text: e.message || "Could not switch network." });
    }
  }

  async function tx(action: () => Promise<any>, success: string) {
    if (!isAllowedNetwork) { setNotice({ type: "error", text: `Switch your wallet to ${DEPLOYMENT_NETWORK_NAME} (chain ID ${DEPLOYMENT_CHAIN_ID}).` }); return; }
    setBusy(true); setNotice({ type: "info", text: "Confirm the transaction in your wallet…" });
    try { const response = await action(); const receipt = response?.wait ? await response.wait() : response; setNotice({ type: "ok", text: `${success} Transaction: ${receipt?.hash || response?.hash || "confirmed"}` }); await refresh(); }
    catch (e: any) { setNotice({ type: "error", text: e.shortMessage || e.reason || e.message || "Transaction failed." }); }
    finally { setBusy(false); }
  }

  async function mintDemo() {
    if (!account) { setNotice({ type: "error", text: "Connect your wallet first." }); return; }
    if (!provider || !token) { setNotice({ type: "error", text: "Contracts are not loaded. Check the local deployment and frontend deployment.json." }); return; }
    if (!isAllowedNetwork) { setNotice({ type: "error", text: `Switch your wallet to ${DEPLOYMENT_NETWORK_NAME} (chain ID ${DEPLOYMENT_CHAIN_ID}).` }); return; }
    const signer = await provider.getSigner(); const writable = token.connect(signer) as ethers.Contract;
    await tx(() => writable.mint(account, ethers.parseUnits("500", 18)), "Minted 500 demo LPT tokens.");
  }

  async function createAgreement(e: React.FormEvent) {
    e.preventDefault(); if (!contract || !provider || !token) return;
    if (!ethers.isAddress(seller) || seller.toLowerCase() === account.toLowerCase()) { setNotice({ type: "error", text: "Enter a valid seller wallet address that is not your own." }); return; }
    if (!item.trim() || Number(total) <= 0) { setNotice({ type: "error", text: "Add an item description and a positive total." }); return; }
    const amount = ethers.parseUnits(total, 18); const dueAt = BigInt(Math.floor(Date.now() / 1000) + due * 86400);
    const terms = `LaybyProof|${account}|${seller}|${item.trim()}|${total}|${dueAt}|Full refund on cancellation before fulfilment`;
    const termsHash = ethers.keccak256(ethers.toUtf8Bytes(terms));
    const signer = await provider.getSigner(); const writable = contract.connect(signer) as ethers.Contract;
    await tx(() => writable.createAgreement(seller, TOKEN_ADDRESS, item.trim(), amount, dueAt, termsHash), "Lay-by agreement created.");
    setItem("");
  }

  async function pay(id: bigint) {
    if (!contract || !token || !provider) return;
    const row = agreements.find(a => a.id === id); const amountText = payAmounts[id.toString()];
    if (!row || !amountText || Number(amountText) <= 0) { setNotice({ type: "error", text: "Enter a valid instalment amount." }); return; }
    const amount = ethers.parseUnits(amountText, 18); if (amount > row.total - row.paid) { setNotice({ type: "error", text: "Instalment exceeds the outstanding balance." }); return; }
    const signer = await provider.getSigner(); const tokenWrite = token.connect(signer) as ethers.Contract; const contractWrite = contract.connect(signer) as ethers.Contract;
    await tx(async () => { const approval = await tokenWrite.approve(LAYBY_ADDRESS, amount); await approval.wait(); return contractWrite.payInstalment(id, amount); }, "Instalment paid.");
  }

  async function act(id: bigint, method: "acceptAgreement" | "cancelByBuyer" | "cancelBySeller" | "confirmFulfilment") {
    if (!contract || !provider) return;
    const writable = contract.connect(await provider.getSigner()) as ethers.Contract;
    await tx(() => writable[method](id), method === "confirmFulfilment" ? "Seller confirmed fulfilment; escrow released." : method === "acceptAgreement" ? "Seller accepted the agreement." : "Agreement cancelled and escrow refunded.");
  }

  const visible = agreements.filter(a => view === "all" || (view === "buyer" && a.buyer.toLowerCase() === account.toLowerCase()) || (view === "seller" && a.seller.toLowerCase() === account.toLowerCase()));

  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark"><FileCheck2 size={21}/></span><span>Layby<span className="brand-accent">Proof</span><small>LAY-BY, MADE CLEAR.</small></span></a><div className="top-actions"><span className="network-pill"><i/>{chainId === LOCAL.chainId ? LOCAL.name : chainId === FUJI.chainId ? "Fuji Testnet" : `Chain ${chainId ?? "—"}`}</span>{account ? <button className="wallet-btn connected" onClick={connect}><Wallet size={16}/>{short(account)}</button> : <button className="wallet-btn" onClick={connect}><Wallet size={16}/>Connect OKX Wallet</button>}</div></header>
    <main>
      <section className="hero"><div className="hero-copy"><div className="eyebrow"><span/> TRUST, INSTALMENT BY INSTALMENT</div><h1>Your lay-by.<br/><em>Your proof.</em></h1><p>Clear agreements. Verifiable payments. No more lost receipts or disputed balances.</p><div className="hero-actions"><a className="primary-link" href="#create">Start a lay-by <ArrowUpRight size={17}/></a><a className="text-link" href="#how">How it works <ArrowDownToLine size={15}/></a></div></div><div className="hero-art"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="receipt"><div className="receipt-top"><span>LAY-BY AGREEMENT</span><BadgeCheck size={19}/></div><div className="receipt-lines"><b>Every payment</b><b>has a record.</b><div className="receipt-rule"/><div className="receipt-row"><span>Paid so far</span><strong>On-chain</strong></div><div className="receipt-row"><span>Terms</span><strong>Verifiable</strong></div><div className="receipt-row"><span>Balance</span><strong>Tracked</strong></div></div><div className="receipt-footer"><ShieldCheck size={15}/> Stored on Avalanche Fuji</div></div><div className="floating-check"><BadgeCheck size={21}/></div></div></section>
      {notice && <div className={`notice ${notice.type}`}><span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Dismiss">×</button></div>}
      {!account && <section className="connect-banner"><div><strong>Connect your wallet to get started</strong><p>Use OKX Wallet on Avalanche Fuji. You can also use another EVM wallet for local testing.</p></div><button onClick={connect}>Connect wallet <ArrowUpRight size={16}/></button></section>}
      {account && <section className="stats"><div className="stat"><span>Connected wallet</span><strong>{short(account)}</strong><small>{isDeploymentNetwork ? DEPLOYMENT_NETWORK_NAME : `Chain ${chainId ?? "—"} · switch to ${DEPLOYMENT_NETWORK_NAME}`}</small></div><div className="stat"><span>Demo token balance</span><strong>{balance} <small>LPT</small></strong><small>Test token only</small></div><div className="stat"><span>My agreements</span><strong>{agreements.length}</strong><small>Buyer or seller</small></div><button className="outline-btn" disabled={busy} onClick={() => void mintDemo()}><HandCoins size={16}/> {busy ? "Minting…" : "Get demo tokens"}</button>{!isDeploymentNetwork && <button className="outline-btn warning" onClick={switchToDeploymentNetwork}>Switch to {DEPLOYMENT_NETWORK_NAME}</button>}</section>}
      <section className="content-grid"><div className="panel create-panel" id="create"><div className="panel-heading"><div className="icon-box"><FileCheck2 size={19}/></div><div><h2>Create an agreement</h2><p>Set the terms once. Both sides can verify them.</p></div></div><form onSubmit={createAgreement}><label>Seller wallet address<input value={seller} onChange={e => setSeller(e.target.value)} placeholder="0x… seller's wallet" required/></label><label>Item or product description<input value={item} onChange={e => setItem(e.target.value)} placeholder="e.g. school uniform set" maxLength={120} required/></label><div className="form-row"><label>Total price <div className="amount-input"><input type="number" min="0.000001" step="any" value={total} onChange={e => setTotal(e.target.value)} required/><span>LPT</span></div></label><label>Due in<select value={due} onChange={e => setDue(Number(e.target.value))}><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option></select></label></div><div className="terms-note"><ShieldCheck size={16}/><span>Payments are held in contract escrow. Buyer can cancel before the due date for a full refund. Seller receives funds after buyer completes payment and seller confirms fulfilment.</span></div><button className="submit-btn" disabled={!account || busy || !isAllowedNetwork || !contract || !token}>{busy ? "Transaction pending…" : "Create lay-by agreement"}<ArrowUpRight size={17}/></button>{!LAYBY_ADDRESS || !TOKEN_ADDRESS ? <p className="missing-contract">Contracts not configured yet. Deploy locally or to Fuji, then run <code>npm run export:frontend</code>.</p> : null}</form></div>
      <div className="panel explainer" id="how"><div className="panel-heading"><div className="icon-box pale"><CircleHelp size={19}/></div><div><h2>How LaybyProof works</h2><p>Simple for the customer. Clear for the retailer.</p></div></div><div className="steps"><div className="step"><span>01</span><div><strong>Agree on the terms</strong><p>Buyer creates the agreement with seller, item, price and due date.</p></div></div><div className="step"><span>02</span><div><strong>Pay in instalments</strong><p>Every payment updates the on-chain balance and emits a receipt event.</p></div></div><div className="step"><span>03</span><div><strong>Collect or cancel</strong><p>Seller confirms collection to receive funds, or either party can cancel under the rules.</p></div></div></div><div className="why-box"><BadgeCheck size={18}/><div><strong>Proof both parties can check</strong><p>Agreement state and transaction history are public on the testnet. Private personal details stay off-chain.</p></div></div></div></section>
      <section className="agreements-section"><div className="section-heading"><div><div className="eyebrow">YOUR ACTIVITY</div><h2>Lay-by agreements</h2></div><button className="refresh-btn" onClick={() => void refresh()} disabled={!account || busy}><RefreshCw size={15}/> Refresh</button></div><div className="filter-tabs"><button className={view === "all" ? "active" : ""} onClick={() => setView("all")}>All</button><button className={view === "buyer" ? "active" : ""} onClick={() => setView("buyer")}>As buyer</button><button className={view === "seller" ? "active" : ""} onClick={() => setView("seller")}>As seller</button></div>{visible.length === 0 ? <div className="empty-state"><div className="empty-icon"><FileCheck2 size={24}/></div><strong>{account ? "No agreements to show yet" : "Connect wallet to view agreements"}</strong><p>{account ? "Create your first lay-by or ask a seller to create one with your wallet address." : "Your on-chain lay-by agreements will appear here."}</p></div> : <div className="agreement-list">{visible.map(a => { const outstanding = a.total - a.paid; const percent = Number(a.total === 0n ? 0n : a.paid * 100n / a.total); const isBuyer = a.buyer.toLowerCase() === account.toLowerCase(); const status = ["Active", "Fulfilled", "Cancelled"][a.status] || "Unknown"; return <article className="agreement-card" key={a.id.toString()}><div className="agreement-top"><div><span className="agreement-id">AGREEMENT #{a.id.toString().padStart(4,"0")}</span><h3>{a.itemDescription || (isBuyer ? "Purchase lay-by" : "Customer lay-by")}</h3><div className="agreement-subtitle">{a.accepted ? "Seller accepted" : "Awaiting seller acceptance"}</div></div><span className={`status status-${a.status}`}>{status}</span></div><div className="progress-meta"><span>{fmt(a.paid)} LPT paid</span><span>{fmt(outstanding)} LPT outstanding</span></div><div className="progress-track"><div style={{ width: `${percent}%` }}/></div><div className="agreement-details"><div><span>Total</span><strong>{fmt(a.total)} LPT</strong></div><div><span>{isBuyer ? "Seller" : "Buyer"}</span><strong>{short(isBuyer ? a.seller : a.buyer)}</strong></div><div><span>Due date</span><strong>{new Date(Number(a.due) * 1000).toLocaleDateString()}</strong></div></div>{a.status === 0 && <div className="card-actions">{isBuyer && a.accepted && <div className="pay-inline"><input type="number" min="0.000001" step="any" placeholder="Instalment LPT" value={payAmounts[a.id.toString()] || ""} onChange={e => setPayAmounts(p => ({...p, [a.id.toString()]: e.target.value}))}/><button disabled={busy || !isAllowedNetwork} onClick={() => void pay(a.id)}>Pay instalment</button></div>}{isBuyer && !a.accepted && <span className="pending-accept">Waiting for seller acceptance</span>}{!isBuyer && !a.accepted && <button className="outline-btn" disabled={busy || !isAllowedNetwork} onClick={() => void act(a.id, "acceptAgreement")}>Accept agreement</button>}{!isBuyer && a.accepted && <button className="outline-btn" disabled={busy || !isAllowedNetwork || outstanding !== 0n} onClick={() => void act(a.id, "confirmFulfilment")}>Confirm fulfilment</button>}<button className="cancel-btn" disabled={busy || !isAllowedNetwork} onClick={() => void act(a.id, isBuyer ? "cancelByBuyer" : "cancelBySeller")}>Cancel & refund</button></div>}<a className="explorer-link" href={`${FUJI.explorer}/tx`} target="_blank" rel="noreferrer">View Fuji explorer <ArrowUpRight size={13}/></a></article>; })}</div>}</section>
      <section className="disclaimer"><ShieldCheck size={17}/><p><strong>Hackathon prototype · Testnet only.</strong> LPT is an unlimited-mint demo token with no monetary value. Do not use real funds or personal data. This prototype is not legal, financial, or consumer-credit advice.</p></section>
    </main><footer><div className="brand small"><span className="brand-mark"><FileCheck2 size={17}/></span><span>Layby<span className="brand-accent">Proof</span></span></div><span>Built for Avalanche Uncharted · Johannesburg</span><a href="https://www.avax.network/" target="_blank" rel="noreferrer">Powered by Avalanche <ArrowUpRight size={13}/></a></footer>
  </div>;
}
