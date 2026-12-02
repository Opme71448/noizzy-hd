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

let UpscalerClass = null;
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
    if (!('gpu' in navigator)) {
      setStatus('This browser does not expose WebGPU. Try updating Chrome and Android System WebView, then reopen the site.');
      return;
    }

    // Some mobile browsers can take a while to answer adapter requests.
    const adapter = await Promise.race([
      navigator.gpu.requestAdapter(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('GPU check timed out')), 10000))
    ]);

    if (!adapter) {
      setStatus('No compatible GPU adapter was found. Try Chrome with battery saver off, or use the normal enhancement tools.');
      return;
    }

    setStatus('GPU found. Loading AI engine…');
    const module = await import('webgpu-video-upscaler');
    if (!module.Upscaler) throw new Error('AI engine package did not provide the expected Upscaler module.');

    UpscalerClass = module.Upscaler;
    upscaler = new UpscalerClass();
    supported = true;
    setStatus('GPU detected · AI engine loaded. Choose a video and start with the 3-second test.');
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
