// ============================================================================
//  src/fx/webgpuCheck.js — Lightweight, Read-Only WebGPU / TSL Readiness Probe
//  Owner: @plaza (V7 #221)
//
//  Safely inspects navigator.gpu & Three.js r188 WebGL2/WebGPU capabilities
//  and publishes telemetry on ctx.webgpuStatus + window.__webgpuStatus without
//  ever altering or slowing down the 60 fps WebGL2 production renderer.
// ============================================================================
import * as THREE from 'three';

let _cachedStatus = null;

/**
 * Synchronously inspects WebGL2 renderer capabilities & navigator.gpu presence,
 * then opportunistically probes navigator.gpu.requestAdapter() in the background
 * (strictly try/catch guarded — zero console warnings, zero main-thread stalls).
 */
export function probeWebGPUReadiness(ctx = null) {
  if (_cachedStatus) {
    if (ctx) ctx.webgpuStatus = _cachedStatus;
    return _cachedStatus;
  }

  const renderer = ctx?.renderer || null;
  const caps = renderer?.capabilities || null;
  const hasNavigatorGpu = typeof navigator !== 'undefined' && typeof navigator.gpu !== 'undefined';

  const status = {
    activeBackend: caps?.isWebGL2 ? 'webgl2' : 'webgl',
    threeRevision: THREE.REVISION || 'unknown',
    webgpuApiPresent: hasNavigatorGpu,
    webgpuAdapterReady: false,
    webgpuAdapterName: null,
    webgpuProbeState: hasNavigatorGpu ? 'pending' : 'unavailable',
    tslSupportedInThree: Number(THREE.REVISION) >= 168,
    webgl2Capabilities: caps ? {
      isWebGL2: Boolean(caps.isWebGL2),
      maxTextureSize: caps.maxTextureSize ?? 0,
      max3DTextureSize: caps.max3DTextureSize ?? 0,
      floatFragmentTextures: Boolean(caps.floatFragmentTextures),
      logarithmicDepthBuffer: Boolean(caps.logarithmicDepthBuffer),
    } : null,
  };

  _cachedStatus = status;
  if (ctx) ctx.webgpuStatus = status;
  if (typeof window !== 'undefined') {
    window.__webgpuStatus = status;
  }

  // Non-blocking background adapter check (never throws, never stalls frame 0)
  if (hasNavigatorGpu && typeof navigator.gpu.requestAdapter === 'function') {
    Promise.resolve()
      .then(() => navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))
      .then((adapter) => {
        if (!adapter) {
          status.webgpuProbeState = 'no-adapter';
          return;
        }
        status.webgpuAdapterReady = true;
        status.webgpuProbeState = 'ready';
        const info = adapter.info || null;
        if (info) {
          status.webgpuAdapterName =
            [info.vendor, info.architecture, info.description].filter(Boolean).join(' ').trim() || 'WebGPU Adapter';
        }
      })
      .catch(() => {
        status.webgpuProbeState = 'error';
      });
  }

  return status;
}
