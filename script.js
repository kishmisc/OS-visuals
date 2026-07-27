// Core state
let totalMemory = 1024;
let blockSize = 64;
let memoryBlocks = [];
let processes = [];
let algorithm = "First Fit";
let currentMode = "contiguous"; // contiguous | paging | segmentation

// PAGING / SEGMENTATION state
let frames = []; // physical frames for paging
let pageTable = {}; // map pid -> pages[]
let segments = []; // segmentation list {name, size, base}

/* -------------------------- UI HELPERS --------------------------- */

function el(sel){ return document.querySelector(sel); }
function els(sel){ return Array.from(document.querySelectorAll(sel)); }

/* ------------------------ MODE SWITCHING ------------------------- */

els('.mode-btn').forEach(b=>{
  b.addEventListener('click', e=>{
    const mode = b.dataset.mode;
    currentMode = mode;
    el('#modeInfo').textContent = 'Current Mode: ' + capitalize(mode);
    el('#memoryModeTag').textContent = capitalize(mode) + ' Memory';
    // show/hide relevant views
    el('#contiguousView').style.display = (mode==='contiguous') ? 'flex' : 'none';
    el('#pagingView').style.display = (mode==='paging') ? 'block' : 'none';
    el('#segView').style.display = (mode==='segmentation') ? 'block' : 'none';
    el('#pagingControls').style.display = (mode==='paging') ? 'block' : 'none';
    el('#segControls').style.display = (mode==='segmentation') ? 'block' : 'none';
  });
});

function capitalize(s){ return s.charAt(0).toUpperCase() + s.slice(1); }

/* ------------------------ INITIALIZE MEMORY ---------------------- */

function initMemory(){
  totalMemory = parseInt(el('#totalMemory').value) || 1024;
  blockSize = parseInt(el('#blockSize').value) || 64;
  algorithm = el('#algorithm').value || 'First Fit';
  memoryBlocks = [];
  processes = [];
  frames = [];
  pageTable = {};
  segments = [];

  // contiguous memory: create blocks
  for(let i=0;i<totalMemory;i+=blockSize){
    memoryBlocks.push({ start:i, size:blockSize, free:true, pid:null });
  }

  // paging: create frames of same size as blockSize
  const frameCount = Math.floor(totalMemory / blockSize);
  for(let i=0;i<frameCount;i++){
    frames.push({ index:i, pid:null, page:null });
  }

  renderMemory();
  updateStats();
}

/* ------------------------ ALLOCATION (CONTIGUOUS) ---------------- */

function allocateProcess(pid, size){
  if(!pid || !size){ alert('PID and size required'); return; }
  size = parseInt(size);
  if(currentMode === 'contiguous'){
    allocateContiguous(pid, size);
  } else if(currentMode === 'paging'){
    allocatePaging(pid, size);
  } else if(currentMode === 'segmentation'){
    allocateSegment(pid, size);
  }
}

/* CONTIGUOUS ALGORITHMS */
function allocateContiguous(pid, size){
  const required = Math.ceil(size / blockSize);
  let candidates = [];
  let count=0, start=0;
  for(let i=0;i<memoryBlocks.length;i++){
    if(memoryBlocks[i].free){ if(count===0) start=i; count++; }
    else { if(count>0) candidates.push({startIndex:start, length:count}); count=0; }
  }
  if(count>0) candidates.push({startIndex:start, length:count});

  let selected=null;
  if(algorithm==='First Fit'){ selected = candidates.find(c=> c.length>=required); }
  else if(algorithm==='Best Fit'){ let filt=candidates.filter(c=>c.length>=required); filt.sort((a,b)=>a.length-b.length); selected=filt[0]; }
  else if(algorithm==='Worst Fit'){ let filt=candidates.filter(c=>c.length>=required); filt.sort((a,b)=>b.length-a.length); selected=filt[0]; }

  if(!selected){ alert('Not enough contiguous memory (fragmentation?)'); return; }

  for(let i=selected.startIndex;i<selected.startIndex+required;i++){
    memoryBlocks[i].free=false; memoryBlocks[i].pid=pid;
  }
  processes.push({ pid, size, mode:'contiguous' });
  renderMemory(); updateStats(); renderActiveList();
}

/* ------------------------ DEALLOCATE ----------------------------- */

