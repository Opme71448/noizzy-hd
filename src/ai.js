import { Upscaler, checkWebGPU } from 'webgpu-video-upscaler';

const $ = (id) => document.getElementById(id);
const input = $('file');
const preview = $('aiPreview');
const full = $('aiFull');
const cancel = $('aiCancel');
const check = $('aiCheck');
const status = $('aiStatus');
const progress = $('aiProgress');
const bar = $('aiBar');
const download = $('aiDownload');
const upscaler = new Upscaler();
let controller = null;
let supported = false;

function setStatus(message) { status.textContent = message; }
function setBusy(busy) {
  preview.disabled = busy || !supported || !input.files?.[0] || !input.files[0].type.startsWith('video/');
  full.disabled = busy || !supported || !input.files?.[0] || !input.files[0].type.startsWith('video/');
  cancel.disabled = !busy;
  check.disabled = busy;
  progress.style.display = busy ? 'block' : 'none';
}
async function checkSupport() {
  setStatus('Checking your browser and GPU…');
  const backend = await checkWebGPU();
  supported = backend !== 'none';
  if (backend === 'fp16') setStatus('AI ready · WebGPU FP16 detected. This is the faster mode.');
  else if (backend === 'fp32') setStatus('AI supported · WebGPU detected, but this mode may be much slower.');
  else setStatus('AI unavailable in this browser. Try a recent Chrome browser with WebGPU support, or use the normal enhancement tools.');
  setBusy(false);
}
check.addEventListener('click', checkSupport);
input.addEventListener('change', () => {
  download.classList.add('hidden');
  if (input.files?.[0]?.type.startsWith('video/')) setStatus(supported ? 'Video ready for AI processing. Start with the 3-second test.' : 'Video selected. Check device support before starting AI.');
  else setStatus('AI video restoration works with video files, not photo files.');
  setBusy(false);
});
function showProgress(p) {
  progress.style.display = 'block';
  if (p.stage === 'model') {
    bar.style.width = (p.bytes ? ((p.loaded || 0) / p.bytes) * 100 : 0) + '%';
    setStatus('Downloading AI model and runtime for first use…');
  } else if (p.stage === 'prepare') {
    bar.style.width = '0%'; setStatus('Preparing AI on your GPU…');
  } else if (p.stage === 'frames') {
    bar.style.width = (p.total ? ((p.done || 0) / p.total) * 100 : 0) + '%';
    setStatus('AI enhancing frame ' + (p.done || 0) + ' of about ' + (p.total || '?') + (p.msPerFrame ? ' · ' + (p.msPerFrame / 1000).toFixed(2) + ' sec/frame' : ''));
  } else {
    bar.style.width = '100%'; setStatus('Finishing MP4 export…');
  }
}
async function run(seconds) {
  const file = input.files?.[0];
  if (!file || !file.type.startsWith('video/')) { setStatus('Choose a video first.'); return; }
  controller = new AbortController();
  download.classList.add('hidden');
  setBusy(true);
  setStatus('Starting AI engine…');
  const started = performance.now();
  try {
    const result = await upscaler.upscale(file, {
      output: $('aiOutput').value,
      seconds,
      modelBase: 'https://cdn.jsdelivr.net/npm/webgpu-video-upscaler@0.1.1/models/',
      wasmUrl: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort-wasm-simd-threaded.jsep.wasm',
      signal: controller.signal,
      onProgress: showProgress
    });
    const url = URL.createObjectURL(result.file);
    download.href = url;
    download.download = result.file.name || 'noizzy-ai-enhanced.mp4';
    download.textContent = 'Download AI-enhanced MP4 · ' + result.width + ' × ' + result.height;
    download.classList.remove('hidden');
    setStatus('AI complete · ' + result.frames + ' frames · ' + ((performance.now() - started) / 1000).toFixed(1) + ' seconds · ' + result.backend + '.');
    bar.style.width = '100%';
  } catch (error) {
    if (error.name === 'AbortError') setStatus('AI job cancelled.');
    else setStatus('AI could not run: ' + error.message);
  } finally {
    controller = null;
    setBusy(false);
  }
}
preview.addEventListener('click', () => run(3));
full.addEventListener('click', () => run(undefined));
cancel.addEventListener('click', () => controller?.abort());
checkSupport();
