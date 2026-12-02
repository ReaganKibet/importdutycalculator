// What the page tells the server about this phone or computer (see src/server/device.ts for how it is used).
// Nothing personal: a random id kept in this browser, and a hash of how the browser draws and what screen it has.

const LOCAL_KEY = "wp_did";

function localId(): string {
  try {
    let id = localStorage.getItem(LOCAL_KEY);
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(LOCAL_KEY, id);
    }
    return id;
  } catch { return ""; }
}

function canvasSignal(): string {
  try {
    const c = document.createElement("canvas");
    c.width = 240; c.height = 60;
    const g = c.getContext("2d");
    if (!g) return "";
    g.textBaseline = "top"; g.font = "16px 'Arial'"; g.fillStyle = "#c9a35b"; g.fillRect(10, 10, 100, 30);
    g.fillStyle = "#0b0907"; g.fillText("Wilphil duty ✓ 2026", 4, 18);
    g.globalCompositeOperation = "multiply"; g.fillStyle = "rgb(0,180,200)"; g.beginPath(); g.arc(60, 30, 24, 0, Math.PI * 2); g.fill();
    return c.toDataURL();
  } catch { return ""; }
}

function webglSignal(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return [ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : "", ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "",
      gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getSupportedExtensions()?.length].join("|");
  } catch { return ""; }
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

let fp: Promise<string> | null = null;
function fingerprint(): Promise<string> {
  fp ??= (async () => {
    try {
      const n = navigator as Navigator & { deviceMemory?: number };
      const parts = [
        n.userAgent, n.language, (n.languages || []).join(","), n.platform, n.hardwareConcurrency, n.deviceMemory, n.maxTouchPoints,
        screen.width, screen.height, screen.colorDepth, devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone,
        canvasSignal(), webglSignal(),
      ];
      return await sha256(parts.join("§"));
    } catch { return ""; }
  })();
  return fp;
}

/** Headers to send with every /api/calculate request. */
export async function deviceHeaders(): Promise<Record<string, string>> {
  const h: Record<string, string> = {};
  const id = localId();
  if (id) h["x-wp-device"] = id;
  const f = await fingerprint();
  if (f) h["x-wp-fp"] = f;
  return h;
}