function deallocateProcess(pid){
  if(currentMode==='contiguous'){
    memoryBlocks.forEach(b=>{ if(b.pid===pid){ b.free=true; b.pid=null; }});
    processes = processes.filter(p=>p.pid!==pid);
  } else if(currentMode==='paging'){
    // remove from frames and pageTable
    frames.forEach(f=>{ if(f.pid===pid){ f.pid=null; f.page=null; }});
    delete pageTable[pid];
    processes = processes.filter(p=>p.pid!==pid);
  } else if(currentMode==='segmentation'){
    segments = segments.filter(s=> s.name!==pid);
  }
  renderMemory(); updateStats(); renderActiveList();
}

/* ------------------------- PAGING -------------------------------- */

function allocatePaging(pid, size){
  const pageSize = blockSize;
  const pagesNeeded = Math.ceil(size / pageSize);
  const freeFrames = frames.filter(f=>f.pid===null);
  if(freeFrames.length < pagesNeeded){ alert('Not enough free frames for paging'); return; }

  pageTable[pid] = [];
  for(let i=0;i<pagesNeeded;i++){
    const frame = frames.find(f=> f.pid===null);
    if(!frame) break;
    frame.pid = pid; frame.page = i;
    pageTable[pid].push({ page:i, frame:frame.index });
  }
  processes.push({ pid, size, mode:'paging' });
  renderMemory(); updateStats(); renderPageTable(); renderActiveList();
}

function translateLogicalAddress(logical){
  // simple parse page.offset
  if(!logical || !logical.includes('.')){ el('#translationResult').textContent='Invalid address'; return; }
  const [pageStr, offsetStr] = logical.split('.');
  const page = parseInt(pageStr), offset = parseInt(offsetStr);
  if(isNaN(page) || isNaN(offset)){ el('#translationResult').textContent='Invalid numbers'; return; }
  // find first matching pid that has this page
  for(const pid in pageTable){
    const entries = pageTable[pid];
    const e = entries.find(en=> en.page===page);
    if(e){
      const phys = e.frame * blockSize + offset;
      el('#translationResult').textContent = `PID ${pid} -> Physical Address: ${phys} KB (frame ${e.frame})`;
      return;
    }
  }
  el('#translationResult').textContent = 'Page not found in any page table';
}

/* ----------------------- SEGMENTATION ---------------------------- */

function allocateSegment(name, size){
  // simple contiguous allocation for a named segment
  const required = Math.ceil(size / blockSize);
  let candidates=[]; let count=0, start=0;
  for(let i=0;i<memoryBlocks.length;i++){
    if(memoryBlocks[i].free){ if(count===0) start=i; count++; }
    else { if(count>0) candidates.push({startIndex:start,length:count}); count=0; }
  }
  if(count>0) candidates.push({startIndex:start,length:count});
  let sel = candidates.find(c=> c.length>=required);
  if(!sel){ alert('Not enough space for segment'); return; }
  // mark as allocated with pid = segment name
  for(let i=sel.startIndex;i<sel.startIndex+required;i++){
    memoryBlocks[i].free=false; memoryBlocks[i].pid=name;
  }
  segments.push({ name, size, start: sel.startIndex * blockSize });
  renderMemory(); updateStats(); renderSegments(); renderActiveList();
}

/* wrapper for segmentation allocate with UI */
function allocateSegmentFromUI(name, size){
  if(!name || !size){ alert('Segment name and size required'); return; }
  allocateSegment(name, parseInt(size));
}

/* --------------------------- RENDERING --------------------------- */

function renderMemory(){
  // contiguous view
  const view = el('#contiguousView');
  view.innerHTML = '';
  memoryBlocks.forEach(b=>{
    const box = document.createElement('div');
    box.className = 'memory-block '+ (b.free ? 'free' : 'allocated');
    box.textContent = b.free ? b.start : (b.pid ? ('P' + b.pid) : 'USED');
    view.appendChild(box);
  });

  // paging view: frames
  const framesBox = el('#frames'); if(framesBox){ framesBox.innerHTML=''; frames.forEach(f=>{ const d=document.createElement('div'); d.className='frame'; d.textContent = f.pid ? (f.pid + ' / p' + f.page) : ('Frame '+f.index); framesBox.appendChild(d); }); }

  // page table
  renderPageTable();

  // segments
  renderSegments();
}

