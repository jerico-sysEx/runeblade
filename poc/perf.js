// ?perf overlay: fps, frame ms, draw calls, triangles, textures, geometries (renderer.info across all passes).
export function createPerf(renderer, host, show) {
  renderer.info.autoReset = false;   // count every pass of the composer in one frame
  const el = show ? Object.assign(document.createElement('div'), { id: 'perf' }) : null;
  if (el) host.appendChild(el);
  let last = performance.now(), acc = 0, frames = 0, cpuAcc = 0, shown = 0, cpuStart = 0;
  const snap = { fps: 0, frameMs: 0, cpuMs: 0, calls: 0, triangles: 0, textures: 0, geometries: 0 };
  // Rolling samples for the test driver.
  const samples = [];

  return {
    snap, samples,
    begin() { cpuStart = performance.now(); renderer.info.reset(); },
    end() {
      const now = performance.now();
      const cpu = now - cpuStart;
      const dtMs = now - last; last = now;
      acc += dtMs; cpuAcc += cpu; frames++;
      const r = renderer.info.render, m = renderer.info.memory;
      snap.calls = r.calls; snap.triangles = r.triangles; snap.textures = m.textures; snap.geometries = m.geometries;
      samples.push({ ms: dtMs, cpu, calls: r.calls, tris: r.triangles });
      if (samples.length > 240) samples.shift();
      if (acc >= 500) {
        snap.fps = (frames * 1000) / acc; snap.frameMs = acc / frames; snap.cpuMs = cpuAcc / frames;
        acc = 0; frames = 0; cpuAcc = 0;
        if (el && now - shown > 250) {
          shown = now;
          el.textContent = `${snap.fps.toFixed(0)} fps  ${snap.frameMs.toFixed(1)} ms (cpu ${snap.cpuMs.toFixed(1)})\n` +
            `calls ${snap.calls}  tris ${(snap.triangles / 1000).toFixed(1)}k\n` +
            `tex ${snap.textures}  geo ${snap.geometries}`;
        }
      }
    },
  };
}
