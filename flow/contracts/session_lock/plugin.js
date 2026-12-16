// SESSION_LOCK — luongthanhtung03/ckb-session-kit contracts/session-lock/src/main.rs @ 7a7820d14643d9c878217965b8e6c0af1eacd0f6
// Deployment: src/lock.ts TESTNET_DEPLOYMENT + deployment/testnet.json (testnet only; deadline return mode, 88/120/136/168-byte args)
// Legacy: 14 Oct 0xab41…08ce (src/lock.ts TESTNET_LEGACY_DEPLOYMENTS) is still matched with its own rules (no deadline lengths, no return mode); legacy 8/13 Oct deployments not matched
(function (R) {
  const H = R.hexToBytes, X = R.bytesToHex;
  const amt = d => { const b = H(d || '0x'); return b.length >= 16 ? R.leToBig(b.subarray(0, 16)) : null; };
  const LEGACY = '0xab419466529ea479590d4be7b23580ce2ddc640ba902735c9ad9a22dc64c08ce';
  const VM = (1n << 56n) - 1n, REVOKE_FEE_CAP = 100000n;
  // deadline = absolute since (RFC 0017): absolute, block or timestamp metric, reserved bits 0, value > 0, timestamp <= 2^35 s
  const wellFormed = d => { const v = d & VM, m = (d >> 61n) & 3n; return (d >> 63n) === 0n && ((d >> 56n) & 31n) === 0n && v !== 0n && (m === 0n || (m === 2n && v <= (1n << 35n))); };
  const sinceText = d => ((d >> 61n) & 3n) === 2n ? 'absolute timestamp ' + (d & VM) + ' s (' + new Date(Number(d & VM) * 1000).toISOString() + ')' : 'absolute block ' + (d & VM);
  function parseArgs(hex, legacy) {
    const a = H(hex), n = a.length, dl = !legacy && [88, 120, 136, 168].includes(n), b = dl ? n - 8 : n;
    const tok = b === 128 || b === 160, rec = b === 112 ? 80 : b === 160 ? 128 : null;
    if (!(legacy ? [80, 112, 128, 160] : [80, 88, 112, 120, 128, 136, 160, 168]).includes(n)) return null;
    return { owner: X(a.subarray(0, 32)), session: X(a.subarray(32, 64)), maxPerTx: R.leToBig(a.subarray(64, 72)), minInterval: R.leToBig(a.subarray(72, 80)),
      token: tok ? { typeHash: X(a.subarray(80, 112)), max: R.leToBig(a.subarray(112, 128)) } : null, recipient: rec != null ? X(a.subarray(rec, rec + 32)) : null,
      deadline: dl ? R.leToBig(a.subarray(n - 8, n)) : null, legacy, len: n };
  }
  function parse(g, ctx) {
    const p = { fields: [], layouts: [] }, legacy = p.legacy = g.script.code_hash === LEGACY, A = p.args = parseArgs(g.script.args, legacy);
    p.fields.push(['args', g.script.args]);
    if (legacy) p.fields.push([{ zh: '部署', en: 'deployment' }, { zh: 'legacy：14 Oct 0xab41…08ce（无 deadline 返回路径）', en: 'legacy: 14 Oct 0xab41…08ce (no deadline return path)' }]);
    if (!A) return p;
    const lh = ctx.inputs.map(x => x.output ? R.scriptHash(x.output.lock) : null);
    p.owner = lh.includes(A.owner); p.session = lh.includes(A.session);
    p.ret = !p.owner && !p.session && A.deadline != null && wellFormed(A.deadline);
    p.mode = p.owner ? 'owner' : p.session ? 'session' : p.ret ? 'return' : 'none';
    p.fields.push([{ zh: '模式', en: 'mode' }, p.mode === 'owner' ? { zh: 'owner 模式（不受限）', en: 'owner mode (unrestricted)' } : p.mode === 'session' ? { zh: 'session 模式（受限）', en: 'session mode (scoped)' } : p.mode === 'return' ? { zh: 'return 模式（deadline 之后任何人可退回 owner）', en: 'return mode (after the deadline anyone may return to the owner)' } : { zh: '未授权', en: 'not authorized' }],
      ['owner_lock_hash', A.owner], ['session_lock_hash', A.session], ['max_per_tx', A.maxPerTx.toString() + ' shannon'], ['min_interval', A.minInterval.toString() + ' blocks']);
    if (A.token) p.fields.push(['token_type_hash', A.token.typeHash], ['max_per_tx_token', A.token.max.toString()]);
    if (A.recipient) p.fields.push(['recipient_lock_hash', A.recipient]);
    if (A.deadline != null) p.fields.push(['deadline', '0x' + A.deadline.toString(16).padStart(16, '0') + ' — ' + (wellFormed(A.deadline) ? sinceText(A.deadline) : 'malformed: return mode disabled')]);
    const L = [{ name: 'owner_lock_hash', size: '32B', color: 0, flex: 3 }, { name: 'session_lock_hash', size: '32B', color: 1, flex: 3 }, { name: 'max_per_tx', size: '8B', color: 2, flex: 1 }, { name: 'min_interval', size: '8B', color: 3, flex: 1 }];
    if (A.token) L.push({ name: 'token_type_hash', size: '32B', color: 4, flex: 3 }, { name: 'max_per_tx_token', size: '16B', color: 5, flex: 2 });
    if (A.recipient) L.push({ name: 'recipient_lock_hash', size: '32B', color: 6, flex: 3 });
    if (A.deadline != null) L.push({ name: 'deadline', size: '8B', color: 7, flex: 1 });
    p.layouts.push({ label: `args (${A.len}B)`, layout: L, hex: [] });
    return p;
  }
  function check(g, ctx, p) {
    const c = [], A = p.args, t = ctx.tx;
    c.push(p.legacy ? R.check(!!A, 'args 长度 ∈ {80,112,128,160}（legacy 0xab41）', 'args length ∈ {80,112,128,160} (legacy 0xab41)', 10)
      : R.check(!!A, 'args 长度 ∈ {80,88,112,120,128,136,160,168}', 'args length ∈ {80,88,112,120,128,136,160,168}', 10));
    if (!A) return c;
    const dlOk = A.deadline != null && wellFormed(A.deadline);
    c.push(p.owner || p.session || p.legacy || A.deadline == null ? R.check(p.owner || p.session, '交易含 owner lock 或 session key lock 的输入', 'tx consumes an input under the owner lock or the session key lock', 11)
      : R.check(dlOk, dlOk ? '无 owner / session key 输入，但 deadline 格式正确 → return 模式' : '无 owner / session key 输入，且 deadline 格式错误 → 无 return 模式', dlOk ? 'no owner / session key input, but the deadline is well formed → return mode' : 'no owner / session key input, and the deadline is malformed → no return mode', 11));
    if (p.ret) c.push(R.NOT_CHECKED('return 模式无需签名：deadline 过后任何人都可以把 session 的 cell 退回 owner', 'return mode needs no signature: after the deadline anyone may send the session cells back to the owner', null));
    else c.push(R.NOT_CHECKED('签名由 owner / session key 自己的 lock 验证（本脚本委托，不验签）', 'signatures are verified by the owner / session key locks (delegated, not checked here)', null));
    const tyH = o => o && o.type ? R.scriptHash(o.type) : null;
    const held = (o, d) => { const h = tyH(o); if (!h) return { k: 'u' }; if (!A.token || h !== A.token.typeHash) return { k: 'o' }; return { k: 't', a: amt(d), len: H(d || '0x').length }; };
    let typedOk = true, tokData = true, tokIn = 0n, spent = 0n;
    for (const i of g.inputs) { const x = ctx.inputs[i], h = held(x.output, x.data); spent += BigInt(x.output.capacity);
      if (h.k === 'o' || (h.k === 't' && !A.token)) typedOk = false; if (h.k === 't') { if (h.a == null) tokData = false; else tokIn += h.a; } }
    if (p.ret) {
      const D = A.deadline;
      c.push(R.check(ctx.inputs.length === g.inputs.length, 'R1：交易全部 ' + ctx.inputs.length + ' 个输入都属于本 group（' + g.inputs.length + '）', 'R1: all ' + ctx.inputs.length + ' tx inputs are in this group (' + g.inputs.length + ')', 22));
      const bad = g.inputs.filter(i => { const v = BigInt(t.inputs[i].since); return (v >> 56n) !== (D >> 56n) || (v & VM) < (D & VM); });
      c.push(R.check(!bad.length, 'R2：每个 group 输入 since 与 deadline 同标志字节且值 ≥ deadline（' + sinceText(D) + '）' + (bad.length ? '，不满足的输入 #' + bad.join(',#') : ''), 'R2: every group input since has the deadline flag byte and value ≥ deadline (' + sinceText(D) + ')' + (bad.length ? ', failing input #' + bad.join(',#') : ''), 21));
      let typedOk = true, tokData = true, tokens = 0n, spent = 0n;
      for (const i of g.inputs) { const x = ctx.inputs[i]; if (!x.output) continue; spent += BigInt(x.output.capacity); const h = held(x.output, x.data);
        if (h.k === 'o' || (h.k === 't' && !A.token)) typedOk = false; if (h.k === 't') { if (h.a == null) tokData = false; else tokens += h.a; } }
      c.push(R.check(typedOk, A.token ? 'R4：group 输入无 type 或仅为 token type' : 'R4：group 输入无 type script', A.token ? 'R4: group inputs untyped or the token type only' : 'R4: group inputs carry no type script', 18));
      if (A.token) c.push(R.check(tokData, 'R4：token 输入 data ≥ 16B', 'R4: token input data ≥ 16B', 19));
      const o = t.outputs[0], d0 = H(t.outputs_data[0] || '0x');
      let outOk = t.outputs.length === 1 && !!o && R.scriptHash(o.lock) === A.owner;
      if (outOk) { const h = held(o, t.outputs_data[0]);
        outOk = !A.token ? !o.type && d0.length === 0 : h.k === 'u' ? tokens === 0n && d0.length === 0 : h.k === 't' && h.a != null && h.len === 16 && h.a >= tokens; }
      c.push(R.check(outOk, A.token ? 'R3：恰好 1 个输出，lock = owner，token type 且 data 恰 16B 并 ≥ group token（group 无 token 时可无 type 且 data 为空）' : 'R3：恰好 1 个输出，lock = owner，无 type 且 data 为空',
        A.token ? 'R3: exactly 1 output, lock = owner, token type with exactly 16B data holding ≥ the group tokens (untyped with empty data only if the group holds none)' : 'R3: exactly 1 output, lock = owner, untyped with empty data', 23));
      const fee = o && spent > BigInt(o.capacity) ? spent - BigInt(o.capacity) : 0n;
      c.push(R.check(fee <= REVOKE_FEE_CAP, 'R5：手续费 ' + fee + ' ≤ ' + REVOKE_FEE_CAP + ' shannon', 'R5: fee ' + fee + ' ≤ ' + REVOKE_FEE_CAP + ' shannons', 24));
      return c;
    }
    if (p.mode !== 'session') return c;
    if (A.minInterval > 0n) {
      const ok = g.inputs.every(i => { const v = BigInt(t.inputs[i].since); return (v >> 61n) === 4n && (v & ((1n << 56n) - 1n)) >= A.minInterval; });
      c.push(R.check(ok, `每个 group 输入 since 为相对区块数 ≥ ${A.minInterval}`, `every group input has relative block since ≥ ${A.minInterval}`, 14));
    }
    let change = 0n, cells = 0, keyIn = 0n, keyOut = 0n, recOk = true, tokChange = 0n, keyTokIn = 0n, keyTokOut = 0n;
    ctx.inputs.forEach(x => { if (x.output && R.scriptHash(x.output.lock) === A.session) { keyIn += BigInt(x.output.capacity); const h = held(x.output, x.data); if (h.k === 't' && h.a != null) keyTokIn += h.a; } });
    t.outputs.forEach((o, i) => { const lh = R.scriptHash(o.lock), d = t.outputs_data[i], h = held(o, d);
      if (lh === g.hash) { cells++; change += BigInt(o.capacity); if (h.k === 'o') typedOk = false; if (h.k === 't') { if (h.a == null || h.len !== 16) tokData = false; else tokChange = h.a; } }
      else if (A.recipient) {
        if (lh === A.session) { keyOut += BigInt(o.capacity); if (h.k === 't') { if (h.a == null) tokData = false; else keyTokOut += h.a; } }
        else if (lh !== A.recipient && lh !== A.owner) recOk = false;
        else if (h.k === 'o') typedOk = false;
      } });
    c.push(R.check(typedOk, A.token ? 'group 输入 / 找零 / 收款 cell 无 type 或仅为 token type' : 'group 输入 / 找零 / 收款 cell 无 type script', A.token ? 'group inputs / change / payments untyped or the token type only' : 'group inputs / change / payments carry no type script', 18));
    c.push(R.check(cells <= 1, `回到本 lock 的输出 ${cells} ≤ 1`, `outputs back to this lock ${cells} ≤ 1`, 16));
    if (A.recipient) {
      c.push(R.check(recOk, '所有输出 lock ∈ {本 lock, session key, owner, recipient}', 'every output lock ∈ {this lock, session key, owner, recipient}', 13));
      c.push(R.check(keyOut <= keyIn, `key cell 输出 ${keyOut} ≤ 输入 ${keyIn}`, `key cell out ${keyOut} ≤ in ${keyIn}`, 17));
    }
    const out = spent > change ? spent - change : 0n;
    c.push(R.check(out <= A.maxPerTx, `流出 ${out} ≤ max_per_tx ${A.maxPerTx}（含手续费）`, `outflow ${out} ≤ max_per_tx ${A.maxPerTx} (fee included)`, 12));
    if (A.token) {
      c.push(R.check(tokData, 'token 输入 data ≥ 16B，token 找零 data = 16B', 'token input data ≥ 16B, token change data = 16B', 19));
      if (A.recipient) c.push(R.check(keyTokOut <= keyTokIn, 'key cell 的 token 不增加', 'key cell tokens do not grow', 17));
      const to = tokIn > tokChange ? tokIn - tokChange : 0n;
      c.push(R.check(to <= A.token.max, `token 流出 ${to} ≤ ${A.token.max}`, `token outflow ${to} ≤ ${A.token.max}`, 20));
    }
    return c;
  }
  R.register({ id: 'session_lock', kind: 'lock', name: { zh: 'Session lock（会话密钥）', en: 'Session lock (session keys)' },
    match: [{ code_hash: '0x900767d9985bf164ddf4c923fa5adcb34e410505595a6a851e76c05cde45652b', hash_type: 'data2', net: 'testnet', src: 'ckb-session-kit src/lock.ts TESTNET_DEPLOYMENT, deployment/testnet.json' },
      { code_hash: '0xab419466529ea479590d4be7b23580ce2ddc640ba902735c9ad9a22dc64c08ce', hash_type: 'data2', net: 'testnet', src: 'legacy (14 Oct 2026, before the deadline return path): ckb-session-kit src/lock.ts TESTNET_LEGACY_DEPLOYMENTS' }],
    parse, check });
})(typeof CKB !== "undefined" ? CKB : require("../../lib/ckb.js"));
