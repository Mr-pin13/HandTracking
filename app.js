/**
 * LuminaTrack Advanced Application Logic
 * Integrates MediaPipe Hands, Spring-Mass Physics Camera-Lock,
 * 3D Hologram Projection, Velocity Motion Blur, Particles, Audio Sync, and Perekam.
 */

import { CameraManager } from './camera.js';

// DOM Elements
const canvas = document.getElementById('output-canvas');
const ctx = canvas.getContext('2d');
const video = document.createElement('video'); // Hidden video element

// Controls
const cameraSelect = document.getElementById('camera-select');
const effectSelect = document.getElementById('effect-select');
const lineThickness = document.getElementById('line-thickness');
const glowIntensity = document.getElementById('glow-intensity');
const fillOpacity = document.getElementById('fill-opacity');
const colorPrimary = document.getElementById('color-primary');
const colorSecondary = document.getElementById('color-secondary');
const mirrorToggle = document.getElementById('mirror-toggle');
const particleToggle = document.getElementById('particle-toggle');
const audioToggle = document.getElementById('audio-toggle');
const countdownToggle = document.getElementById('countdown-toggle');

// Advanced Tracking Controls
const camLockToggle = document.getElementById('cam-lock-toggle');
const overlay3DSelect = document.getElementById('overlay-3d-select');
const physicsStiffness = document.getElementById('physics-stiffness');
const physicsDamping = document.getElementById('physics-damping');
const motionBlur = document.getElementById('motion-blur');

// Control Value Badges
const lineThicknessVal = document.getElementById('line-thickness-val');
const glowIntensityVal = document.getElementById('glow-intensity-val');
const fillOpacityVal = document.getElementById('fill-opacity-val');
const physicsStiffnessVal = document.getElementById('physics-stiffness-val');
const physicsDampingVal = document.getElementById('physics-damping-val');
const motionBlurVal = document.getElementById('motion-blur-val');

// Buttons & Overlays
const capturePhotoBtn = document.getElementById('capture-photo');
const recordVideoBtn = document.getElementById('record-video');
const countdownOverlay = document.getElementById('countdown-overlay');
const trackingBadge = document.getElementById('tracking-badge');
const recordingBadge = document.getElementById('recording-badge');
const canvasPrompt = document.getElementById('canvas-prompt');
const galleryGrid = document.getElementById('gallery-grid');
const toastContainer = document.getElementById('toast-container');

// App State Variables
const cameraManager = new CameraManager();
let hands = null;
let currentStream = null;
let isMirrored = true;
let currentEffect = 'glow';
let particleSystemEnabled = true;
let audioSyncEnabled = false;
let countdownEnabled = true;
let isRecording = false;

// Media Recording Variables
let mediaRecorder = null;
let recordedChunks = [];
let audioContext = null;
let analyser = null;
let dataArray = null;
let micStream = null;

// Spring-Mass Physics State (Camera Lock Transforms)
let smoothX = 640;
let smoothY = 360;
let smoothScale = 1.0;
let smoothAngle = 0.0;

let velX = 0.0;
let velY = 0.0;
let velScale = 0.0;
let velAngle = 0.0;

let prevX = 640;
let prevY = 360;
let prevScale = 1.0;
let prevAngle = 0.0;

let wasTracking = false; // Detection snap-on-enter checker

// Visual Buffers & Animation Variables
const frameBuffer = []; // Rolling buffer for Time Portal
const MAX_DELAY_FRAMES = 30; // ~1 second buffer at 30fps
const particles = [];
let colorHueOffset = 0; // For rainbow color cycling

// Initialize MediaPipe Hands
function initMediaPipe() {
  hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6
  });

  hands.onResults(onResults);
}

