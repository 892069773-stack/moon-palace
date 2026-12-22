// ============================================================================
//  src/systems/gameplay.js — Story, First-Person & Camera Arbitration Hub
//  Owner: @story
//
//  Integrates:
//    (a) Moonlight exposure raycast — api.isMoonlit(pos)
//    (b) V2 First-Person Pilgrim Mode (Act I 晦城 opening + full 4-zone walk)
//    (c) Diegetic 3D World Interactions & Resonance Beacons (interactions.js)
//    (d) 《一样的月光》4-Act Literary Narrative, Dialogues & 3 Endings (narrative.js)
//    (e) Tang Ink-Wash Immersion UI + Opening Gate (immersion.js, bypassed on ?shot/?view)
//    (f) Dynamic Blood Moon Eclipse (60s timed window in story climb, unlimited in free-cam)
//    (g) Single-slot camera arbiter preventing Pilgrim / Cinematic / Gate races
//  100% backward-compatible with V5.2 ?shot, ?view=, P/E/T/M/H & gameplay API!
// ============================================================================
import * as THREE from 'three';
import { createExposureSystem } from './exposure.js';
import { createPilgrimController } from './pilgrim.js';
import { createTourController } from './tour.js';
import { createEclipseController } from './eclipse.js';
import { createInteractions } from './interactions.js';
import { createNarrative } from './narrative.js';
import { createHUD } from '../ui/hud.js';
import { createImmersionUI } from '../ui/immersion.js';
import { OPENING } from './narrativeData.js';

const STORY_ECLIPSE_DURATION = 60.0;
const STORY_ECLIPSE_COOLDOWN = 10.0;

