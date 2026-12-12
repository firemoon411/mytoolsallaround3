/**
 * 文件处理 → PDF 拆分
 * 选择在哪几页后面拆开，把一个 PDF 拆成多个 PDF。
 * 页面缩略图用 pdf.js（vendor/pdfjs/）渲染，拆分用 pdf-lib（vendor/pdf-lib/）直接复制页面，
 * 文字、图片、链接保持原样（不是转成图片）。打包下载用 JSZip（vendor/docx/jszip.min.js）。
 * 全程在浏览器本地处理，文件不会上传。
 */
(function () {
  const PDFJS = 'vendor/pdfjs/';
  const abs = p => new URL(p, location.href).href;

  // ---------- 加载运行库 ----------
  let pdfjsPromise = null;
  function loadPdfjs() {
    if (!pdfjsPromise) {
      pdfjsPromise = import(abs(PDFJS + 'pdf.min.mjs')).then(lib => {
        lib.GlobalWorkerOptions.workerSrc = abs(PDFJS + 'pdf.worker.min.mjs');
        return lib;
      }).catch(() => { pdfjsPromise = null; throw new Error('运行库加载失败，请检查网络后重试'); });
    }
    return pdfjsPromise;
  }
  const loadedScripts = {};
  function loadScript(src) {
    if (!loadedScripts[src]) {
      loadedScripts[src] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => { delete loadedScripts[src]; reject(new Error('运行库加载失败，请检查网络后重试')); };
        document.head.appendChild(s);
      });
    }
    return loadedScripts[src];
  }
  const loadPdfLib = () => loadScript('vendor/pdf-lib/pdf-lib.min.js');
  const loadZip = () => loadScript('vendor/docx/jszip.min.js');

  const nextFrame = () => new Promise(r => setTimeout(r, 0));

  /** "3, 7, 10-12" 这类文字 → 页码集合（只保留 1..max） */
  function parseNumbers(text, max) {
    const out = new Set();
    for (const part of text.split(/[,，、;；\s]+/)) {
      if (!part) continue;
      const m = part.match(/^(\d+)(?:[-~～—](\d+))?$/);
      if (!m) return null;
      let a = +m[1], b = m[2] ? +m[2] : a;
      if (a > b) [a, b] = [b, a];
      for (let i = a; i <= b; i++) if (i >= 1 && i <= max) out.add(i);
    }
    return out;
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- 界面 ----------
  function render(container) {
    container.innerHTML = `
      <div class="crop-tool psp-tool">
        <label class="crop-drop" id="pspDrop">
          <input type="file" accept=".pdf,application/pdf" id="pspFile" hidden>
          <div class="crop-drop-icon">✂️</div>
          <div><strong>点击选择 PDF 文件</strong>，或把文件拖到这里</div>
          <div class="crop-hint">选择在哪几页后面拆开，拆成多个 PDF · 在你的浏览器里本地处理，文件不会上传</div>
        </label>

        <div id="pspWork" hidden>
          <div class="crop-toolbar">
            <span class="psp-name" id="pspName"></span>
            <span class="crop-pane-meta" id="pspInfo"></span>
            <button type="button" class="crop-btn psp-right" id="pspChange">换一个文件</button>
          </div>

          <div class="psp-status" id="pspStatus" hidden></div>

          <div class="psp-panel" id="pspControls" hidden>
            <div class="psp-row">
              <strong>拆分位置</strong>
              <span class="crop-hint psp-inline-hint">点两页之间的 ✂ 就会在那里拆开，再点一次取消</span>
            </div>
            <div class="psp-row">
              <label class="crop-label">在这些页后面拆开
                <input type="text" id="pspCuts" class="psp-input" placeholder="例如 3, 7, 10">
              </label>
              <button type="button" class="crop-btn" id="pspApplyCuts">应用</button>
              <span class="psp-sep"></span>
              <label class="crop-label">每
                <input type="number" id="pspEvery" class="psp-num" min="1" value="1"> 页一份
              </label>
              <button type="button" class="crop-btn" id="pspApplyEvery">应用</button>
              <span class="psp-sep"></span>
              <button type="button" class="crop-btn" id="pspClear">清除所有拆分</button>
            </div>
            <div class="psp-msg" id="pspMsg"></div>
          </div>

          <div class="psp-grid" id="pspGrid"></div>

          <div class="psp-panel" id="pspResult" hidden>
            <div class="psp-row">
              <strong id="pspSegTitle">拆分结果</strong>
              <span class="psp-right"></span>
              <button type="button" class="crop-btn" id="pspDownSel">下载勾选的（逐个）</button>
              <button type="button" class="crop-btn primary" id="pspZip">打包下载 ZIP</button>
            </div>
            <ul class="psp-segs" id="pspSegs"></ul>
          </div>
        </div>
      </div>`;

    const $ = id => container.querySelector('#' + id);
    const drop = $('pspDrop'), fileInput = $('pspFile'), work = $('pspWork');
    const grid = $('pspGrid'), statusBox = $('pspStatus'), msg = $('pspMsg');
    const segList = $('pspSegs');

    let fileName = 'document';
    let fileData = null;        // 原 PDF 字节
    let numPages = 0;
    let cuts = new Set();       // 在第 i 页后面拆开（1 ≤ i < numPages）
    let unchecked = new Set();  // 不下载的分段（用起始页标识）
    let pdfTask = null;         // pdf.js 文档（缩略图用）
    let srcDoc = null;          // pdf-lib 文档（拆分用）
    let observer = null;
    let job = 0;
    let busy = false;

    function setStatus(text, isError) {
      statusBox.hidden = text == null;
      statusBox.classList.toggle('error', !!isError);
      if (text != null) statusBox.textContent = text;
    }

    function segments() {
      const segs = [];
      let start = 1;
      for (let i = 1; i <= numPages; i++) {
        if (i === numPages || cuts.has(i)) { segs.push({ from: start, to: i }); start = i + 1; }
      }
      return segs;
    }
    const segName = (s, idx, total) => {
      const pad = String(idx + 1).padStart(String(total).length, '0');
      return `${fileName}_${pad}_p${s.from === s.to ? s.from : s.from + '-' + s.to}.pdf`;
    };

    // 根据 cuts 刷新：缩略图分段配色、剪刀状态、文本框、结果列表
    function refresh() {
      const segs = segments();
      const segOf = new Array(numPages + 1);
      segs.forEach((s, k) => { for (let p = s.from; p <= s.to; p++) segOf[p] = k; });
      grid.querySelectorAll('.psp-page').forEach(card => {
        const p = +card.dataset.page;
        const k = segOf[p];
        card.dataset.seg = k % 6;
        card.querySelector('.psp-seg-tag').textContent = segs[k].from === p ? `第 ${k + 1} 份` : '';
        card.querySelector('.psp-seg-tag').hidden = segs[k].from !== p;
      });
      grid.querySelectorAll('.psp-cut').forEach(btn => {
        const on = cuts.has(+btn.dataset.after);
        btn.classList.toggle('on', on);
        btn.title = on ? `取消在第 ${btn.dataset.after} 页后拆开` : `在第 ${btn.dataset.after} 页后拆开`;
      });
      $('pspCuts').value = [...cuts].sort((a, b) => a - b).join(', ');

      // 结果列表
      const valid = new Set(segs.map(s => s.from));
      unchecked = new Set([...unchecked].filter(f => valid.has(f)));
      $('pspSegTitle').textContent = segs.length > 1 ? `拆分结果：共 ${segs.length} 份` : '还没有设置拆分位置（现在是 1 份，就是原文件）';
      segList.innerHTML = '';
      segs.forEach((s, k) => {
        const li = document.createElement('li');
        li.className = 'psp-seg';
        li.dataset.seg = k % 6;
        const n = s.to - s.from + 1;
        li.innerHTML = `
          <label><input type="checkbox" ${unchecked.has(s.from) ? '' : 'checked'}>
            <span class="psp-dot"></span>
            <strong>第 ${k + 1} 份</strong>
            <span>${s.from === s.to ? `第 ${s.from} 页` : `第 ${s.from}–${s.to} 页`}（${n} 页）</span>
          </label>
          <span class="psp-seg-file"></span>
          <button type="button" class="crop-btn">下载</button>`;
        li.querySelector('.psp-seg-file').textContent = segName(s, k, segs.length);
        li.querySelector('input').addEventListener('change', e => {
          if (e.target.checked) unchecked.delete(s.from); else unchecked.add(s.from);
          updateButtons();
        });
        li.querySelector('button').addEventListener('click', () => downloadSegs([k]));
        segList.appendChild(li);
      });
      updateButtons();
    }
    function updateButtons() {
      const segs = segments();
      const any = segs.some(s => !unchecked.has(s.from));
      $('pspDownSel').disabled = busy || !any;
      $('pspZip').disabled = busy || !any;
      segList.querySelectorAll('button').forEach(b => { b.disabled = busy; });
    }

    // ---------- 生成拆分后的 PDF ----------
    async function getSrcDoc() {
      if (!srcDoc) {
        await loadPdfLib();
        try {
          srcDoc = await PDFLib.PDFDocument.load(fileData, { ignoreEncryption: true, updateMetadata: false });
        } catch (e) {
          console.error(e);
          throw new Error('这个 PDF 无法拆分（可能已损坏或格式特殊）');
        }
        if (srcDoc.isEncrypted) {
          srcDoc = null;
          throw new Error('这个 PDF 设置了加密保护（权限密码），暂时不能拆分。请先用其他软件解除保护后再试');
        }
      }
      return srcDoc;
    }
    async function buildSeg(s) {
      const src = await getSrcDoc();
      const out = await PDFLib.PDFDocument.create();
      const idx = [];
      for (let p = s.from; p <= s.to; p++) idx.push(p - 1);
      const pages = await out.copyPages(src, idx);
      pages.forEach(pg => out.addPage(pg));
      const title = src.getTitle && src.getTitle();
      if (title) out.setTitle(title);
      return new Blob([await out.save()], { type: 'application/pdf' });
    }

    async function withBusy(fn) {
      if (busy) return;
      busy = true; updateButtons();
      try { await fn(); setStatus(null); }
      catch (e) { console.error(e); setStatus(`拆分失败：${e.message || e}`, true); }
      finally { busy = false; updateButtons(); }
    }
    const selected = () => segments().map((s, k) => k).filter(k => !unchecked.has(segments()[k].from));

    function downloadSegs(list) {
      return withBusy(async () => {
        const segs = segments();
        for (let i = 0; i < list.length; i++) {
          const k = list[i];
          setStatus(`正在生成第 ${k + 1} 份…`);
          await nextFrame();
          const blob = await buildSeg(segs[k]);
          download(blob, segName(segs[k], k, segs.length));
          if (i < list.length - 1) await new Promise(r => setTimeout(r, 400)); // 浏览器连续下载需要一点间隔
        }
      });
    }

    $('pspDownSel').addEventListener('click', () => downloadSegs(selected()));
    $('pspZip').addEventListener('click', () => withBusy(async () => {
      const segs = segments(), list = selected();
      await loadZip();
      const zip = new JSZip();
      for (let i = 0; i < list.length; i++) {
        const k = list[i];
        setStatus(`正在生成第 ${i + 1} / ${list.length} 份…`);
        await nextFrame();
        zip.file(segName(segs[k], k, segs.length), await buildSeg(segs[k]));
      }
      setStatus('正在打包 ZIP…');
      // PDF 本身已压缩，ZIP 用 STORE 不再压缩，速度快
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      download(blob, `${fileName}_split.zip`);
    }));

    // ---------- 拆分位置的快捷设置 ----------
    function showMsg(text, isError) {
      msg.textContent = text || '';
      msg.classList.toggle('error', !!isError);
    }
    $('pspApplyCuts').addEventListener('click', () => {
      const set = parseNumbers($('pspCuts').value, numPages - 1);
      if (!set) { showMsg('格式不对：请输入页码，用逗号隔开，例如 3, 7, 10', true); return; }
      cuts = set;
      showMsg(cuts.size ? `已设置：在第 ${[...cuts].sort((a, b) => a - b).join('、')} 页后面拆开` : '');
      refresh();
    });
    $('pspCuts').addEventListener('keydown', e => { if (e.key === 'Enter') $('pspApplyCuts').click(); });
    $('pspApplyEvery').addEventListener('click', () => {
      const n = Math.max(1, Math.floor(+$('pspEvery').value || 1));
      $('pspEvery').value = n;
      cuts = new Set();
      for (let i = n; i < numPages; i += n) cuts.add(i);
      showMsg(`已设置：每 ${n} 页一份，共 ${cuts.size + 1} 份`);
      refresh();
    });
    $('pspClear').addEventListener('click', () => { cuts = new Set(); showMsg(''); refresh(); });

    // ---------- 缩略图 ----------
    function buildGrid() {
      grid.innerHTML = '';
      for (let p = 1; p <= numPages; p++) {
        const cell = document.createElement('div');
        cell.className = 'psp-cell';
        cell.innerHTML = `
          <div class="psp-page" data-page="${p}">
            <span class="psp-seg-tag" hidden></span>
            <div class="psp-thumb"><span class="psp-loading">…</span></div>
            <div class="psp-pno">${p}</div>
          </div>
          ${p < numPages ? `<button type="button" class="psp-cut" data-after="${p}"><span>✂</span></button>` : ''}`;
        grid.appendChild(cell);
      }
      grid.querySelectorAll('.psp-cut').forEach(btn => btn.addEventListener('click', () => {
        const a = +btn.dataset.after;
        if (cuts.has(a)) cuts.delete(a); else cuts.add(a);
        showMsg('');
        refresh();
      }));
    }

    // 只渲染滚动到附近的页面，大文件也不卡
    function startThumbs(pdf, my) {
      const queue = [];
      let running = false;
      async function pump() {
        if (running) return;
        running = true;
        while (queue.length && my === job) {
          const card = queue.shift();
          const p = +card.dataset.page;
          try {
            const page = await pdf.getPage(p);
            const vp1 = page.getViewport({ scale: 1 });
            const scale = Math.min(320 / vp1.width, 440 / vp1.height);
            const vp = page.getViewport({ scale });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
            page.cleanup();
            if (my !== job) break;
            const box = card.querySelector('.psp-thumb');
            box.innerHTML = '';
            box.appendChild(canvas);
          } catch (e) {
            console.warn('缩略图失败', p, e);
            card.querySelector('.psp-thumb').innerHTML = '<span class="psp-loading">无法预览</span>';
          }
        }
        running = false;
      }
      observer = new IntersectionObserver(entries => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          observer.unobserve(en.target);
          queue.push(en.target);
        }
        queue.sort((a, b) => a.dataset.page - b.dataset.page);
        pump();
      }, { rootMargin: '600px 0px' });
      grid.querySelectorAll('.psp-page').forEach(c => observer.observe(c));
    }

    function cleanup() {
      if (observer) { observer.disconnect(); observer = null; }
      if (pdfTask) { pdfTask.destroy(); pdfTask = null; }
      srcDoc = null;
    }

    async function loadFile(file) {
      if (!file) return;
      if (!/\.pdf$/i.test(file.name || '') && file.type !== 'application/pdf') { alert('请选择 PDF 文件（.pdf）'); return; }
      const my = ++job;
      cleanup();
      fileName = (file.name || 'document').replace(/\.[^.]+$/, '') || 'document';
      cuts = new Set(); unchecked = new Set(); numPages = 0;
      drop.hidden = true; work.hidden = false;
      $('pspName').textContent = file.name;
      $('pspInfo').textContent = '';
      $('pspControls').hidden = true; $('pspResult').hidden = true;
      grid.innerHTML = ''; showMsg('');
      setStatus('正在读取 PDF…');
      try {
        fileData = new Uint8Array(await file.arrayBuffer());
        const lib = await loadPdfjs();
        if (my !== job) return;
        let password;
        pdfTask = lib.getDocument({
          data: fileData.slice(0),
          cMapUrl: abs(PDFJS + 'cmaps/'),
          cMapPacked: true,
          standardFontDataUrl: abs(PDFJS + 'standard_fonts/'),
          wasmUrl: abs(PDFJS + 'wasm/'),
          iccUrl: abs(PDFJS + 'iccs/'),
          isEvalSupported: false,
          enableXfa: false
        });
        pdfTask.onPassword = (update, reason) => {
          const p = prompt(reason === lib.PasswordResponses.INCORRECT_PASSWORD ? '密码不对，请重新输入 PDF 的打开密码：' : '这个 PDF 有打开密码，请输入：');
          if (p == null) { pdfTask.destroy(); return; }
          password = p;
          update(p);
        };
        const pdf = await pdfTask.promise;
        if (my !== job) return;
        if (password) {
          setStatus('这个 PDF 有打开密码，暂时不能拆分。请先用其他软件去掉密码后再试。', true);
          return;
        }
        numPages = pdf.numPages;
        $('pspInfo').textContent = `共 ${numPages} 页`;
        if (numPages < 2) { setStatus('这个 PDF 只有 1 页，不需要拆分。', true); return; }
        setStatus(null);
        $('pspEvery').max = numPages - 1;
        $('pspControls').hidden = false; $('pspResult').hidden = false;
        buildGrid();
        refresh();
        startThumbs(pdf, my);
        loadPdfLib().catch(() => {}); // 提前加载拆分用的库
      } catch (err) {
        if (my !== job) return;
        console.error(err);
        const m = err && err.name === 'PasswordException' ? '没有输入正确的打开密码'
          : err && err.name === 'InvalidPDFException' ? '文件不是有效的 PDF，或者已经损坏' : (err.message || err);
        setStatus(`读取失败：${m}。可以点「换一个文件」重试。`, true);
      }
    }

    fileInput.addEventListener('change', () => loadFile(fileInput.files[0]));
    ['dragenter', 'dragover'].forEach(ev => container.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => container.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    container.addEventListener('drop', e => loadFile(e.dataTransfer.files[0]));
    $('pspChange').addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
  }

  MODULES.find(m => m.id === 'file').tools.push({
    id: 'pdf-split',
    name: 'PDF 拆分',
    desc: '选择在哪几页后面拆开，把一个 PDF 拆成多个 PDF，可逐个下载或打包 ZIP',
    render
  });
})();