// Setup Event Listeners
function setupEventListeners() {
  // Camera selection change
  cameraSelect.addEventListener('change', async (e) => {
    const deviceId = e.target.value;
    await changeCamera(deviceId);
  });

  // Effects change
  effectSelect.addEventListener('change', (e) => {
    currentEffect = e.target.value;
    showToast(`Effect switched to: ${effectSelect.options[effectSelect.selectedIndex].text}`, 'info');
  });

  // Slider adjustments
  lineThickness.addEventListener('input', (e) => {
    lineThicknessVal.textContent = e.target.value + 'px';
  });
  glowIntensity.addEventListener('input', (e) => {
    glowIntensityVal.textContent = e.target.value;
  });
  fillOpacity.addEventListener('input', (e) => {
    fillOpacityVal.textContent = Math.round(e.target.value * 100) + '%';
  });

  // Advanced Physics slider badges
  physicsStiffness.addEventListener('input', (e) => {
    physicsStiffnessVal.textContent = e.target.value;
  });
  physicsDamping.addEventListener('input', (e) => {
    physicsDampingVal.textContent = e.target.value;
  });
  motionBlur.addEventListener('input', (e) => {
    motionBlurVal.textContent = e.target.value;
  });

  // Toggle Switches
  mirrorToggle.addEventListener('change', (e) => {
    isMirrored = e.target.checked;
  });
  particleToggle.addEventListener('change', (e) => {
    particleSystemEnabled = e.target.checked;
  });
  audioToggle.addEventListener('change', async (e) => {
    audioSyncEnabled = e.target.checked;
    if (audioSyncEnabled) {
      await initAudioSync();
    } else {
      stopAudioSync();
    }
  });
  countdownToggle.addEventListener('change', (e) => {
    countdownEnabled = e.target.checked;
  });

  // Captures
  capturePhotoBtn.addEventListener('click', triggerPhotoCapture);
  recordVideoBtn.addEventListener('click', toggleVideoRecording);
}

// Load and populate camera dropdown
async function loadCameras() {
  const devices = await cameraManager.getCameras();
  cameraSelect.innerHTML = '';
  
  if (devices.length === 0) {
    const opt = document.createElement('option');
    opt.text = 'No camera detected';
    cameraSelect.add(opt);
    showToast('No camera devices found!', 'info');
    return;
  }

  devices.forEach((device, index) => {
    const opt = document.createElement('option');
    opt.value = device.deviceId;
    opt.text = device.label || `Camera ${index + 1}`;
    cameraSelect.add(opt);
  });

  // Start the first camera automatically
  await changeCamera(devices[0].deviceId);
}

// Switch Active Camera Stream
async function changeCamera(deviceId) {
  showToast('Starting camera stream...', 'info');
  canvasPrompt.classList.remove('hidden');
  
  try {
    currentStream = await cameraManager.startStream(deviceId);
    video.srcObject = currentStream;
    
    // Play video element
    video.setAttribute('playsinline', true);
    video.muted = true;
    await video.play();

    // Resize canvas to match video stream aspect ratio
    video.onloadedmetadata = () => {
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      
      // Reset smooth values to center
      smoothX = canvas.width / 2;
      smoothY = canvas.height / 2;
      prevX = smoothX;
      prevY = smoothY;
    };

    canvasPrompt.classList.add('hidden');
    showToast('Camera loaded successfully!', 'success');
  } catch (err) {
    console.error('Camera switch error:', err);
    showToast('Failed to access camera: ' + err.message, 'danger');
  }
}

// Camera feed update loop sending frames to MediaPipe Hands
let isProcessingFrame = false;
async function startProcessingLoop() {
  async function checkFrame() {
    if (!isProcessingFrame && video.readyState === video.HAVE_ENOUGH_DATA) {
      isProcessingFrame = true;
      try {
        await hands.send({ image: video });
      } catch (e) {
        console.error('MediaPipe send error:', e);
      }
      isProcessingFrame = false;
    }
    requestAnimationFrame(checkFrame);
  }
  requestAnimationFrame(checkFrame);
}

// Audio Visualizer Setup
async function initAudioSync() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micStream = stream;
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const source = audioContext.createMediaStreamSource(stream);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    showToast('Audio sync active!', 'success');
  } catch (err) {
    console.warn('Could not initialize audio sync:', err);
    showToast('Microphone access denied for Audio Sync', 'info');
    audioToggle.checked = false;
    audioSyncEnabled = false;
  }
}

function stopAudioSync() {
  if (micStream) {
    micStream.getTracks().forEach(track => track.stop());
    micStream = null;
  }
  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }
  analyser = null;
  dataArray = null;
}

