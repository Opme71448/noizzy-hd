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

let upscaler = null;
let controller = null;
let supported = false;
let checking = false;

function setStatus(message) { status.textContent = message; }
function setBusy(busy) {
  preview.disabled = busy || !supported || !input.files?.[0] || !input.files[0].type.startsWith('video/');
  full.disabled = busy || !supported || !input.files?.[0] || !input.files[0].type.startsWith('video/');
  cancel.disabled = !busy;
  check.disabled = busy || checking;
  progress.style.display = busy ? 'block' : 'none';
}

async function checkSupport() {
  if (checking) return;
  checking = true;
  supported = false;
  setBusy(false);
  setStatus('Checking browser GPU support…');

  try {
    // Use the package's own capability check. The package is bundled by Vite
    // at build time, so the browser never has to resolve a bare npm import.
    const gpuLevel = await Promise.race([
      checkWebGPU(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('GPU check timed out')), 10000))
    ]);

    if (gpuLevel === 'none') {
      setStatus('This browser/device does not provide a compatible WebGPU adapter. Normal video enhancement is still available.');
      return;
    }

    setStatus('GPU found (' + gpuLevel.toUpperCase() + '). Preparing AI engine…');
    upscaler = new Upscaler();
    supported = true;
    setStatus('AI engine loaded. Choose a video and start with the 3-second test.');
  } catch (error) {
    const message = error?.message || 'Unknown error';
    if (message.includes('timed out')) {
      setStatus('GPU check timed out. Close other heavy apps, reload the page, and check again.');
    } else {
      setStatus('Could not initialize AI on this device: ' + message + '. Normal video enhancement is still available.');
    }
  } finally {
    checking = false;
    setBusy(false);
  }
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
  if (!upscaler) { setStatus('AI engine is not ready. Tap Check device support first.'); return; }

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
    else setStatus('AI could not run: ' + (error.message || 'Unknown error') + '.');
  } finally {
    controller = null;
    setBusy(false);
  }
}

preview.addEventListener('click', () => run(3));
full.addEventListener('click', () => run(undefined));
cancel.addEventListener('click', () => controller?.abort());
checkSupport();
