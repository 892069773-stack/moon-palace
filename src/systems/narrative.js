// ============================================================================
//  src/systems/narrative.js — 《一样的月光 · 广寒》Narrative State Machine
//
//  Orchestrates:
//    - Act I opening awakening monologue + two-soft-one-heavy knock motif
//    - 4-Act spatial chapter transitions (vertical Song seal)
//    - 14 world memory echoes (17 spatial anchors) synced to live scene coords
//    - Protected reading/dialogue (pauses petrification & eclipse countdown!)
//    - Dual-deity branching dialogues (月之女神 + 月神) & 3 full ending sequences
// ============================================================================
import * as THREE from 'three';
import { OPENING, ACTS, NODES, NODE_BY_ID, DIALOGUES, ENDINGS } from './narrativeData.js';

export function createNarrative(ctx, ui, interactions, bridge = {}) {
  const flags = new Set();
  const visited = new Set();
  const shownActs = new Set();

  let currentAct = 1;
  let reading = false;
  let dialogue = null;
  let stage = null;
  let choiceOpen = false;
  let queue = [];
  let lineIndex = 0;
  let onLinesDone = null;
  let holdTimer = 0;
  let pendingAfterHold = null;
  let activeEnding = null;

  // Opening monologue state (non-blocking — player can walk after 1.2s!)
  const intro = {
    running: false,
    elapsed: 0,
    lineIdx: -1,
    knockPlayed: false,
    chapterShown: false,
    autoLiftDone: false,
  };

  // Ambient subtle transient caption timer (used for non-blocking whispers like "清辉侵骨")
  let whisperTimer = 0;
  let eclipseHintShown = false;

  // Build spatial anchor list bound to LIVE scene registry coordinates
  function buildBoundAnchors() {
    const pet = ctx.registry?.petrified;
    const stairs = ctx.registry?.stairs;
    const deities = ctx.registry?.deities;

    const boundList = [];
    for (const node of NODES) {
      let mainPos = [...node.pos];

      if (node.bindAnchor === 'motherAndChild' && pet?.motherAndChildPosition) {
        const p = pet.motherAndChildPosition;
        mainPos = [p.x, p.y, p.z];
      } else if (node.bindAnchor === 'lastOneHand' && pet?.lastOnePosition) {
        const p = pet.lastOnePosition;
        mainPos = [p.x, p.y, p.z];
      } else if (node.bindAnchor === 'lionFirst' && stairs?.sanctuaries?.[0]) {
        const lp = stairs.sanctuaries[0].lionPositions[0];
        mainPos = [lp.x + 2.8, lp.y, lp.z];
      } else if (node.bindAnchor === 'lionSecond' && stairs?.sanctuaries?.[1]) {
        const lp = stairs.sanctuaries[1].lionPositions[1];
        mainPos = [lp.x - 2.8, lp.y, lp.z];
      } else if (node.bindAnchor === 'lionThird' && stairs?.sanctuaries?.[2]) {
        const lp = stairs.sanctuaries[2].lionPositions[0];
        mainPos = [lp.x + 2.8, lp.y, lp.z];
      } else if (node.bindAnchor === 'goddessFace' && deities?.goddessPos) {
        const p = deities.goddessPos;
        mainPos = [p.x, p.y, p.z];
      } else if (node.bindAnchor === 'jadeDisc' && deities?.godPos) {
        const p = deities.godPos;
        mainPos = [p.x, p.y, p.z];
      }

      const points = [mainPos, ...(node.alternatePos || [])];
      points.forEach((pt, idx) => {
        boundList.push({
          id: idx === 0 ? node.id : `${node.id}_alt_${idx}`,
          nodeId: node.id,
          act: node.act,
          kind: node.kind || 'echo',
          pos: pt,
          beaconOffset: [0, node.focusLift ?? 1.35, 0],
          maxDist: node.radius ?? 6.2,
          gazeDot: node.id === 'last_hand' ? 0.80 : (node.kind === 'deity' ? 0.72 : 0.82),
          promptVerb: node.promptVerb,
          title: node.title,
        });
      });
    }

    interactions.setAnchors(boundList);
  }

  function showWhisper(speaker, text, seconds = 3.8) {
    if (!ui || reading || activeEnding) return;
    whisperTimer = seconds;
    ui.say(speaker, text, { canAdvance: false });
  }

  function triggerActBanner(actId) {
    if (shownActs.has(actId)) return;
    shownActs.add(actId);
    currentAct = Math.max(currentAct, actId);
    const act = ACTS.find((a) => a.id === actId);
    if (act && ui) {
      ui.showChapter(act);
      ctx.registry.audio?.playStoryCue?.(actId === 4 ? 'goddess' : 'echo');
    }
  }

  function startOpening() {
    if (!ui) return;
    intro.running = true;
    intro.elapsed = 0;
    intro.lineIdx = -1;
    intro.knockPlayed = false;
    intro.chapterShown = false;
    intro.autoLiftDone = false;
  }

  function stopOpening() {
    intro.running = false;
    if (!reading && !activeEnding) {
      ui?.hideCaption?.();
    }
  }

  function playLines(speaker, lines, done) {
    queue = (lines || []).map((text) => ({ speaker, text }));
    lineIndex = 0;
    onLinesDone = done;
    ui?.clearChoices?.();

    if (!queue.length) {
      const cb = onLinesDone;
      onLinesDone = null;
      cb?.();
      return;
    }
    ui?.say?.(queue[0].speaker, queue[0].text, { canAdvance: true });
  }

  function finishReading() {
    reading = false;
    dialogue = null;
    stage = null;
    choiceOpen = false;
    queue = [];
    onLinesDone = null;
    holdTimer = 0;
    pendingAfterHold = null;

    ui?.setReading?.(false);
    ui?.hideCaption?.();
    bridge.setNarrativePause?.(false);
    bridge.endCameraFocus?.();
  }

  function showDialogueStage(stageId) {
    if (!dialogue) return;
    stage = dialogue.stages[stageId];
    if (!stage) {
      finishReading();
      return;
    }
    choiceOpen = false;
    playLines(stage.speaker, stage.lines, () => {
      if (stage.choices && stage.choices.length > 0) {
        choiceOpen = true;
        ui?.showChoices?.(stage.choices);
      } else {
        finishReading();
      }
    });
  }

  function applyDialogueCameraFocus(dialogueId) {
    const dlg = DIALOGUES[dialogueId];
    const cf = dlg?.cameraFocus;
    if (!cf) return;
    let camPos;
    if (cf.camPos) {
      camPos = new THREE.Vector3(...cf.camPos);
    } else if (cf.camOffset) {
      const base = dialogueId === 'goddess'
        ? (ctx.registry?.deities?.goddessPos || new THREE.Vector3(0, 256, -640))
        : (ctx.registry?.deities?.godPos || new THREE.Vector3(0, 258, -700));
      camPos = base.clone().add(new THREE.Vector3(...cf.camOffset));
    }
    if (camPos) {
      bridge.startCameraFocus?.({
        camPos,
        lookAt: new THREE.Vector3(...cf.lookAt),
        fov: cf.fov ?? 46,
        duration: 1.45,
        bars: 1.0,
      });
    }
  }

  function beginDialogue(dialogueId) {
    dialogue = DIALOGUES[dialogueId];
    if (!dialogue) {
      finishReading();
      return;
    }
    applyDialogueCameraFocus(dialogueId);
    showDialogueStage(dialogue.start);
  }

  function playEnding(endingId) {
    const ending = ENDINGS[endingId];
    if (!ending) {
      finishReading();
      return;
    }
    activeEnding = {
      data: ending,
      elapsed: 0,
      phase: 0,
    };
    choiceOpen = false;
    dialogue = null;
    stage = null;
    ui?.clearChoices?.();
    ui?.hideCaption?.();
    bridge.setNarrativePause?.(true);
    ctx.registry.audio?.playStoryCue?.(ending.audioCue || 'moongod');
    interactions.triggerStoryFlash(endingId === 'break' ? 0.95 : 0.65);

    if (endingId === 'keep') {
      // Fade to warm ink, return camera to opening street puddle & play the 3 knocks
      ui?.fadeInk?.(1, 2.2);
    } else if (endingId === 'break') {
      // Trigger dramatic eclipse pulse -> restore clarity -> gaze over Mother's hand & 晦城
      bridge.setEclipseImmediate?.(false);
      bridge.startCameraFocus?.({
        camPos: new THREE.Vector3(-4.2, 241.6, -294.2),
        lookAt: new THREE.Vector3(-2.1, 239.8, -299.5),
        fov: 48,
        duration: 2.8,
        bars: 1.0,
      });
    } else if (endingId === 'stay') {
      // Sit at the Moon God's throne height gazing south through the open palace portal toward the city
      bridge.startCameraFocus?.({
        camPos: new THREE.Vector3(0.0, 260.4, -695.5),
        lookAt: new THREE.Vector3(0.0, 257.6, -640.0),
        fov: 50,
        duration: 3.0,
        bars: 1.0,
      });
    }
  }

  function choose(index) {
    if (!choiceOpen || !stage) return;
    const ch = stage.choices?.[index];
    if (!ch) return;

    choiceOpen = false;
    ui?.clearChoices?.();
    ctx.registry.audio?.playStoryCue?.('choice');
    if (ch.flag) flags.add(ch.flag);

    if (ch.ending) {
      playEnding(ch.ending);
      return;
    }

    const doneAfterResponse = () => {
      if (ch.next) {
        showDialogueStage(ch.next);
      } else if (dialogue?.exitLines?.length) {
        if (dialogue.completeFlag) flags.add(dialogue.completeFlag);
        const exitSpeaker = stage.speaker;
        const exitLines = dialogue.exitLines;
        playLines(exitSpeaker, exitLines, () => finishReading());
      } else {
        if (dialogue?.completeFlag) flags.add(dialogue.completeFlag);
        finishReading();
      }
    };

    if (ch.response && ch.response.length > 0) {
      playLines(stage.speaker, ch.response, doneAfterResponse);
    } else {
      doneAfterResponse();
    }
  }

  function interactWithAnchor(anchor) {
    const node = NODE_BY_ID.get(anchor.nodeId || anchor.id);
    if (!node) return;

    stopOpening();
    whisperTimer = 0;
    visited.add(node.id);
    if (node.act > currentAct) currentAct = node.act;
    interactions.markVisited(anchor.id);
    if (node.unlocksFlag) flags.add(node.unlocksFlag);

    // 3D Environmental Reactions!
    if (node.sanctuaryId) {
      bridge.activateSanctuary?.(node.sanctuaryId);
    }
    if (node.worldEffect === 'petalGust') {
      ctx.registry.plaza?.triggerPetalGust?.(1.8);
    }
    if (node.whisperAudioCue) {
      ctx.registry.audio?.playStoryCue?.(node.whisperAudioCue);
    }

    reading = true;
    ui?.setReading?.(true, true);
    bridge.setNarrativePause?.(true);

    // Subtle cinematic focus immediately on entry (so intro lines already frame Goddess / Moon God / Mother's Hand!)
    if (node.dialogue) {
      applyDialogueCameraFocus(node.dialogue);
    } else if (node.id === 'last_hand') {
      const p = ctx.registry?.petrified?.lastOnePosition || new THREE.Vector3(-2.1, 239.5, -299.5);
      bridge.startCameraFocus?.({
        camPos: new THREE.Vector3(p.x + 1.85, p.y + 1.45, p.z + 2.35),
        lookAt: new THREE.Vector3(p.x, p.y + 0.65, p.z),
        fov: 48,
        duration: 1.6,
        bars: 1.0,
      });
    }

    const afterMainLines = () => {
      if (node.dialogue) {
        beginDialogue(node.dialogue);
        return;
      }
      if (node.afterthought) {
        playLines('挑灯人', [node.afterthought], () => finishReading());
      } else {
        finishReading();
      }
    };

    const beginMain = () => playLines(node.speaker, node.lines, afterMainLines);
    if (node.performance?.silenceBefore) {
      holdTimer = node.performance.silenceBefore;
      pendingAfterHold = beginMain;
    } else {
      beginMain();
    }
  }

  function advanceOrInteract() {
    if (activeEnding) return;
    if (reading) {
      if (holdTimer > 0 || choiceOpen) return;
      if (ui?.finishTyping?.()) return;
      if (++lineIndex < queue.length) {
        const item = queue[lineIndex];
        ui?.say?.(item.speaker, item.text, { canAdvance: true });
        return;
      }
      const cb = onLinesDone;
      queue = [];
      onLinesDone = null;
      cb?.();
      return;
    }

    // Trigger focused world anchor if present
    interactions.interact();
  }

  function onZoneChange(zoneTag) {
    if (zoneTag === 'stairs') {
      triggerActBanner(2);
      if (!eclipseHintShown && !reading) {
        eclipseHintShown = true;
        showWhisper('', '清辉侵骨。按 E 候血月蚀，或觅三层石狮残炉暂避。', 5.2);
      }
    } else if (zoneTag === 'plaza') {
      triggerActBanner(3);
    } else if (zoneTag === 'terrace' || zoneTag === 'sanctum') {
      triggerActBanner(4);
    }
  }

  function getJournalData() {
    const act = ACTS.find((a) => a.id === currentAct) || ACTS[0];
    const items = [];
    for (const id of visited) {
      const n = NODE_BY_ID.get(id);
      if (n) items.push(n);
    }
    return {
      goal: `${act.place} · ${act.goal}`,
      nodes: items,
      totalCount: NODES.length,
    };
  }

  function update(dt) {
    // 1. Opening non-blocking awakening monologue
    if (intro.running && !reading && !activeEnding) {
      intro.elapsed += dt;
      if (!intro.knockPlayed && intro.elapsed >= OPENING.knockAt) {
        intro.knockPlayed = true;
        ctx.registry.audio?.playStoryCue?.('knock_two_soft_one_low');
      }
      const lines = OPENING.lines;
      let activeLine = null;
      for (let i = 0; i < lines.length; i++) {
        const lineDur = lines[i].dur ?? ((lines[i + 1]?.at ?? (lines[i].at + 3.4)) - lines[i].at);
        if (intro.elapsed >= lines[i].at && intro.elapsed < lines[i].at + lineDur) {
          activeLine = { i, text: lines[i].text, endAt: lines[i].at + lineDur };
          break;
        }
      }
      if (activeLine && activeLine.i !== intro.lineIdx) {
        intro.lineIdx = activeLine.i;
        ui?.say?.('', activeLine.text, { canAdvance: false });
      } else if (!activeLine && intro.lineIdx >= 0) {
        const prev = lines[intro.lineIdx];
        const prevDur = prev.dur ?? ((lines[intro.lineIdx + 1]?.at ?? (prev.at + 3.4)) - prev.at);
        if (intro.elapsed >= prev.at + prevDur) ui?.hideCaption?.();
      }
      if (!intro.chapterShown && intro.elapsed >= OPENING.chapterAt) {
        intro.chapterShown = true;
        triggerActBanner(1);
        intro.running = false;
      }
    }

    // 2. Transient whisper decay
    if (whisperTimer > 0 && !reading && !activeEnding) {
      whisperTimer -= dt;
      if (whisperTimer <= 0) {
        whisperTimer = 0;
        ui?.hideCaption?.();
      }
    }

    // 3. Dramatic beat hold timer
    if (holdTimer > 0) {
      holdTimer -= dt;
      if (holdTimer <= 0) {
        holdTimer = 0;
        const fn = pendingAfterHold;
        pendingAfterHold = null;
        fn?.();
      }
    }

    // 4. Ending choreography timeline
    if (activeEnding) {
      activeEnding.elapsed += dt;
      const eId = activeEnding.data.id;
      const t = activeEnding.elapsed;

      if (eId === 'keep') {
        if (activeEnding.phase === 0 && t >= 2.4) {
          activeEnding.phase = 1;
          bridge.teleportForEnding?.(2.5, 292.0, 0.04, -0.06);
          ui?.fadeInk?.(0, 2.4);
        } else if (activeEnding.phase === 1 && t >= 5.2) {
          activeEnding.phase = 2;
          ctx.registry.audio?.playStoryCue?.('knock_two_soft_one_low');
        } else if (activeEnding.phase === 2 && t >= 7.6) {
          activeEnding.phase = 3;
          ui?.showEpilogue?.(activeEnding.data);
        }
      } else if (eId === 'break') {
        if (activeEnding.phase === 0 && t >= 3.2) {
          activeEnding.phase = 1;
          ctx.registry.audio?.playStoryCue?.('single_drop_on_stone');
        } else if (activeEnding.phase === 1 && t >= 6.4) {
          activeEnding.phase = 2;
          ui?.showEpilogue?.(activeEnding.data);
        }
      } else if (eId === 'stay') {
        if (activeEnding.phase === 0 && t >= 3.5) {
          activeEnding.phase = 1;
          ctx.registry.plaza?.triggerPetalGust?.(2.0);
        } else if (activeEnding.phase === 1 && t >= 6.4) {
          activeEnding.phase = 2;
          ui?.showEpilogue?.(activeEnding.data);
        } else if (activeEnding.phase === 2 && t >= 9.6) {
          activeEnding.phase = 3;
          ctx.registry.audio?.playStoryCue?.('knock_two_soft_one_low');
        }
      }
    }
  }

  function resetAll() {
    finishReading();
    activeEnding = null;
    intro.running = false;
    whisperTimer = 0;
    ui?.fadeInk?.(0, 0.4);
    ui?.hideEpilogue?.();
  }

  return {
    buildBoundAnchors,
    startOpening,
    stopOpening,
    interactWithAnchor,
    advanceOrInteract,
    choose,
    playEnding,
    onZoneChange,
    triggerActBanner,
    showWhisper,
    getJournalData,
    update,
    resetAll,
    finishReading,
    get isReading() { return reading || Boolean(activeEnding); },
    get currentAct() { return currentAct; },
    get visitedCount() { return visited.size; },
    get flags() { return Array.from(flags); },
  };
}