export async function build(ctx) {
  const group = new THREE.Group();
  group.name = 'gameplay';

  const isShot = ctx.params.has('shot');
  const hasExplicitView = ctx.params.has('view');
  const initialMode = ctx.params.get('mode');
  const shouldOpenGate = !isShot && !hasExplicitView && !initialMode;

  const exposureSys = createExposureSystem(ctx);

  let pilgrim = null;
  let tour = null;
  let eclipse = null;
  let interactions = null;
  let narrative = null;
  let immersionUI = null;

  // Unified gameplay timers (paused cleanly during narrative reading/dialogue!)
  let storyEclipseRemaining = 0;
  let storyEclipseCooldown = 0;
  let sanctuaryWardRemaining = 0;
  let simTime = 0;
  let gatePreviewActive = shouldOpenGate;
  let narrativePaused = false;
  let savedReturnPose = null;

  const hud = createHUD(ctx, {
    onTogglePilgrim() {
      togglePilgrimSmart();
    },
    onToggleTour() {
      tour?.toggle();
    },
    onToggleEclipse() {
      toggleEclipseSmart();
    },
    onRestartPilgrim() {
      sanctuaryWardRemaining = 0;
      storyEclipseRemaining = 0;
      narrative?.resetAll?.();
      interactions?.abortCinematicImmediate?.();
      pilgrim?.enter({ spawnMode: 'gate', restart: true });
      immersionUI?.setMode?.('pilgrim');
      syncCameraDriverSlot();
    },
    onExitPilgrim() {
      exitToFreeCamera({ restorePreviousView: true, resetToHero: false });
    },
    onSelectView(name) {
      gatePreviewActive = false;
      sanctuaryWardRemaining = 0;
      narrative?.finishReading?.();
      interactions?.abortCinematicImmediate?.();
      if (pilgrim?.isActive) pilgrim.exit(false);
      if (tour?.isActive) tour.stop();
      immersionUI?.setMode?.('free');
      syncCameraDriverSlot();
      ctx.setView(name);
    },
  });

  // Mount Tang Ink-Wash First-Person Immersion UI (strictly returns null under ?shot or ?view=)
  immersionUI = createImmersionUI(ctx, {
    onEnter(choice) {
      ctx.registry.audio?.unlock?.();
      gatePreviewActive = false;
      if (choice === 'pilgrim') {
        enterStoryPilgrim(true, true);
      } else {
        exitToFreeCamera({ restorePreviousView: false, resetToHero: true });
      }
    },
    onInteract() {
      narrative?.advanceOrInteract?.();
    },
    onChoose(idx) {
      narrative?.choose?.(idx);
    },
    onRequestJournal() {
      if (!narrative || !immersionUI) return;
      const data = narrative.getJournalData();
      immersionUI.openJournal(data.goal, data.nodes, data.totalCount);
    },
    onJournal(open) {
      pilgrim?.setInputSuppressed?.(open || Boolean(narrative?.isReading));
    },
    onToggleCamera() {
      if (pilgrim?.isActive) {
        exitToFreeCamera({ restorePreviousView: false, resetToHero: false });
      } else {
        gatePreviewActive = false;
        enterStoryPilgrim(false);
      }
    },
    onEndingReplay() {
      narrative?.resetAll?.();
      enterStoryPilgrim(true, true);
    },
    onEndingFree() {
      narrative?.resetAll?.();
      exitToFreeCamera({ restorePreviousView: false, resetToHero: true });
    },
  });

  eclipse = createEclipseController(ctx, hud);
  group.add(eclipse.group);

  tour = createTourController(ctx, hud, {
    onBeforeStart() {
      gatePreviewActive = false;
      sanctuaryWardRemaining = 0;
      narrative?.finishReading?.();
      interactions?.abortCinematicImmediate?.();
      if (pilgrim?.isActive) pilgrim.exit(false);
      immersionUI?.setMode?.('free');
      syncCameraDriverSlot();
    },
  });

  interactions = createInteractions(ctx, {
    getPlayer: () => pilgrim?.getInteractionState?.() ?? null,
    onFocusChange(anchor) {
      if (!immersionUI || narrative?.isReading) return;
      immersionUI.setFocus(anchor ? anchor.promptVerb : '');
    },
    onInteract(anchor) {
      narrative?.interactWithAnchor?.(anchor);
    },
    onCinematicChange(active) {
      pilgrim?.setInputSuppressed?.(active || Boolean(narrative?.isReading) || Boolean(immersionUI?.journalOpen));
    },
  });
  group.add(interactions.group);

  pilgrim = createPilgrimController(ctx, exposureSys, hud, {
    onBeforeEnter() {
      gatePreviewActive = false;
      if (tour?.isActive) tour.stop();
    },
    isEclipseTotality() {
      return Boolean(eclipse?.isTotality) || narrativePaused;
    },
    getSanctuaryRemaining() {
      return sanctuaryWardRemaining;
    },
    onZoneChange(zTag) {
      narrative?.onZoneChange?.(zTag);
    },
    onPetrified(count) {
      narrative?.finishReading?.();
      interactions?.abortCinematicImmediate?.();
      if (count === 1 && immersionUI) {
        // After first stone self is created, subtly hint the Blood Moon Eclipse path
        immersionUI.setWardText('寒石已成 · 重登月阶时，可于月漏处或按 E 候血月蚀');
      }
    },
  });
  group.add(pilgrim.group);

  narrative = createNarrative(ctx, immersionUI, interactions, {
    setNarrativePause(paused) {
      narrativePaused = Boolean(paused);
      pilgrim?.setInputSuppressed?.(narrativePaused || Boolean(immersionUI?.journalOpen));
    },
    startCameraFocus(spec) {
      savedReturnPose = pilgrim?.getCameraReturnPose?.() || null;
      interactions.startCinematic(spec);
    },
    endCameraFocus() {
      if (!interactions.isCinematic) return;
      const ret = savedReturnPose || pilgrim?.getCameraReturnPose?.();
      interactions.endCinematic(ret?.pos, ret?.quat, ret?.fov ?? 66);
    },
    activateSanctuary(sanctuaryId) {
      interactions.kindleSanctuary(sanctuaryId, simTime, 20.0);
      pilgrim?.reduceExposure?.(24.0);
      sanctuaryWardRemaining = 20.0;
      ctx.registry.audio?.playStoryCue?.('sanctuary');
    },
    setEclipseImmediate(on) {
      if (on && pilgrim?.isActive && immersionUI?.mode === 'pilgrim') {
        storyEclipseRemaining = STORY_ECLIPSE_DURATION;
      } else if (!on) {
        storyEclipseRemaining = 0;
      }
      eclipse?.setEclipse?.(on ? 1 : 0, false);
    },
    teleportForEnding(x, z, yaw, pitch) {
      interactions.abortCinematicImmediate();
      pilgrim?.setPosition?.(x, z, yaw, pitch);
      pilgrim?.setInputSuppressed?.(true);
    },
  });

  // --------------------------------------------------------------------------
  // Single-Slot Camera Driver Arbiter (prevents Pilgrim/Cinematic/Gate races!)
  // --------------------------------------------------------------------------
  const gateEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  function updateGatePreview(dt, t) {
    // Live-rendered 晦城 lantern street breathing gently behind the ink masthead
    const [fx, fy, fz] = OPENING.feet;
    const driftX = Math.sin(t * 0.24) * 0.14;
    const driftY = Math.sin(t * 0.42) * 0.04;
    ctx.camera.position.set(fx + driftX, fy + OPENING.eyeHeight + driftY, fz);
    gateEuler.set(
      OPENING.initialPitch + Math.sin(t * 0.18) * 0.015,
      OPENING.yaw + Math.sin(t * 0.14) * 0.035,
      0,
      'YXZ'
    );
    ctx.camera.quaternion.setFromEuler(gateEuler);
    if (Math.abs(ctx.camera.fov - OPENING.fov) > 0.1) {
      ctx.camera.fov = OPENING.fov;
      ctx.camera.updateProjectionMatrix();
    }
  }

  const masterCameraDriver = {
    update(dt, t) {
      if (interactions.isCinematic) {
        interactions.updateCinematicCamera(dt, t);
      } else if (pilgrim.isActive) {
        pilgrim.updateCamera(dt, t);
      } else if (gatePreviewActive) {
        updateGatePreview(dt, t);
      }
    },
  };

  function syncCameraDriverSlot() {
    if (gatePreviewActive || pilgrim.isActive || interactions.isCinematic) {
      ctx.controls.enabled = false;
      ctx.cameraDriver = masterCameraDriver;
    } else if (ctx.cameraDriver === masterCameraDriver) {
      ctx.cameraDriver = null;
      ctx.controls.enabled = true;
    }
  }

  function enterStoryPilgrim(fromStreetOpening = false, lockMouse = false) {
    gatePreviewActive = false;
    sanctuaryWardRemaining = 0;
    if (eclipse?.target === 1 && storyEclipseRemaining <= 0) {
      storyEclipseRemaining = STORY_ECLIPSE_DURATION;
    }
    interactions.abortCinematicImmediate();
    pilgrim.enter({ spawnMode: fromStreetOpening ? 'street' : 'gate' });
    immersionUI?.setMode?.('pilgrim');
    syncCameraDriverSlot();
    if (lockMouse) {
      pilgrim.requestLookLock?.();
    }
    if (fromStreetOpening) {
      narrative.startOpening();
    }
  }

  function exitToFreeCamera({ restorePreviousView = true, resetToHero = false } = {}) {
    gatePreviewActive = false;
    sanctuaryWardRemaining = 0;
    storyEclipseRemaining = 0;
    narrative?.finishReading?.();
    interactions?.abortCinematicImmediate?.();
    if (pilgrim?.isActive) {
      pilgrim.exit(restorePreviousView);
    }
    immersionUI?.setMode?.('free');
    syncCameraDriverSlot();
    if (resetToHero) {
      ctx.setView('hero');
    }
  }

  function togglePilgrimSmart() {
    if (gatePreviewActive) {
      enterStoryPilgrim(true);
      return;
    }
    if (pilgrim.isActive) {
      exitToFreeCamera({ restorePreviousView: true, resetToHero: false });
    } else {
      sanctuaryWardRemaining = 0;
      if (eclipse?.target === 1 && storyEclipseRemaining <= 0) {
        storyEclipseRemaining = STORY_ECLIPSE_DURATION;
      }
      pilgrim.enter({ spawnMode: 'gate' });
      immersionUI?.setMode?.('pilgrim');
      syncCameraDriverSlot();
    }
  }

  function toggleEclipseSmart() {
    // In immersive story Pilgrim mode on stairs/city: timed 60s Blood Moon window with 10s cooldown
    const inStoryPilgrim = pilgrim.isActive && Boolean(immersionUI) && immersionUI.mode === 'pilgrim';
    if (inStoryPilgrim && !eclipse.target) {
      if (storyEclipseCooldown > 0) {
        narrative?.showWhisper?.('', `天象未合，尚需片刻（${Math.ceil(storyEclipseCooldown)}s）`, 2.4);
        return;
      }
      storyEclipseRemaining = STORY_ECLIPSE_DURATION;
      eclipse.setEclipse(1, false);
      return;
    }
    if (inStoryPilgrim && eclipse.target) {
      storyEclipseRemaining = 0;
      storyEclipseCooldown = STORY_ECLIPSE_COOLDOWN;
      eclipse.setEclipse(0, false);
      return;
    }
    // Free camera / gallery / ?view= / ?shot: unlimited instant toggle preserved!
    eclipse.toggle();
  }

  // Global keyboard shortcuts (P = Pilgrim, T = Tour, E = Lunar Eclipse, H = HUD toggle, Esc = exit)
  function onKeyDown(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'KeyP' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      togglePilgrimSmart();
    } else if (e.code === 'KeyT' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      tour.toggle();
    } else if (e.code === 'KeyE' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      toggleEclipseSmart();
    } else if (e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      hud.toggleVisible();
    } else if (e.code === 'Escape') {
      if (immersionUI?.journalOpen) return;
      if (narrative?.isReading) {
        narrative.finishReading();
      } else if (pilgrim.isActive && !document.pointerLockElement) {
        if (performance.now() - (pilgrim.lastPointerUnlockAt || 0) < 350) return;
        exitToFreeCamera({ restorePreviousView: true, resetToHero: false });
      } else if (tour.isActive) {
        tour.stop();
      }
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // Bind live scene coordinates & boot initial mode once all modules finish building
  ctx.events.addEventListener('ready', () => {
    narrative.buildBoundAnchors();

    if (initialMode === 'pilgrim') {
      gatePreviewActive = false;
      pilgrim.enter({ spawnMode: 'gate' });
      immersionUI?.setMode?.('pilgrim');
      syncCameraDriverSlot();
    } else if (initialMode === 'story') {
      enterStoryPilgrim(true);
    } else if (initialMode === 'tour') {
      gatePreviewActive = false;
      const startU = parseFloat(ctx.params.get('tourU') || '0');
      tour.start(Number.isFinite(startU) ? startU : 0);
    } else if (shouldOpenGate) {
      // Immersive Opening Curtain live over 晦城 wet lantern street!
      syncCameraDriverSlot();
    }

    const eclipseParam = ctx.params.get('eclipse');
    if (eclipseParam === '1' || eclipseParam === 'true') {
      eclipse.setEclipse(1, true);
    }
  }, { once: true });

  function update(dt, t) {
    simTime = t;

    // Never auto-start idle tour while on Opening Curtain or First-Person Story
    tour.tickIdle(dt, pilgrim.isActive || gatePreviewActive || interactions.isCinematic);
    eclipse.update(dt, t);
    interactions.update(dt, t);
    narrative.update(dt, t);

    // Timed Story Blood Moon Eclipse countdown (pauses gracefully during reading/dialogue!)
    if (pilgrim.isActive && immersionUI?.mode === 'pilgrim') {
      if (eclipse.target === 1 && storyEclipseRemaining > 0) {
        if (!narrativePaused) {
          storyEclipseRemaining = Math.max(0, storyEclipseRemaining - dt);
        }
        immersionUI.updateEclipse(true, storyEclipseRemaining, '血月蚀 · 寒咒暂歇');
        if (storyEclipseRemaining <= 0) {
          storyEclipseCooldown = STORY_ECLIPSE_COOLDOWN;
          eclipse.setEclipse(0, false);
          narrative.showWhisper('', '血月渐褪，清辉重临。', 3.4);
        }
      } else {
        immersionUI.updateEclipse(eclipse.target === 1, 0, '血月蚀');
        if (storyEclipseCooldown > 0 && !narrativePaused) {
          storyEclipseCooldown = Math.max(0, storyEclipseCooldown - dt);
        }
      }

      if (sanctuaryWardRemaining > 0) {
        if (!narrativePaused) {
          sanctuaryWardRemaining = Math.max(0, sanctuaryWardRemaining - dt);
        }
        immersionUI.setWardText(sanctuaryWardRemaining > 0 ? `残炉护影 · ${Math.ceil(sanctuaryWardRemaining)}s` : '');
      } else if (!pilgrim.isPetrified) {
        immersionUI.setWardText('');
      }
    } else {
      sanctuaryWardRemaining = 0;
      immersionUI?.updateEclipse?.(false, 0);
      immersionUI?.setWardText?.('');
    }

    // Unified cinema bars & flash arbiter (preserves petrification letterbox bars cleanly!)
    if (!isShot) {
      ctx.post?.setImmersion?.({
        uCinematicBars: Math.max(interactions.barsValue, pilgrim.petrifyBars),
        uStoryFlash: interactions.flashValue,
      });
    }
  }

  // Backward-compatible V5.2 API + new Story/Immersion controls
  const api = {
    isMoonlit: (pos, opts) => exposureSys.isMoonlit(pos, opts),
    rebuildOccluders: () => exposureSys.rebuildOccluders(true),
    get occluderCount() { return exposureSys.occluderCount; },

    // Pilgrim controls (enterPilgrim defaults to gate shadow so V5.2 invariant gp.moonlit===false holds!)
    enterPilgrim: (opts) => {
      gatePreviewActive = false;
      narrative?.resetAll?.();
      interactions?.abortCinematicImmediate?.();
      pilgrim.enter(opts ?? { spawnMode: 'gate' });
      immersionUI?.setMode?.('pilgrim');
      syncCameraDriverSlot();
    },
    enterStory: () => enterStoryPilgrim(true),
    exitPilgrim: (restore = true) => {
      exitToFreeCamera({ restorePreviousView: Boolean(restore), resetToHero: false });
    },
    setPilgrimPosition: (x, z, yaw, pitch) => pilgrim.setPosition(x, z, yaw, pitch),
    setExposure: (sec) => pilgrim.setExposure(sec),
    triggerPetrify: () => pilgrim.triggerPetrify(),
    get pilgrimActive() { return pilgrim.isActive; },
    get exposure() { return pilgrim.exposure; },
    get moonlit() { return pilgrim.moonlit; },

    // Story & Interaction controls (for debugging & automated verification!)
    interact: () => narrative.advanceOrInteract(),
    triggerNode: (id) => narrative.interactWithAnchor({ id, nodeId: id }),
    chooseDialogue: (idx) => narrative.choose(idx),
    playEnding: (id) => narrative.playEnding(id),
    openJournal: () => {
      if (!immersionUI) return;
      const d = narrative.getJournalData();
      immersionUI.openJournal(d.goal, d.nodes, d.totalCount);
    },
    closeJournal: () => immersionUI?.closeJournal?.(),
    get narrativeAct() { return narrative.currentAct; },
    get visitedEchoes() { return narrative.visitedCount; },
    get focusedAnchor() { return interactions.focusedAnchor?.id || null; },

    // Tour controls
    startTour: (u = 0) => tour.start(u),
    stopTour: () => tour.stop(),
    setTourProgress: (u) => tour.setProgress(u),
    get tourActive() { return tour.isActive; },

    // Lunar Eclipse controls (E key / ?eclipse=1)
    toggleEclipse: () => eclipse.toggle(),
    setEclipse: (val, instant = false) => eclipse.setEclipse(val, instant),
    get eclipse() { return eclipse.factor; },
    get eclipseTarget() { return eclipse.target; },
    get eclipseTotality() { return eclipse.isTotality; },

    // HUD control
    toggleHUD: (force) => hud.toggleVisible(force),
  };

  return { group, update, api };
}