// Calculate audio pulse factor based on current volume
function getAudioPulse() {
  if (!audioSyncEnabled || !analyser || !dataArray) return 1.0;
  
  analyser.getByteFrequencyData(dataArray);
  let total = 0;
  for (let i = 0; i < dataArray.length; i++) {
    total += dataArray[i];
  }
  const average = total / dataArray.length;
  return 1.0 + (average / 255) * 0.4;
}

// Particle System Functions
class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 3;
    this.vy = (Math.random() - 0.5) * 3 - 1.5; // Drift upward
    this.size = Math.random() * 5 + 2;
    this.alpha = 1;
    this.decay = Math.random() * 0.02 + 0.01;
    this.color = color;
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.alpha -= this.decay;
  }

  draw(cCtx) {
    cCtx.save();
    cCtx.globalAlpha = this.alpha;
    cCtx.shadowColor = this.color;
    cCtx.shadowBlur = 8;
    cCtx.fillStyle = this.color;
    cCtx.beginPath();
    cCtx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }
}

function updateAndDrawParticles(cCtx, shapePath) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.update();
    
    // If particles fade out or float outside the hourglass, discard
    if (p.alpha <= 0 || !cCtx.isPointInPath(shapePath, p.x, p.y)) {
      particles.splice(i, 1);
    } else {
      p.draw(cCtx);
    }
  }
}

// Store current webcam feed frame in rolling buffer
function saveFrameToBuffer(image) {
  const offscreen = document.createElement('canvas');
  offscreen.width = canvas.width;
  offscreen.height = canvas.height;
  const oCtx = offscreen.getContext('2d');
  
  // Mirror frame inside buffer if camera is mirrored
  if (isMirrored) {
    oCtx.translate(canvas.width, 0);
    oCtx.scale(-1, 1);
  }
  
  oCtx.drawImage(image, 0, 0, canvas.width, canvas.height);
  frameBuffer.push(offscreen);
  
  if (frameBuffer.length > MAX_DELAY_FRAMES) {
    frameBuffer.shift();
  }
}

// Mathematical vector intersection calculation
function getLineIntersection(p1, p4, p2, p3) {
  const d = (p1.x - p4.x) * (p2.y - p3.y) - (p1.y - p4.y) * (p2.x - p3.x);
  
  if (Math.abs(d) < 0.0001) {
    return {
      x: (p1.x + p4.x + p2.x + p3.x) / 4,
      y: (p1.y + p4.y + p2.y + p3.y) / 4
    };
  }

  const ta = ((p1.x - p2.x) * (p2.y - p3.y) - (p1.y - p2.y) * (p2.x - p3.x)) / d;
  
  return {
    x: p1.x + ta * (p4.x - p1.x),
    y: p1.y + ta * (p4.y - p1.y)
  };
}

// Spring-Mass Solver
function updateSpring(current, target, velocity, stiffness, damping) {
  const force = -stiffness * (current - target) - damping * velocity;
  const nextVelocity = velocity + force; // mass = 1.0, dt = 1.0 normalized
  const nextVal = current + nextVelocity;
  return { val: nextVal, vel: nextVelocity };
}