function renderPageTable(){
  const box = el('#pageTable');
  if(!box) return;
  box.innerHTML = '';
  for(const pid in pageTable){
    const entries = pageTable[pid];
    const pre = document.createElement('pre');
    pre.textContent = `PID ${pid} -> ` + entries.map(e=>`p${e.page}:f${e.frame}`).join(', ');
    box.appendChild(pre);
  }
}

function renderSegments(){
  const box = el('#segmentsList');
  if(!box) return;
  box.innerHTML = '';
  segments.forEach(s=>{
    const d = document.createElement('div');
    d.className='memory-block allocated';
    d.style.minWidth = '100%';
    d.textContent = `${s.name} (${s.size}KB) @ ${s.start}KB`;
    box.appendChild(d);
  });
}

/* ------------------------- STATS / UI ---------------------------- */

function updateStats(){
  const usedKB = memoryBlocks.filter(b=>!b.free).length * blockSize;
  const util = Math.round((usedKB / totalMemory) * 100);
  el('#usedMemory').textContent = usedKB;
  el('#utilPercent').textContent = util + '%';
  el('#totalMemLabel').textContent = totalMemory;
  el('#activeCount').textContent = processes.length + segments.length;
  // fragmentation: number of free segments
  let frag = 0; let prevFree=false;
  for(const b of memoryBlocks){
    if(b.free && !prevFree) frag++;
    prevFree = b.free;
  }
  el('#fragmentation').textContent = frag;
  el('#usageBar').style.width = util + '%';
  renderActiveList();
}

function renderActiveList(){
  const box = el('#activeList'); box.innerHTML='';
  processes.forEach(p=>{ const d=document.createElement('div'); d.textContent = `PID ${p.pid} — ${p.size}KB (${p.mode})`; box.appendChild(d); });
  segments.forEach(s=>{ const d=document.createElement('div'); d.textContent = `SEG ${s.name} — ${s.size}KB @ ${s.start}KB`; box.appendChild(d); });
}

/* ------------------------ UI HOOKS -------------------------------- */

el('#initBtn').addEventListener('click', initMemory);
el('#addBtn').addEventListener('click', ()=>{ allocateProcess(el('#pidInput').value.trim(), el('#sizeInput').value); });
el('#removeBtn').addEventListener('click', ()=>{ deallocateProcess(el('#pidInput').value.trim()); });

el('#translateBtn').addEventListener('click', ()=>{ translateLogicalAddress(el('#logicalAddr').value.trim()); });
el('#addSegBtn').addEventListener('click', ()=>{ allocateSegmentFromUI(el('#segName').value.trim(), el('#segSize').value); });

/* initialize on load */
initMemory();
// =========================
// GRAPH POPUP HANDLER
// =========================

// Elements
const peekBtn = document.getElementById("analyticsPeekBtn");
const graphModal = document.getElementById("analyticsModal");
const closeGraph = document.getElementById("closeAnalytics");

peekBtn.addEventListener("click", () => {
    graphModal.classList.remove("hidden");
    drawMemoryGraph();
});

closeGraph.addEventListener("click", () => {
    graphModal.classList.add("hidden");
});


// Close modal when clicking outside the box
graphModal.addEventListener("click", (e) => {
    if (e.target === graphModal) {
        graphModal.classList.add("hidden");
    }
});

// =========================
// MEMORY GRAPH (Chart.js)
// =========================
let memoryChart;  // global reference

function drawMemoryGraph() {

    const ctx = document.getElementById("memoryChart");

    // Destroy old chart to avoid duplicates
    if (memoryChart) {
        memoryChart.destroy();
    }

    // Demo values — you can replace with real memory stats
    const usedMemory = parseInt(document.getElementById("usedMemory").textContent);
    const totalMemory = parseInt(document.getElementById("totalMemLabel").textContent);
    const freeMemory = totalMemory - usedMemory;

    memoryChart = new Chart(ctx, {
        type: "pie",
        data: {
            labels: ["Used Memory", "Free Memory"],
            datasets: [{
                data: [usedMemory, freeMemory],
                backgroundColor: ["#6a5af9", "#ff7ae0"],
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: "bottom" }
            }
        }
    });
}