// Orthonormal Basis Vector Math functions
function normalize3D(v) {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (len < 0.0001) return { x: 0, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossProduct3D(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  };
}

// Convert MediaPipe landmark coordinates directly to screen space pixels
function getScreenPos(lm, width, height, isMirrored) {
  return {
    x: isMirrored ? (1 - lm.x) * width : lm.x * width,
    y: lm.y * height
  };
}

// Draw 3D wireframe holograms centered on hands in screen space
function draw3DOverlay(H, mainColor, secondColor, blur, thickness) {
  const width = canvas.width;
  const height = canvas.height;

  const p0 = getScreenPos(H[0], width, height, isMirrored);
  const p9 = getScreenPos(H[9], width, height, isMirrored);
  const p5 = getScreenPos(H[5], width, height, isMirrored);
  const p17 = getScreenPos(H[17], width, height, isMirrored);
  
  const z0 = H[0].z * width;
  const z9 = H[9].z * width;
  const z5 = H[5].z * width;
  const z17 = H[17].z * width;

  // 1. Compute vectors in screen space
  const vUp = { x: p9.x - p0.x, y: p9.y - p0.y, z: z9 - z0 };
  const vRight = { x: p17.x - p5.x, y: p17.y - p5.y, z: z17 - z5 };
  
  const vUpNorm = normalize3D(vUp);
  const vNormal = crossProduct3D(vRight, vUpNorm);
  const vNormalNorm = normalize3D(vNormal);
  const vRightNorm = crossProduct3D(vUpNorm, vNormalNorm);
  
  // 2. Select 3D Shape
  const shapeType = overlay3DSelect.value;
  let vertices = [];
  let edges = [];
  
  if (shapeType === 'cube') {
    vertices = [
      {x: -0.5, y: -0.5, z: -0.5}, {x: 0.5, y: -0.5, z: -0.5}, {x: 0.5, y: 0.5, z: -0.5}, {x: -0.5, y: 0.5, z: -0.5},
      {x: -0.5, y: -0.5, z: 0.5}, {x: 0.5, y: -0.5, z: 0.5}, {x: 0.5, y: 0.5, z: 0.5}, {x: -0.5, y: 0.5, z: 0.5}
    ];
    edges = [
      [0,1], [1,2], [2,3], [3,0], // Front face
      [4,5], [5,6], [6,7], [7,4], // Back face
      [0,4], [1,5], [2,6], [3,7]  // Connectors
    ];
  } else if (shapeType === 'pyramid') {
    vertices = [
      {x: -0.5, y: -0.5, z: -0.4}, {x: 0.5, y: -0.5, z: -0.4}, {x: 0.5, y: 0.5, z: -0.4}, {x: -0.5, y: 0.5, z: -0.4},
      {x: 0, y: 0, z: 0.7} // Apex
    ];
    edges = [
      [0,1], [1,2], [2,3], [3,0], // Base
      [0,4], [1,4], [2,4], [3,4]  // Sides
    ];
  } else {
    return; // None
  }
  
  // 3. Center and scale
  const center = p9;
  const dx_wrist_mid = p9.x - p0.x;
  const dy_wrist_mid = p9.y - p0.y;
  const scale = Math.sqrt(dx_wrist_mid * dx_wrist_mid + dy_wrist_mid * dy_wrist_mid) * 1.5;
  
  // 4. Project vertices using basis rotation matrix
  const projected = vertices.map(v => {
    const rx = v.x * vRightNorm.x + v.y * vUpNorm.x + v.z * vNormalNorm.x;
    const ry = v.x * vRightNorm.y + v.y * vUpNorm.y + v.z * vNormalNorm.y;
    return {
      x: center.x + rx * scale,
      y: center.y + ry * scale
    };
  });
  
  // 5. Draw
  ctx.save();
  ctx.shadowColor = mainColor;
  ctx.shadowBlur = blur;
  ctx.strokeStyle = mainColor;
  ctx.lineWidth = Math.max(1.5, thickness - 2);
  ctx.lineJoin = 'round';
  
  edges.forEach(edge => {
    const pStart = projected[edge[0]];
    const pEnd = projected[edge[1]];
    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.lineTo(pEnd.x, pEnd.y);
    ctx.stroke();
  });
  
  // Draw vertices nodes
  ctx.shadowColor = secondColor;
  ctx.fillStyle = secondColor;
  projected.forEach(pt => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, thickness * 1.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

// Core rendering callback executed when MediaPipe receives tracking results
function onResults(results) {
  const width = canvas.width;
  const height = canvas.height;

  // 1. Check Hand States
  const hasHands = results.multiHandLandmarks && results.multiHandLandmarks.length >= 2;
  updateTrackingStatus(hasHands);

  // Targets for Camera Lock
  let targetX = width / 2;
  let targetY = height / 2;
  let targetScale = 1.0;
  let targetAngle = 0.0;

  let sortedHands = [];
  let pMid = { x: width / 2, y: height / 2 };
  
  if (hasHands) {
    // Sort detected hands by horizontal screen coordinate (Left Hand vs Right Hand)
    sortedHands = [...results.multiHandLandmarks].slice(0, 2).sort((h1, h2) => {
      const x1 = h1.reduce((sum, lm) => sum + lm.x, 0) / h1.length;
      const x2 = h2.reduce((sum, lm) => sum + lm.x, 0) / h2.length;
      return isMirrored ? (x2 - x1) : (x1 - x2);
    });

    const pLeftIndex = sortedHands[0][8];
    const pLeftThumb = sortedHands[0][4];
    const pRightIndex = sortedHands[1][8];
    const pRightThumb = sortedHands[1][4];

    // Convert coordinates to screen space pixels
    const pt1 = getScreenPos(pLeftIndex, width, height, isMirrored);
    const pt2 = getScreenPos(pLeftThumb, width, height, isMirrored);
    const pt3 = getScreenPos(pRightIndex, width, height, isMirrored);
    const pt4 = getScreenPos(pRightThumb, width, height, isMirrored);

    // Find intersection center of diagonals (pt1->pt4 and pt2->pt3)
    pMid = getLineIntersection(pt1, pt4, pt2, pt3);

    if (camLockToggle.checked) {
      targetX = pMid.x;
      targetY = pMid.y;
      
      const dx = pt3.x - pt1.x;
      const dy = pt3.y - pt1.y;
      const currentDist = Math.sqrt(dx*dx + dy*dy);
      // Stabilize scale size
      targetScale = 380 / Math.max(50, currentDist);
      // Calculate angle of tilt
      targetAngle = Math.atan2(dy, dx);
    }

    if (!wasTracking) {
      // Snap camera state instantly on hand entrance
      smoothX = targetX;
      smoothY = targetY;
      smoothScale = targetScale;
      smoothAngle = targetAngle;
      
      velX = 0;
      velY = 0;
      velScale = 0;
      velAngle = 0;
      
      wasTracking = true;
    }
  } else {
    wasTracking = false;
  }

  // 2. Solve Springs (Inertial physics update)
  const stiffness = parseFloat(physicsStiffness.value);
  const damping = parseFloat(physicsDamping.value);

  const springX = updateSpring(smoothX, targetX, velX, stiffness, damping);
  smoothX = springX.val;
  velX = springX.vel;

  const springY = updateSpring(smoothY, targetY, velY, stiffness, damping);
  smoothY = springY.val;
  velY = springY.vel;

  const springScale = updateSpring(smoothScale, targetScale, velScale, stiffness, damping);
  smoothScale = springScale.val;
  velScale = springScale.vel;

  const springAngle = updateSpring(smoothAngle, targetAngle, velAngle, stiffness, damping);
  smoothAngle = springAngle.val;
  velAngle = springAngle.vel;

  // Clear Screen
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 3. Render Camera Feed with Spring Transforms + Blur
  const blurSteps = camLockToggle.checked && hasHands ? parseInt(motionBlur.value) : 0;
  
  if (blurSteps > 1) {
    const dx = smoothX - prevX;
    const dy = smoothY - prevY;
    const dAngle = smoothAngle - prevAngle;
    const velocity = Math.sqrt(dx*dx + dy*dy) + Math.abs(dAngle) * 200;

    if (velocity > 1.5) {
      // Draw accumulation buffer for motion blur
      for (let i = 0; i < blurSteps; i++) {
        const t = i / (blurSteps - 1);
        const curX = prevX + (smoothX - prevX) * t;
        const curY = prevY + (smoothY - prevY) * t;
        const curScale = prevScale + (smoothScale - prevScale) * t;
        const curAngle = prevAngle + (smoothAngle - prevAngle) * t;

        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.scale(curScale, curScale);
        ctx.rotate(-curAngle);
        ctx.translate(-curX, -curY);
        
        // Render video frame mirrored explicitly inside matrix
        ctx.save();
        if (isMirrored) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        ctx.globalAlpha = 1.0 / blurSteps;
        ctx.drawImage(results.image, 0, 0, width, height);
        ctx.restore();
        
        ctx.restore();
      }
    } else {
      // Stabilized static lock
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(smoothScale, smoothScale);
      ctx.rotate(-smoothAngle);
      ctx.translate(-smoothX, -smoothY);
      
      ctx.save();
      if (isMirrored) {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(results.image, 0, 0, width, height);
      ctx.restore();
      
      ctx.restore();
    }
  } else {
    // Normal drawing / Dynamic locked drawing (no blur)
    ctx.save();
    if (camLockToggle.checked && hasHands) {
      ctx.translate(width / 2, height / 2);
      ctx.scale(smoothScale, smoothScale);
      ctx.rotate(-smoothAngle);
      ctx.translate(-smoothX, -smoothY);
    }
    
    ctx.save();
    if (isMirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(results.image, 0, 0, width, height);
    ctx.restore();
    
    ctx.restore();
  }

  // Store variables for next frame velocity
  prevX = smoothX;
  prevY = smoothY;
  prevScale = smoothScale;
  prevAngle = smoothAngle;

  // Store frames in buffer for Time Portal effect
  if (currentEffect === 'time-portal') {
    saveFrameToBuffer(results.image);
  }

  // 4. Render Active Visual Effects
  if (hasHands) {
    canvasPrompt.classList.add('hidden');

    // Enable transformed view for shapes if Cam-Lock is active
    ctx.save();
    if (camLockToggle.checked) {
      ctx.translate(width / 2, height / 2);
      ctx.scale(smoothScale, smoothScale);
      ctx.rotate(-smoothAngle);
      ctx.translate(-smoothX, -smoothY);
    }

    const pLeftIndex = sortedHands[0][8];
    const pLeftThumb = sortedHands[0][4];
    const pRightIndex = sortedHands[1][8];
    const pRightThumb = sortedHands[1][4];

    // Coords in screen space
    const pt1 = getScreenPos(pLeftIndex, width, height, isMirrored);
    const pt2 = getScreenPos(pLeftThumb, width, height, isMirrored);
    const pt3 = getScreenPos(pRightIndex, width, height, isMirrored);
    const pt4 = getScreenPos(pRightThumb, width, height, isMirrored);

    // Pulse size factor from mic volume
    const pulseFactor = getAudioPulse();
    colorHueOffset = (colorHueOffset + 1.5) % 360;

    const mainColor = colorPrimary.value;
    const secondColor = colorSecondary.value;

    // Hourglass path
    const path = new Path2D();
    path.moveTo(pt1.x, pt1.y);
    path.lineTo(pMid.x, pMid.y);
    path.lineTo(pt3.x, pt3.y);
    path.lineTo(pt4.x, pt4.y);
    path.lineTo(pMid.x, pMid.y);
    path.lineTo(pt2.x, pt2.y);
    path.closePath();

    // Clip effect region
    ctx.save();
    ctx.clip(path);

    const opacity = parseFloat(fillOpacity.value);

    switch (currentEffect) {
      case 'glow':
        const grad = ctx.createRadialGradient(pMid.x, pMid.y, 5, pMid.x, pMid.y, Math.abs(pt3.x - pt1.x) / 2);
        grad.addColorStop(0, mainColor);
        grad.addColorStop(1, secondColor);
        ctx.fillStyle = grad;
        ctx.globalAlpha = opacity;
        ctx.fill(path);
        break;

      case 'rainbow-zoom':
        ctx.save();
        ctx.translate(pMid.x, pMid.y);
        ctx.scale(1.25 * pulseFactor, 1.25 * pulseFactor);
        ctx.translate(-pMid.x, -pMid.y);
        
        ctx.save();
        ctx.filter = `hue-rotate(${colorHueOffset}deg) saturate(2.5) contrast(1.2)`;
        // Explicitly draw the video mirrored inside the zoom
        if (isMirrored) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(results.image, 0, 0, width, height);
        ctx.restore();
        
        ctx.restore();
        ctx.fillStyle = `hsla(${colorHueOffset}, 90%, 50%, 0.15)`;
        ctx.fill(path);
        break;

      case 'cyber-invert':
        ctx.save();
        ctx.filter = 'invert(1) hue-rotate(180deg) saturate(1.8)';
        
        ctx.save();
        if (isMirrored) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(results.image, 0, 0, width, height);
        ctx.restore();
        
        ctx.restore();
        break;

      case 'time-portal':
        const delayFrames = 15;
        const targetIdx = frameBuffer.length - 1 - delayFrames;
        if (targetIdx >= 0 && frameBuffer[targetIdx]) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0); // Clear matrix for simple buffer render
          ctx.drawImage(frameBuffer[targetIdx], 0, 0, width, height);
          ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(0, 242, 254, 0.2)';
          ctx.fill(path);
        }
        break;

      case 'rgb-shift':
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        
        ctx.save();
        if (isMirrored) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        ctx.filter = 'hue-rotate(-60deg) saturate(1.5)';
        ctx.drawImage(results.image, -8 * pulseFactor, 0, width, height);
        ctx.filter = 'hue-rotate(60deg) saturate(1.5)';
        ctx.drawImage(results.image, 8 * pulseFactor, 0, width, height);
        ctx.restore();
        
        ctx.restore();
        break;
    }

    // Emit sparks
    if (particleSystemEnabled && Math.random() < 0.25 * pulseFactor) {
      const px = pMid.x + (Math.random() - 0.5) * 45;
      const py = pMid.y + (Math.random() - 0.5) * 45;
      particles.push(new Particle(px, py, Math.random() > 0.5 ? mainColor : secondColor));
    }

    updateAndDrawParticles(ctx, path);
    ctx.restore(); // Clear Clipping

    // 5. Draw 2D Hourglass outline borders
    const blur = parseInt(glowIntensity.value) * pulseFactor;
    const thickness = parseInt(lineThickness.value) * pulseFactor;

    ctx.save();
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = blur;
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = thickness;
    ctx.lineJoin = 'round';
    ctx.stroke(path);

    // Draw vertex endpoints
    const points = [pt1, pt2, pt3, pt4];
    ctx.shadowColor = secondColor;
    ctx.fillStyle = secondColor;
    points.forEach(pt => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, thickness * 1.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Draw center intersection node
    ctx.shadowColor = '#fff';
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(pMid.x, pMid.y, thickness * 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6. Draw Orthonormal 3D Hologram Overlay on both hands
    if (overlay3DSelect.value !== 'none') {
      sortedHands.forEach(hand => {
        draw3DOverlay(hand, mainColor, secondColor, blur, thickness);
      });
    }

    ctx.restore(); // Clear Cam-Lock transform matrix state
  } else {
    canvasPrompt.classList.remove('hidden');
    frameBuffer.length = 0;
  }

  ctx.restore(); // Restore base mirrored transformations if Cam-lock wasn't active
}

// Update status overlay badge
function updateTrackingStatus(isTracking) {
  if (isTracking) {
    trackingBadge.classList.add('active');
    trackingBadge.querySelector('span').textContent = 'Tracking Active';
    canvas.parentElement.classList.add('tracking-active');
  } else {
    trackingBadge.classList.remove('active');
    trackingBadge.querySelector('span').textContent = 'Searching Hands';
    canvas.parentElement.classList.remove('tracking-active');
  }
}

// Toast System
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  const icon = document.createElement('i');
  icon.className = type === 'success' ? 'fas fa-check-circle toast-icon' : 'fas fa-info-circle toast-icon';
  
  const msg = document.createElement('span');
  msg.className = 'toast-message';
  msg.textContent = message;
  
  toast.appendChild(icon);
  toast.appendChild(msg);
  toastContainer.appendChild(toast);
  
  setTimeout(() => toast.classList.add('show'), 50);
  
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}

// Capture Snapshot
function triggerPhotoCapture() {
  if (countdownEnabled) {
    let count = 3;
    countdownOverlay.textContent = count;
    countdownOverlay.classList.add('active');
    
    const interval = setInterval(() => {
      count--;
      if (count > 0) {
        countdownOverlay.textContent = count;
      } else {
        clearInterval(interval);
        countdownOverlay.classList.remove('active');
        savePhoto();
      }
    }, 800);
  } else {
    savePhoto();
  }
}

function savePhoto() {
  try {
    const dataUrl = canvas.toDataURL('image/png');
    addGalleryItem(dataUrl, 'image');
    showToast('Snapshot captured!', 'success');
  } catch (err) {
    console.error('Error saving image:', err);
    showToast('Failed to save snapshot!', 'danger');
  }
}

// Toggle Video Recording
async function toggleVideoRecording() {
  if (isRecording) {
    stopRecording();
  } else {
    await startRecording();
  }
}

async function startRecording() {
  recordedChunks = [];
  const canvasStream = canvas.captureStream(30);
  
  if (currentStream && currentStream.getAudioTracks().length > 0) {
    canvasStream.addTrack(currentStream.getAudioTracks()[0]);
  } else {
    try {
      const tempAudioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      canvasStream.addTrack(tempAudioStream.getAudioTracks()[0]);
    } catch (e) {
      console.warn("No audio tracks found, recording muted video.", e);
    }
  }

  let options = { mimeType: 'video/webm;codecs=vp9' };
  if (!MediaRecorder.isTypeSupported(options.mimeType)) {
    options = { mimeType: 'video/webm' };
    if (!MediaRecorder.isTypeSupported(options.mimeType)) {
      options = { mimeType: 'video/mp4' };
    }
  }

  try {
    mediaRecorder = new MediaRecorder(canvasStream, options);
    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: options.mimeType });
      const videoUrl = URL.createObjectURL(blob);
      addGalleryItem(videoUrl, 'video');
      showToast('Video recording saved to gallery!', 'success');
    };

    mediaRecorder.start();
    isRecording = true;
    
    recordVideoBtn.classList.add('recording');
    recordVideoBtn.innerHTML = '<i class="fas fa-stop"></i> Stop Recording';
    recordingBadge.classList.add('active');
    canvas.parentElement.classList.add('recording-active');
    
    showToast('Recording started...', 'success');
  } catch (err) {
    console.error('Failed to start MediaRecorder:', err);
    showToast('Failed to start recording: ' + err.message, 'danger');
  }
}

function stopRecording() {
  if (mediaRecorder && isRecording) {
    mediaRecorder.stop();
    isRecording = false;
    
    recordVideoBtn.classList.remove('recording');
    recordVideoBtn.innerHTML = '<i class="fas fa-video"></i> Record Video';
    recordingBadge.classList.remove('active');
    canvas.parentElement.classList.remove('recording-active');
  }
}

// Media Capture Gallery Controller
function addGalleryItem(url, type) {
  const empty = galleryGrid.querySelector('.empty-gallery');
  if (empty) empty.remove();

  const item = document.createElement('div');
  item.className = 'gallery-item';

  let mediaElement;
  if (type === 'image') {
    mediaElement = document.createElement('img');
    mediaElement.src = url;
  } else {
    mediaElement = document.createElement('video');
    mediaElement.src = url;
    mediaElement.controls = false;
    mediaElement.loop = true;
    mediaElement.muted = true;
    mediaElement.addEventListener('mouseenter', () => mediaElement.play());
    mediaElement.addEventListener('mouseleave', () => {
      mediaElement.pause();
      mediaElement.currentTime = 0;
    });
  }

  const badge = document.createElement('div');
  badge.className = `item-badge ${type === 'video' ? 'badge-video' : ''}`;
  badge.textContent = type === 'image' ? 'photo' : 'video';

  const actions = document.createElement('div');
  actions.className = 'gallery-item-actions';

  const downloadLink = document.createElement('a');
  downloadLink.href = url;
  downloadLink.download = type === 'image' ? `lumina_track_${Date.now()}.png` : `lumina_track_${Date.now()}.webm`;
  downloadLink.className = 'action-icon';
  downloadLink.innerHTML = '<i class="fas fa-download"></i>';
  downloadLink.title = 'Download';

  const deleteBtn = document.createElement('div');
  deleteBtn.className = 'action-icon delete-btn';
  deleteBtn.innerHTML = '<i class="fas fa-trash"></i>';
  deleteBtn.title = 'Delete';
  deleteBtn.addEventListener('click', () => {
    item.remove();
    if (galleryGrid.children.length === 0) {
      showEmptyGalleryPlaceholder();
    }
    showToast('Item deleted from library', 'info');
  });

  actions.appendChild(downloadLink);
  actions.appendChild(deleteBtn);
  
  item.appendChild(mediaElement);
  item.appendChild(badge);
  item.appendChild(actions);
  
  galleryGrid.insertBefore(item, galleryGrid.firstChild);
}

function showEmptyGalleryPlaceholder() {
  galleryGrid.innerHTML = `
    <div class="empty-gallery">
      <i class="fas fa-film"></i>
      <p>No captures saved yet. Take a capture to build your library!</p>
    </div>
  `;
}

// Program Entry Point
async function main() {
  initMediaPipe();
  setupEventListeners();
  await loadCameras();
  startProcessingLoop();
}

window.addEventListener('DOMContentLoaded', main);
window.addEventListener('beforeunload', () => {
  cameraManager.stopActiveStream();
  stopAudioSync();
});
