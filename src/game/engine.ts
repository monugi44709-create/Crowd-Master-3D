import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { generateLevel } from './levels';
import { computeUpgradeEffects, loadSaveData, saveSaveData } from './storage';
import {
  createContactShadowTexture,
  createFlowArrowTexture,
  createGatePanelTexture,
  createGrassBumpTexture,
  createRoadTexture,
  createSkyGradientTexture,
  createStoneWallTexture,
  createWaterTexture,
} from './textures';
import {
  BIOMES,
  GamePhase,
  GateSpec,
  getSkinById,
  getUpgradeCost,
  HudSnapshot,
  LevelConfig,
  SaveData,
  SkinId,
  SKINS,
  UpgradeKey,
  UPGRADES,
} from './types';

// Maximum visible instanced warriors for smooth 60fps across all GPUs
const MAX_BLUE = 320;
const MAX_RED = 220;
const MAX_PARTICLES = 260;

// Pre-allocated math helpers (zero GC inside animation loop)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

interface RunnerUnit {
  x: number;
  z: number;
  vx: number;
  vz: number;
  phase: number;
  scalePop: number; // squash/stretch pop on spawn/multiply
  passedGates: Set<string>;
}

interface EnemyUnit {
  x: number;
  z: number;
  vx: number;
  vz: number;
  phase: number;
  scalePop: number;
  hp: number;
  maxHp: number;
  alerted: boolean;
}

interface BruteUnit {
  group: THREE.Group;
  hpFill: THREE.Mesh;
  ringMesh: THREE.Mesh;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  phase: number;
  hitFlash: number;
  smashTimer: number;
  alerted: boolean;
}

interface GateRuntime {
  spec: GateSpec;
  group: THREE.Group;
  panelMesh: THREE.Mesh;
  baseX: number;
  x: number;
  pulse: number; // pop animation when blue troops pass
  triggeredCount: number;
  label: string;
}

interface ObstacleRuntime {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  mesh: THREE.Group;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  rotX: number;
  rotY: number;
  vRotX: number;
  vRotY: number;
  gravity: number;
  color: THREE.Color;
}

export class CrowdRushEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onSaveUpdate: (save: SaveData) => void;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private maxAniso = 4;

  // Lighting refs
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;

  // Sound & Persistence
  private sound: SoundEngine;
  private save: SaveData;

  // Scene groups
  private worldGroup = new THREE.Group();
  private levelGroup = new THREE.Group();
  private fxGroup = new THREE.Group();

  // Dynamic environment refs
  private waterTex: THREE.CanvasTexture | null = null;
  private flowArrowTex: THREE.CanvasTexture | null = null;
  private bannerMeshes: THREE.Mesh[] = [];
  private clouds: THREE.Group[] = [];
  private contactShadowTex: THREE.CanvasTexture;

  // Player redirector gate
  private playerGateGroup = new THREE.Group();
  private flowRibbonMesh!: THREE.Mesh;
  private playerX = 0;
  private targetPlayerX = 0;
  private playerTilt = 0;
  private swarmCenterZ = -2;
  private swarmCenterX = 0;

  // Enemy Base Citadel
  private baseGroup = new THREE.Group();
  private baseKeepMat: THREE.MeshStandardMaterial | null = null;
  private baseCoreMesh!: THREE.Mesh;
  private baseRingMesh!: THREE.Mesh;
  private baseHitFlash = 0;
  private baseShake = 0;
  private baseHp = 45;
  private baseMaxHp = 45;
  private baseSpawnAccum = 0;
  private baseDestroyed = false;

  // Instanced Composite Blue Swarm (4 parts)
  private blueBodyInst!: THREE.InstancedMesh;
  private blueHeadInst!: THREE.InstancedMesh;
  private blueVisorInst!: THREE.InstancedMesh;
  private blueCrestInst!: THREE.InstancedMesh;
  private blueMaterials: {
    body: THREE.MeshStandardMaterial;
    head: THREE.MeshStandardMaterial;
    visor: THREE.MeshStandardMaterial;
    crest: THREE.MeshStandardMaterial;
  };

  // Instanced Composite Red Swarm (4 parts)
  private redBodyInst!: THREE.InstancedMesh;
  private redHeadInst!: THREE.InstancedMesh;
  private redVisorInst!: THREE.InstancedMesh;
  private redCrestInst!: THREE.InstancedMesh;

  // Instanced Particle Pool
  private particleInst!: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  // Runtime state
  private phase: GamePhase = 'title';
  private levelConfig!: LevelConfig;
  private blueUnits: RunnerUnit[] = [];
  private blueReserve = 0; // logical overflow beyond MAX_BLUE visible cap
  private redUnits: EnemyUnit[] = [];
  private brutes: BruteUnit[] = [];
  private gates: GateRuntime[] = [];
  private obstacles: ObstacleRuntime[] = [];

  // Stats for HUD & summary
  private peakBlueCount = 0;
  private levelCoinsEarned = 0;
  private enemiesDefeated = 0;
  private gateMultiplierHits = 0;
  private damageFlash = 0;
  private lastGateText = '';
  private lastGateSeq = 0;
  private hasDragged = false;

  // Juice & Timing
  private elapsed = 0;
  private lastFrameTime = 0;
  private frameId = 0;
  private disposed = false;
  private hitstopTimer = 0;
  private cameraShake = 0;
  private victoryDelayTimer = 0;
  private defeatDelayTimer = 0;
  private lastHudPush = 0;

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 15, 16);
  private camLook = new THREE.Vector3(0, 0.5, -14);

  // Input state
  private pointerDown = false;
  private pointerId: number | null = null;
  private lastPointerX = 0;
  private keysHeld = new Set<string>();

  // Cleanup helpers
  private disposableTextures: THREE.Texture[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];

  // Title demo timer
  private demoSpawnTimer = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudSnapshot) => void,
    onSaveUpdate: (save: SaveData) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onSaveUpdate = onSaveUpdate;

    this.save = loadSaveData();
    this.sound = new SoundEngine(this.save.muted);

    // Detect software WebGL (SwiftShader/llvmpipe) strictly for rendering cost
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Initialize shared blue materials so skin switches are instant
    const startSkin = getSkinById(this.save.selectedSkin);
    this.blueMaterials = {
      body: new THREE.MeshStandardMaterial({
        color: startSkin.bodyHex,
        roughness: startSkin.roughness,
        metalness: startSkin.metalness,
      }),
      head: new THREE.MeshStandardMaterial({
        color: startSkin.headHex,
        roughness: Math.max(0.15, startSkin.roughness - 0.1),
        metalness: startSkin.metalness,
      }),
      visor: new THREE.MeshStandardMaterial({
        color: startSkin.visorHex,
        emissive: startSkin.visorHex,
        emissiveIntensity: 0.45,
        roughness: 0.15,
        metalness: 0.35,
      }),
      crest: new THREE.MeshStandardMaterial({
        color: startSkin.crestHex,
        roughness: Math.max(0.18, startSkin.roughness - 0.05),
        metalness: Math.min(0.95, startSkin.metalness + 0.25),
      }),
    };

    this.contactShadowTex = createContactShadowTexture();
    this.disposableTextures.push(this.contactShadowTex);

    this.initRendererAndScene();
    this.initSwarmInstancedMeshes();
    this.initParticlePool();
    this.initPlayerGate();
    this.bindEvents();

    // Load the user's current saved level right onto the live background stage
    this.loadLevel(this.save.level, true);
    this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
    this.pushHud(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  private initRendererAndScene(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Studio RoomEnvironment reflection map on every device so metallic skins & gold gleam
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 260);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Three-point warm/cool outdoor daylight rig
    this.hemiLight = new THREE.HemisphereLight(0x99d1ff, 0x6d5a3b, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3d6, 2.35);
    this.keyLight.position.set(18, 30, 14);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    const d = 24;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0xcce4ff, 0.75);
    this.rimLight.position.set(-16, 14, -22);
    this.scene.add(this.rimLight);

    this.scene.add(this.worldGroup);
    this.scene.add(this.levelGroup);
    this.scene.add(this.fxGroup);
  }

  private initSwarmInstancedMeshes(): void {
    // Composite 4-part warrior geometries (pivoted at bottom center y=0)
    const bodyGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.68, 8);
    bodyGeo.translate(0, 0.34, 0);

    const headGeo = new THREE.SphereGeometry(0.24, 10, 8);
    headGeo.translate(0, 0.88, 0);

    const visorGeo = new THREE.BoxGeometry(0.32, 0.09, 0.14);
    visorGeo.translate(0, 0.9, -0.19);

    const crestGeo = new THREE.BoxGeometry(0.08, 0.2, 0.36);
    crestGeo.translate(0, 1.12, 0.02);

    this.disposableGeometries.push(bodyGeo, headGeo, visorGeo, crestGeo);

    // Blue Crowd
    this.blueBodyInst = new THREE.InstancedMesh(bodyGeo, this.blueMaterials.body, MAX_BLUE);
    this.blueHeadInst = new THREE.InstancedMesh(headGeo, this.blueMaterials.head, MAX_BLUE);
    this.blueVisorInst = new THREE.InstancedMesh(visorGeo, this.blueMaterials.visor, MAX_BLUE);
    this.blueCrestInst = new THREE.InstancedMesh(crestGeo, this.blueMaterials.crest, MAX_BLUE);

    for (const m of [this.blueBodyInst, this.blueHeadInst, this.blueVisorInst, this.blueCrestInst]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Red Enemy Crowd (distinct crimson armored palette with darker steel crests)
    const redBodyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.25 });
    const redHeadMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.25 });
    const redVisorMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.3,
    });
    const redCrestMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, roughness: 0.32, metalness: 0.72 });
    this.disposableMaterials.push(redBodyMat, redHeadMat, redVisorMat, redCrestMat);

    this.redBodyInst = new THREE.InstancedMesh(bodyGeo, redBodyMat, MAX_RED);
    this.redHeadInst = new THREE.InstancedMesh(headGeo, redHeadMat, MAX_RED);
    this.redVisorInst = new THREE.InstancedMesh(visorGeo, redVisorMat, MAX_RED);
    this.redCrestInst = new THREE.InstancedMesh(crestGeo, redCrestMat, MAX_RED);

    for (const m of [this.redBodyInst, this.redHeadInst, this.redVisorInst, this.redCrestInst]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  private initParticlePool(): void {
    const geo = new THREE.OctahedronGeometry(0.18, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.2,
    });
    this.disposableGeometries.push(geo);
    this.disposableMaterials.push(mat);

    this.particleInst = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.particleInst.count = MAX_PARTICLES;
    this.particleInst.frustumCulled = false;
    this.fxGroup.add(this.particleInst);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0,
        rotX: 0,
        rotY: 0,
        vRotX: 0,
        vRotY: 0,
        gravity: 16,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleInst.setMatrixAt(i, _mat4);
      this.particleInst.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleInst.instanceMatrix.needsUpdate = true;
    if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
  }

  private initPlayerGate(): void {
    // Player-controlled sliding directional redirector gate (composite 8-part assembly)
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35, metalness: 0.55 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.disposableMaterials.push(pillarMat, brassMat, glowMat);

    // Base sled runners
    const runnerGeo = new THREE.BoxGeometry(0.65, 0.22, 1.1);
    const leftRunner = new THREE.Mesh(runnerGeo, brassMat);
    leftRunner.position.set(-1.95, 0.11, 0);
    const rightRunner = new THREE.Mesh(runnerGeo, brassMat);
    rightRunner.position.set(1.95, 0.11, 0);
    this.playerGateGroup.add(leftRunner, rightRunner);

    // Vertical gate stanchions
    const postGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.9, 10);
    const leftPost = new THREE.Mesh(postGeo, pillarMat);
    leftPost.position.set(-1.95, 1.05, 0);
    leftPost.castShadow = !this.isSoftwareGl;
    const rightPost = new THREE.Mesh(postGeo, pillarMat);
    rightPost.position.set(1.95, 1.05, 0);
    rightPost.castShadow = !this.isSoftwareGl;
    this.playerGateGroup.add(leftPost, rightPost);

    // Brass top caps
    const capGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const leftCap = new THREE.Mesh(capGeo, brassMat);
    leftCap.position.set(-1.95, 2.05, 0);
    const rightCap = new THREE.Mesh(capGeo, brassMat);
    rightCap.position.set(1.95, 2.05, 0);
    this.playerGateGroup.add(leftCap, rightCap);

    // Curved energy arch bar connecting pillars
    const barGeo = new THREE.BoxGeometry(4.1, 0.22, 0.26);
    const topBar = new THREE.Mesh(barGeo, glowMat);
    topBar.position.set(0, 1.95, 0);
    this.playerGateGroup.add(topBar);

    // Central chevron directional pointer crest atop the arch
    const pointerGeo = new THREE.ConeGeometry(0.38, 0.85, 4);
    pointerGeo.rotateX(-Math.PI / 2);
    const pointerMesh = new THREE.Mesh(pointerGeo, brassMat);
    pointerMesh.position.set(0, 2.38, -0.35);
    this.playerGateGroup.add(pointerMesh);

    // Translucent forward flow ribbon guiding the player's aim toward ×2 / ×3 / ×5 gates
    this.flowArrowTex = createFlowArrowTexture(this.maxAniso);
    this.disposableTextures.push(this.flowArrowTex);
    const ribbonGeo = new THREE.PlaneGeometry(3.2, 10.5);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = new THREE.MeshBasicMaterial({
      map: this.flowArrowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.flowRibbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    this.flowRibbonMesh.position.set(0, 0.08, -5.8);
    this.playerGateGroup.add(this.flowRibbonMesh);

    this.scene.add(this.playerGateGroup);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
  }

  private buildEnvironment(cfg: LevelConfig): void {
    this.clearGroup(this.worldGroup);
    this.bannerMeshes = [];
    this.clouds = [];

    const biome = BIOMES[cfg.biomeIndex];

    // Sky gradient background & horizon fog
    const skyTex = createSkyGradientTexture(biome);
    this.scene.background = skyTex;
    this.scene.fog = new THREE.Fog(biome.fogHex, 48, 175);

    this.keyLight.color.setHex(biome.sunHex);
    this.keyLight.intensity = biome.sunIntensity;
    this.hemiLight.color.setHex(biome.hemiSky);
    this.hemiLight.groundColor.setHex(biome.hemiGround);

    const bridgeW = cfg.bridgeWidth;
    const bridgeLen = cfg.length + 34;
    const centerZ = -cfg.length * 0.5 + 2;

    // 1. Stone Bridge Deck
    const roadTex = createRoadTexture(biome, this.maxAniso);
    roadTex.repeat.set(1, Math.round(bridgeLen / 12));
    const deckGeo = new THREE.BoxGeometry(bridgeW, 1.4, bridgeLen);
    const deckMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.82,
      metalness: 0.05,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, -0.7, centerZ);
    deck.receiveShadow = true;
    this.worldGroup.add(deck);

    // 2. Beveled Side Parapets & Support Pillars
    const parapetMat = new THREE.MeshStandardMaterial({
      color: biome.parapetHex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const brassTrimMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.35,
      metalness: 0.65,
    });

    const wallGeo = new THREE.BoxGeometry(0.95, 1.35, bridgeLen);
    const leftWall = new THREE.Mesh(wallGeo, parapetMat);
    leftWall.position.set(-bridgeW * 0.5 - 0.42, 0.05, centerZ);
    leftWall.receiveShadow = true;
    leftWall.castShadow = !this.isSoftwareGl;
    const rightWall = leftWall.clone();
    rightWall.position.x = bridgeW * 0.5 + 0.42;
    this.worldGroup.add(leftWall, rightWall);

    // Stone bridge piers dropping into the river moat + fluttering banners along the bridge
    const pierGeo = new THREE.BoxGeometry(1.5, 10, 2.2);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 3.6, 6);
    const bannerGeo = new THREE.PlaneGeometry(1.15, 2.1, 1, 3);
    bannerGeo.translate(0.58, -1.05, 0);
    const blueBannerMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65, side: THREE.DoubleSide });
    const redBannerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, side: THREE.DoubleSide });

    for (let z = 6; z >= -cfg.length - 6; z -= 14) {
      const lp = new THREE.Mesh(pierGeo, parapetMat);
      lp.position.set(-bridgeW * 0.5 - 0.2, -5.7, z);
      const rp = lp.clone();
      rp.position.x = bridgeW * 0.5 + 0.2;
      this.worldGroup.add(lp, rp);

      // Banner poles (blue near player side, red near enemy base)
      const isEnemyHalf = z < -cfg.length * 0.55;
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(poleGeo, brassTrimMat);
        pole.position.set(side * (bridgeW * 0.5 + 0.45), 2.35, z);
        this.worldGroup.add(pole);

        const banner = new THREE.Mesh(bannerGeo, isEnemyHalf ? redBannerMat : blueBannerMat);
        banner.position.set(side * (bridgeW * 0.5 + 0.45), 3.9, z);
        banner.userData.phase = z * 0.35 + side;
        this.worldGroup.add(banner);
        this.bannerMeshes.push(banner);
      }
    }

    // 3. Sparkling River / Moat beneath the bridge
    this.waterTex = createWaterTexture(this.maxAniso);
    const waterGeo = new THREE.PlaneGeometry(240, 280);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: biome.waterHex,
      map: this.waterTex,
      roughness: 0.18,
      metalness: 0.35,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, -6.5, centerZ);
    this.worldGroup.add(water);

    // 4. Rolling Outdoor Valley Banks (left & right natural perimeters)
    const grassBump = createGrassBumpTexture(this.maxAniso);
    const bankMat = new THREE.MeshStandardMaterial({
      color: biome.groundHex,
      bumpMap: grassBump,
      bumpScale: 0.18,
      roughness: 0.9,
      metalness: 0.0,
    });
    const hillMat = new THREE.MeshStandardMaterial({
      color: biome.hillHex,
      roughness: 0.92,
      metalness: 0.0,
    });

    const bankGeo = new THREE.BoxGeometry(92, 6, 260);
    const leftBank = new THREE.Mesh(bankGeo, bankMat);
    leftBank.position.set(-62, -6.6, centerZ);
    const rightBank = leftBank.clone();
    rightBank.position.x = 62;
    this.worldGroup.add(leftBank, rightBank);

    // Rolling distant hills (low-poly sculpted silhouettes)
    const hillGeo = new THREE.DodecahedronGeometry(1, 1);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const hill = new THREE.Mesh(hillGeo, hillMat);
      const sx = 12 + (i % 4) * 5;
      const sy = 6 + (i % 3) * 4.5;
      const sz = 14 + (i % 5) * 4;
      hill.scale.set(sx, sy, sz);
      hill.position.set(side * (32 + (i % 3) * 18), -3.5 + sy * 0.15, 22 - i * 11);
      hill.rotation.y = i * 0.8;
      this.worldGroup.add(hill);
    }

    // 5. Instanced Pine/Cypress Trees & Boulders with ±15% tint/scale variation
    const treeCount = 72;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const crownGeo = new THREE.ConeGeometry(1.6, 4.4, 7);
    crownGeo.translate(0, 3.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9, metalness: 0 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

    const baseTreeColor = new THREE.Color(biome.treeHex);
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (19 + ((i * 7) % 24));
      const tz = 18 - (i / treeCount) * (bridgeLen + 55) + ((i * 3) % 7);
      const s = 0.85 + ((i * 19) % 30) / 100; // ±15% scale variation
      _pos.set(tx, -3.6, tz);
      _quat.setFromEuler(_euler.set(0, i * 1.1, 0));
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);
      trunks.setMatrixAt(i, _mat4);
      crowns.setMatrixAt(i, _mat4);

      const tint = 0.88 + ((i * 13) % 25) / 100;
      _color.copy(baseTreeColor).multiplyScalar(tint);
      crowns.setColorAt(i, _color);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.worldGroup.add(trunks, crowns);

    // 6. Stylized Drifting Sunlit Clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      emissive: 0xffffff,
      emissiveIntensity: 0.14,
    });
    const puffGeo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.scale.set(2.4 + (p === 1 ? 1.4 : 0), 1.3 + (p === 1 ? 0.6 : 0), 1.8);
        puff.position.set((p - 1) * 2.4, p === 1 ? 0.45 : 0, 0);
        cg.add(puff);
      }
      cg.position.set(-48 + (i * 17) % 96, 22 + (i % 3) * 4.5, -i * 18 + 8);
      this.worldGroup.add(cg);
      this.clouds.push(cg);
    }
  }

  private buildEnemyBase(cfg: LevelConfig): void {
    this.clearGroup(this.baseGroup);
    this.baseGroup.visible = true;
    this.baseDestroyed = false;
    this.baseHitFlash = 0;
    this.baseShake = 0;

    const wallTex = createStoneWallTexture('#8b403c', '#451a18', this.maxAniso);
    const stoneMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.78,
      metalness: 0.12,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    this.baseKeepMat = stoneMat;
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.25 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.85 });

    // Contact shadow plane
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 11),
      new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.03;
    this.baseGroup.add(shadowPlane);

    // 1. Stepped plinth foundation
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.9, 7.6), ironMat);
    plinth.position.y = 0.45;
    plinth.receiveShadow = true;
    this.baseGroup.add(plinth);

    // 2. Main curtain wall / keep body
    const keep = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.2, 5.8), stoneMat);
    keep.position.y = 3.4;
    keep.castShadow = !this.isSoftwareGl;
    keep.receiveShadow = true;
    this.baseGroup.add(keep);

    // 3. Central arched iron portcullis gate
    const gateRecess = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 3.6, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x1e0909, roughness: 0.95 }),
    );
    gateRecess.position.set(0, 2.2, 2.8);
    this.baseGroup.add(gateRecess);

    // Portcullis iron bars
    for (let b = -1.3; b <= 1.3; b += 0.65) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.5, 6), ironMat);
      bar.position.set(b, 2.2, 3.02);
      this.baseGroup.add(bar);
    }

    // 4. Twin flanking corner turrets with crenellations & conical roofs
    for (const side of [-1, 1]) {
      const tx = side * 5.6;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.15, 7.4, 12), stoneMat);
      tower.position.set(tx, 4.1, 1.8);
      tower.castShadow = !this.isSoftwareGl;
      this.baseGroup.add(tower);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 1.95, 0.6, 12), ironMat);
      collar.position.set(tx, 7.9, 1.8);
      this.baseGroup.add(collar);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.4, 12), roofMat);
      roof.position.set(tx, 9.8, 1.8);
      roof.castShadow = !this.isSoftwareGl;
      this.baseGroup.add(roof);

      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), goldMat);
      finial.position.set(tx, 11.6, 1.8);
      this.baseGroup.add(finial);
    }

    // 5. Central Watchtower Keep + Glowing Core Beacon + Rotating Energy Ring
    const centralTower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.8, 4.2), stoneMat);
    centralTower.position.set(0, 7.6, -0.3);
    centralTower.castShadow = !this.isSoftwareGl;
    this.baseGroup.add(centralTower);

    this.baseCoreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.25, 0),
      new THREE.MeshStandardMaterial({
        color: 0xff4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.3,
      }),
    );
    this.baseCoreMesh.position.set(0, 11.1, -0.3);
    this.baseGroup.add(this.baseCoreMesh);

    this.baseRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(2.0, 0.14, 10, 28),
      goldMat,
    );
    this.baseRingMesh.position.set(0, 11.1, -0.3);
    this.baseRingMesh.rotation.x = Math.PI / 3;
    this.baseGroup.add(this.baseRingMesh);

    this.baseGroup.position.set(0, 0, -cfg.length);
    this.levelGroup.add(this.baseGroup);
  }

  private buildGateVisual(spec: GateSpec): GateRuntime {
    const label =
      spec.op === 'mul'
        ? `×${spec.value}`
        : spec.op === 'add'
          ? `+${spec.value}`
          : spec.op === 'sub'
            ? `−${spec.value}`
            : `÷${spec.value}`;

    const isPositive = spec.op === 'mul' || spec.op === 'add';
    const isSuper = spec.op === 'mul' && spec.value >= 5;

    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: isSuper ? 0xf59e0b : isPositive ? 0x1e40af : 0x7f1d1d,
      roughness: isSuper ? 0.22 : 0.35,
      metalness: isSuper ? 0.85 : 0.6,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
      metalness: 0.35,
    });

    const halfW = spec.width * 0.5;

    // Grounded plinth bases
    const plinthGeo = new THREE.BoxGeometry(0.65, 0.38, 0.85);
    const lp = new THREE.Mesh(plinthGeo, plinthMat);
    lp.position.set(-halfW, 0.19, 0);
    const rp = lp.clone();
    rp.position.x = halfW;
    group.add(lp, rp);

    // Vertical gate stanchions
    const postGeo = new THREE.CylinderGeometry(0.2, 0.25, 3.6, 10);
    const leftPost = new THREE.Mesh(postGeo, frameMat);
    leftPost.position.set(-halfW, 2.0, 0);
    leftPost.castShadow = !this.isSoftwareGl;
    const rightPost = leftPost.clone();
    rightPost.position.x = halfW;
    group.add(leftPost, rightPost);

    // Top lintel crossbar
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.65, 0.42, 0.5), frameMat);
    topBar.position.set(0, 3.9, 0);
    topBar.castShadow = !this.isSoftwareGl;
    group.add(topBar);

    // Glowing high-res multiplier signage panel
    const tex = createGatePanelTexture(label, spec.op, spec.value, this.maxAniso);
    const panelGeo = new THREE.PlaneGeometry(spec.width - 0.32, 3.05);
    const panelMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const panelMesh = new THREE.Mesh(panelGeo, panelMat);
    panelMesh.position.set(0, 2.05, 0);
    panelMesh.renderOrder = 2;
    group.add(panelMesh);

    // Crown diamond finial for ×5 super gates
    if (isSuper) {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.95,
          roughness: 0.12,
          metalness: 0.65,
        }),
      );
      crystal.position.set(0, 4.55, 0);
      group.add(crystal);
    }

    group.position.set(spec.x, 0, spec.z);
    this.levelGroup.add(group);

    return {
      spec,
      group,
      panelMesh,
      baseX: spec.x,
      x: spec.x,
      pulse: 0,
      triggeredCount: 0,
      label,
    };
  }

  private createBruteMesh(maxHp: number): { group: THREE.Group; hpFill: THREE.Mesh; ringMesh: THREE.Mesh } {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.42, metalness: 0.32 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.78 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf97316,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });

    // Contact shadow
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.6),
      new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, depthWrite: false, opacity: 0.5 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    g.add(shadow);

    // Telegraph ring
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.38, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.05;
    g.add(ringMesh);

    // Heavy torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.65, 10), bodyMat);
    torso.position.y = 0.88;
    torso.castShadow = !this.isSoftwareGl;
    g.add(torso);

    // Shoulder pauldrons
    for (const s of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), armorMat);
      pauldron.position.set(s * 0.92, 1.55, 0);
      g.add(pauldron);
    }

    // Head + horns + visor
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), bodyMat);
    head.position.y = 2.08;
    head.castShadow = !this.isSoftwareGl;
    g.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.25), glowMat);
    visor.position.set(0, 2.12, 0.45);
    g.add(visor);

    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 6), armorMat);
      horn.position.set(s * 0.44, 2.52, 0.05);
      horn.rotation.z = -s * 0.52;
      g.add(horn);
    }

    // World-space miniature HP bar above Brute
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.26),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }),
    );
    bg.position.set(0, 3.05, 0);
    g.add(bg);

    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
    );
    hpFill.position.set(0, 3.05, 0.02);
    g.add(hpFill);

    // Keep track of maxHp cleanly in userData
    g.userData.maxHp = maxHp;

    return { group: g, hpFill, ringMesh };
  }

  public loadLevel(levelNum: number, stayOnTitle = false): void {
    this.levelConfig = generateLevel(levelNum);
    this.clearGroup(this.levelGroup);

    this.buildEnvironment(this.levelConfig);
    this.buildEnemyBase(this.levelConfig);

    // Reset runtime arrays
    this.blueUnits = [];
    this.blueReserve = 0;
    this.redUnits = [];
    this.brutes = [];
    this.gates = [];
    this.obstacles = [];

    this.baseMaxHp = this.levelConfig.baseHp;
    this.baseHp = this.levelConfig.baseHp;
    this.baseSpawnAccum = 0;

    this.levelCoinsEarned = 0;
    this.enemiesDefeated = 0;
    this.gateMultiplierHits = 0;
    this.damageFlash = 0;
    this.victoryDelayTimer = 0;
    this.defeatDelayTimer = 0;
    this.hitstopTimer = 0;
    this.cameraShake = 0;

    this.playerX = 0;
    this.targetPlayerX = 0;
    this.playerTilt = 0;
    this.swarmCenterZ = -2;
    this.swarmCenterX = 0;

    // Build Gates
    for (const gs of this.levelConfig.gates) {
      this.gates.push(this.buildGateVisual(gs));
    }

    // Build Stone Divider Pillars
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.18 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.75 });
    for (const obs of this.levelConfig.obstacles) {
      const og = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), pillarMat);
      body.position.y = obs.height * 0.5;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(obs.width + 0.24, 0.24, obs.depth + 0.24), capMat);
      cap.position.y = obs.height + 0.12;
      og.add(body, cap);
      og.position.set(obs.x, 0, obs.z);
      this.levelGroup.add(og);
      this.obstacles.push({
        x: obs.x,
        z: obs.z,
        halfW: obs.width * 0.5 + 0.35,
        halfD: obs.depth * 0.5 + 0.35,
        mesh: og,
      });
    }

    // Spawn initial Red Enemy Waves
    for (const w of this.levelConfig.waves) {
      for (let i = 0; i < w.count; i++) {
        if (this.redUnits.length >= MAX_RED) break;
        const rx = THREE.MathUtils.clamp(w.x + (Math.random() - 0.5) * w.spreadX, -6.1, 6.1);
        const rz = w.z + (Math.random() - 0.5) * w.spreadZ;
        this.redUnits.push({
          x: rx,
          z: rz,
          vx: 0,
          vz: 0,
          phase: Math.random() * Math.PI * 2,
          scalePop: 0.1,
          hp: 1,
          maxHp: 1,
          alerted: false,
        });
      }

      if (w.brute) {
        const bHp = w.bruteHp ?? 10;
        const mesh = this.createBruteMesh(bHp);
        mesh.group.position.set(w.x, 0, w.z);
        this.levelGroup.add(mesh.group);
        this.brutes.push({
          group: mesh.group,
          hpFill: mesh.hpFill,
          ringMesh: mesh.ringMesh,
          x: w.x,
          z: w.z,
          hp: bHp,
          maxHp: bHp,
          phase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          smashTimer: 0,
          alerted: false,
        });
      }
    }

    // Spawn starting Blue Crowd from upgrade stats
    const fx = computeUpgradeEffects(this.save.upgrades);
    const startTotal = stayOnTitle ? 14 : fx.startCount;
    for (let i = 0; i < startTotal; i++) {
      this.spawnBlueUnit((Math.random() - 0.5) * 2.8, 0.5 - Math.random() * 2.5, 0.25);
    }
    this.peakBlueCount = this.getTotalBlueCount();

    this.playerGateGroup.position.set(0, 0, -4);
    this.playerGateGroup.rotation.y = 0;
    this.playerGateGroup.visible = true;

    this.phase = stayOnTitle ? 'title' : 'playing';
    this.pushHud(true);
  }

  private getTotalBlueCount(): number {
    return this.blueUnits.length + this.blueReserve;
  }

  private spawnBlueUnit(x: number, z: number, initialPop = 0.2, inheritedPassed?: Set<string>): void {
    if (this.blueUnits.length >= MAX_BLUE) {
      this.blueReserve += 1;
      return;
    }
    const clampedX = THREE.MathUtils.clamp(x, -this.levelConfig.bridgeWidth * 0.5 + 0.75, this.levelConfig.bridgeWidth * 0.5 - 0.75);
    this.blueUnits.push({
      x: clampedX,
      z,
      vx: 0,
      vz: 0,
      phase: Math.random() * Math.PI * 2,
      scalePop: initialPop,
      passedGates: inheritedPassed ? new Set(inheritedPassed) : new Set(),
    });
  }

  private emitParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed = 6,
    size = 0.85,
    gravity = 16,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.5;
      p.y = y + Math.random() * 0.4;
      p.z = z + (Math.random() - 0.5) * 0.5;
      p.vx = Math.cos(angle) * spd;
      p.vy = speed * (0.55 + Math.random() * 0.75);
      p.vz = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 0.42 + Math.random() * 0.35;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.vRotX = (Math.random() - 0.5) * 12;
      p.vRotY = (Math.random() - 0.5) * 12;
      p.gravity = gravity;
      p.color.setHex(hex);
      this.particleInst.setColorAt(this.particleCursor === 0 ? MAX_PARTICLES - 1 : this.particleCursor - 1, p.color);
    }
    if (this.particleInst.instanceColor) {
      this.particleInst.instanceColor.needsUpdate = true;
    }
  }

  // ---- Public API for React UI ----

  public startGame(): void {
    this.sound.unlock();
    this.sound.playStart();
    this.loadLevel(this.save.level, false);
    this.phase = 'playing';
    this.pushHud(true);
  }

  public nextLevel(): void {
    this.sound.unlock();
    this.sound.playStart();
    this.loadLevel(this.save.level, false);
    this.phase = 'playing';
    this.pushHud(true);
  }

  public retryLevel(): void {
    this.sound.unlock();
    this.sound.playStart();
    this.loadLevel(this.save.level, false);
    this.phase = 'playing';
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keysHeld.clear();
      this.pointerDown = false;
      this.pushHud(true);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameTime = performance.now();
      this.pushHud(true);
    }
  }

  public returnToTitle(): void {
    this.keysHeld.clear();
    this.pointerDown = false;
    this.loadLevel(this.save.level, true);
    this.phase = 'title';
    this.pushHud(true);
  }

  public toggleMute(): void {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.save.muted = next;
    saveSaveData(this.save);
    this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
    this.pushHud(true);
  }

  public selectOrBuySkin(id: SkinId): boolean {
    this.sound.unlock();
    const def = SKINS.find((s) => s.id === id);
    if (!def) return false;

    if (!this.save.unlockedSkins.includes(id)) {
      if (this.save.coins < def.cost) return false;
      this.save.coins -= def.cost;
      this.save.unlockedSkins.push(id);
      this.sound.playPurchase();
    } else {
      this.sound.playCoin();
    }

    this.save.selectedSkin = id;
    this.applySkinToMaterials(id);
    saveSaveData(this.save);
    this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
    this.pushHud(true);
    return true;
  }

  public buyUpgrade(key: UpgradeKey): boolean {
    this.sound.unlock();
    const def = UPGRADES.find((u) => u.key === key);
    if (!def) return false;
    const cur = this.save.upgrades[key];
    if (cur >= def.maxLevel) return false;
    const cost = getUpgradeCost(def, cur);
    if (this.save.coins < cost) return false;

    this.save.coins -= cost;
    this.save.upgrades[key] = cur + 1;
    this.sound.playPurchase();
    saveSaveData(this.save);
    this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
    this.pushHud(true);
    return true;
  }

  private applySkinToMaterials(id: SkinId): void {
    const skin = getSkinById(id);
    this.blueMaterials.body.color.setHex(skin.bodyHex);
    this.blueMaterials.body.roughness = skin.roughness;
    this.blueMaterials.body.metalness = skin.metalness;

    this.blueMaterials.head.color.setHex(skin.headHex);
    this.blueMaterials.head.roughness = Math.max(0.15, skin.roughness - 0.1);
    this.blueMaterials.head.metalness = skin.metalness;

    this.blueMaterials.visor.color.setHex(skin.visorHex);
    this.blueMaterials.visor.emissive.setHex(skin.visorHex);

    this.blueMaterials.crest.color.setHex(skin.crestHex);
    this.blueMaterials.crest.metalness = Math.min(0.95, skin.metalness + 0.25);
  }

  // ---- Input Binding ----

  private onPointerDown = (e: PointerEvent) => {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.pointerDown = true;
    this.pointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.hasDragged = true;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDown || e.pointerId !== this.pointerId || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const vw = Math.max(320, this.container.clientWidth || window.innerWidth);
    const maxOffset = this.levelConfig.bridgeWidth * 0.5 - 1.9;
    this.targetPlayerX = THREE.MathUtils.clamp(
      this.targetPlayerX + (dx / vw) * (this.levelConfig.bridgeWidth * 1.45),
      -maxOffset,
      maxOffset,
    );
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) {
      this.pointerDown = false;
      this.pointerId = null;
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('[role="dialog"]') || document.querySelector('[role="dialog"]'))) {
        return;
      }
      if (this.phase === 'title') this.startGame();
      else if (this.phase === 'victory') this.nextLevel();
      else if (this.phase === 'defeat') this.retryLevel();
      return;
    }
    this.keysHeld.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private onBlur = () => {
    this.keysHeld.clear();
    this.pointerDown = false;
    this.pointerId = null;
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  // ---- Main Simulation Loop ----

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.elapsed += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    } else if (this.phase === 'playing') {
      this.updatePlaying(dt);
    } else if (this.phase === 'title') {
      this.updateTitleShowcase(dt);
    } else if (this.phase === 'victory' || this.phase === 'defeat') {
      this.updateAmbientAndParticles(dt);
    }

    this.updateCamera(dt);
    this.syncInstancedMeshes();

    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHudPush > 75) {
      this.pushHud(false);
    }

    this.scheduleNextFrame();
  };

  private updateAmbientAndParticles(dt: number): void {
    // Scroll water & flow chevron texture
    if (this.waterTex) this.waterTex.offset.y -= dt * 0.25;
    if (this.flowArrowTex) this.flowArrowTex.offset.y -= dt * 2.2;

    // Gentle fluttering bridge banners
    for (let i = 0; i < this.bannerMeshes.length; i++) {
      const b = this.bannerMeshes[i];
      const ph = b.userData.phase as number;
      b.rotation.y = Math.sin(this.elapsed * 3.2 + ph) * 0.24;
    }

    // Drifting clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.position.x += dt * (0.65 + (i % 3) * 0.25);
      if (c.position.x > 65) c.position.x = -65;
    }

    // Animate Enemy Base crystal beacon
    if (!this.baseDestroyed && this.baseCoreMesh && this.baseRingMesh) {
      this.baseCoreMesh.rotation.y += dt * 1.4;
      this.baseCoreMesh.position.y = 11.1 + Math.sin(this.elapsed * 2.5) * 0.25;
      this.baseRingMesh.rotation.z += dt * 1.1;
    }

    // Decaying damage flash & camera shake
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.6);

    // Update particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleInst.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.rotX += p.vRotX * dt;
      p.rotY += p.vRotY * dt;
      const t = 1 - p.life / p.maxLife;
      const s = p.size * t;
      _pos.set(p.x, p.y, p.z);
      _quat.setFromEuler(_euler.set(p.rotX, p.rotY, 0));
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleInst.setMatrixAt(i, _mat4);
    }
    if (dirty) {
      this.particleInst.instanceMatrix.needsUpdate = true;
    }
  }

  private updateTitleShowcase(dt: number): void {
    this.updateAmbientAndParticles(dt);

    // Smoothly oscillate moving gates & sway the showcase blue crowd gently forward
    for (const g of this.gates) {
      if (g.spec.movable) {
        const range = g.spec.moveRange ?? 3.6;
        const speed = g.spec.moveSpeed ?? 1.0;
        const phase = g.spec.movePhase ?? 0;
        g.x = g.baseX + Math.sin(this.elapsed * speed + phase) * range;
        g.group.position.x = g.x;
      }
    }

    // Gentle marching animation on title screen blue units
    this.demoSpawnTimer += dt;
    const targetGateX = Math.sin(this.elapsed * 0.85) * 3.1;
    this.playerX = THREE.MathUtils.damp(this.playerX, targetGateX, 3.5, dt);
    this.playerGateGroup.position.set(this.playerX, 0, -4.5);

    for (let i = 0; i < this.blueUnits.length; i++) {
      const u = this.blueUnits[i];
      u.phase += dt * 9;
      u.scalePop = THREE.MathUtils.damp(u.scalePop, 1, 8, dt);
      const laneX = this.playerX + Math.sin(i * 1.9 + this.elapsed * 0.7) * 2.2;
      u.x = THREE.MathUtils.damp(u.x, laneX, 4, dt);
      u.z = -1.2 - (i % 5) * 0.85 + Math.sin(this.elapsed * 1.5 + i) * 0.25;
    }

    for (let i = 0; i < this.redUnits.length; i++) {
      this.redUnits[i].phase += dt * 7;
      this.redUnits[i].scalePop = THREE.MathUtils.damp(this.redUnits[i].scalePop, 1, 8, dt);
    }
  }

  private updatePlaying(dt: number): void {
    this.updateAmbientAndParticles(dt);

    const fx = computeUpgradeEffects(this.save.upgrades);
    const halfBridge = this.levelConfig.bridgeWidth * 0.5 - 0.8;
    const maxGateX = this.levelConfig.bridgeWidth * 0.5 - 1.9;

    // 1. Keyboard steering
    let keyDir = 0;
    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) keyDir -= 1;
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) keyDir += 1;
    if (keyDir !== 0) {
      this.hasDragged = true;
      this.targetPlayerX = THREE.MathUtils.clamp(this.targetPlayerX + keyDir * 13.5 * dt, -maxGateX, maxGateX);
    }

    // Smooth player gate sliding & directional tilt
    const prevPlayerX = this.playerX;
    this.playerX = THREE.MathUtils.damp(this.playerX, this.targetPlayerX, 13, dt);
    const lateralVel = (this.playerX - prevPlayerX) / dt;
    this.playerTilt = THREE.MathUtils.damp(this.playerTilt, THREE.MathUtils.clamp(-lateralVel * 0.032, -0.35, 0.35), 11, dt);

    // 2. Oscillating moving gates
    for (const g of this.gates) {
      if (g.spec.movable) {
        const range = g.spec.moveRange ?? 3.6;
        const speed = g.spec.moveSpeed ?? 1.0;
        const phase = g.spec.movePhase ?? 0;
        g.x = g.baseX + Math.sin(this.elapsed * speed + phase) * range;
        g.group.position.x = g.x;
      }
      if (g.pulse > 0) {
        g.pulse = Math.max(0, g.pulse - dt * 3.8);
        const s = 1 + g.pulse * 0.14;
        g.group.scale.set(s, 1 + g.pulse * 0.08, s);
      }
    }

    // 3. Recompute blue crowd centroid & handle reserve materialization
    while (this.blueReserve > 0 && this.blueUnits.length < MAX_BLUE) {
      this.blueReserve -= 1;
      this.spawnBlueUnit(
        this.swarmCenterX + (Math.random() - 0.5) * 3.2,
        this.swarmCenterZ + 1.2 + Math.random() * 1.4,
        0.5,
      );
    }

    let sumZ = 0;
    let sumX = 0;
    const count = this.blueUnits.length;
    for (let i = 0; i < count; i++) {
      sumZ += this.blueUnits[i].z;
      sumX += this.blueUnits[i].x;
    }
    if (count > 0) {
      this.swarmCenterZ = THREE.MathUtils.damp(this.swarmCenterZ, sumZ / count, 8, dt);
      this.swarmCenterX = THREE.MathUtils.damp(this.swarmCenterX, sumX / count, 6, dt);
    }

    // Place the player's directional redirector gate just ahead of the rushing crowd
    const gateZ = Math.max(-this.levelConfig.length + 5.5, this.swarmCenterZ - 3.6);
    this.playerGateGroup.position.set(this.playerX, 0, gateZ);
    this.playerGateGroup.rotation.y = this.playerTilt;
    this.playerGateGroup.visible = !this.baseDestroyed && count > 0;

    // 4. Advance blue runners forward & steer toward player's gate direction
    const runSpeed = 9.4 * fx.speedMultiplier;
    const baseFrontZ = -this.levelConfig.length + 4.3;

    // Keep track of clones to add AFTER the loop so we don't mutate during iteration
    const pendingSpawns: { x: number; z: number; passed: Set<string> }[] = [];
    const removeBlue = new Set<number>();

    for (let i = 0; i < this.blueUnits.length; i++) {
      const u = this.blueUnits[i];
      u.phase += dt * (11.5 + fx.speedMultiplier * 2.5);
      u.scalePop = THREE.MathUtils.damp(u.scalePop, 1, 9, dt);

      // Steer strongly toward player gate X
      const pull = (this.playerX - u.x) * 4.4;
      u.vx = THREE.MathUtils.damp(u.vx, pull, 6.5, dt);
      u.vz = THREE.MathUtils.damp(u.vz, -runSpeed, 6, dt);

      u.x += u.vx * dt;
      u.z += u.vz * dt;

      // Soft obstacle deflection
      for (let oi = 0; oi < this.obstacles.length; oi++) {
        const ob = this.obstacles[oi];
        const dx = u.x - ob.x;
        const dz = u.z - ob.z;
        if (Math.abs(dx) < ob.halfW && Math.abs(dz) < ob.halfD) {
          u.x += dx >= 0 ? ob.halfW - dx + 0.15 : -(ob.halfW + dx + 0.15);
        }
      }

      // Bridge rails clamp
      if (u.x < -halfBridge) u.x = -halfBridge;
      if (u.x > halfBridge) u.x = halfBridge;

      // Gate crossing check (×2, ×3, ×5, +N, −N, ÷2)
      for (let gi = 0; gi < this.gates.length; gi++) {
        const g = this.gates[gi];
        if (u.passedGates.has(g.spec.id)) continue;
        if (Math.abs(u.z - g.spec.z) < 0.72 && Math.abs(u.x - g.x) < g.spec.width * 0.52) {
          u.passedGates.add(g.spec.id);
          g.pulse = 1;
          g.triggeredCount += 1;

          if (g.spec.op === 'mul') {
            const clones = Math.max(1, g.spec.value - 1);
            for (let c = 0; c < clones; c++) {
              pendingSpawns.push({
                x: u.x + (Math.random() - 0.5) * 1.4,
                z: u.z + (Math.random() - 0.5) * 0.9,
                passed: u.passedGates,
              });
            }
            if (g.triggeredCount === 1) {
              this.gateMultiplierHits += 1;
              this.lastGateText = g.label;
              this.lastGateSeq += 1;
              this.sound.playGateMultiply(g.spec.value);
              this.emitParticles(g.x, 1.8, g.spec.z, 18, g.spec.value >= 5 ? 0xfacc15 : 0x38bdf8, 8.5, 1.05, 12);
            } else if (g.triggeredCount % 8 === 0) {
              this.sound.playGateMultiply(g.spec.value);
              this.emitParticles(u.x, 1.2, u.z, 5, 0x7dd3fc, 5.5, 0.75, 12);
            }
          } else if (g.spec.op === 'add') {
            // Only the first crossing adds the flat bonus batch cleanly
            if (g.triggeredCount === 1) {
              for (let c = 0; c < g.spec.value; c++) {
                pendingSpawns.push({
                  x: g.x + (Math.random() - 0.5) * (g.spec.width * 0.75),
                  z: g.spec.z - Math.random() * 1.1,
                  passed: u.passedGates,
                });
              }
              this.gateMultiplierHits += 1;
              this.lastGateText = g.label;
              this.lastGateSeq += 1;
              this.sound.playGateMultiply(2);
              this.emitParticles(g.x, 1.8, g.spec.z, 14, 0x34d399, 7, 0.95, 12);
            }
          } else if (g.spec.op === 'sub') {
            if (g.triggeredCount <= g.spec.value) {
              removeBlue.add(i);
              this.emitParticles(u.x, 0.9, u.z, 5, 0xef4444, 5, 0.75, 15);
            }
            if (g.triggeredCount === 1) {
              this.lastGateText = g.label;
              this.lastGateSeq += 1;
              this.sound.playGatePenalty();
            }
          } else if (g.spec.op === 'div') {
            // Divide removes every second crossing runner
            if (g.triggeredCount % 2 === 0) {
              removeBlue.add(i);
              this.emitParticles(u.x, 0.9, u.z, 5, 0xef4444, 5, 0.75, 15);
            }
            if (g.triggeredCount === 1) {
              this.lastGateText = g.label;
              this.lastGateSeq += 1;
              this.sound.playGatePenalty();
            }
          }
        }
      }

      // Enemy Base Siege Impact!
      if (!this.baseDestroyed && u.z <= baseFrontZ) {
        removeBlue.add(i);
        const dmg = fx.damageMultiplier;
        this.baseHp = Math.max(0, this.baseHp - dmg);
        this.baseHitFlash = 1;
        this.baseShake = 0.45;
        this.damageFlash = 0.35;
        this.cameraShake = Math.min(0.42, this.cameraShake + 0.08);
        this.sound.playBaseHit();
        this.emitParticles(u.x, 1.3, baseFrontZ - 0.3, 6, 0xf97316, 7.5, 0.95, 18);
        this.emitParticles(u.x, 1.0, baseFrontZ - 0.3, 4, 0x3b82f6, 5.5, 0.7, 16);

        if (this.baseHp <= 0) {
          this.triggerBaseExplosion();
          break;
        }
      }
    }

    // 5. Simple fast swarm separation between neighbors (sampled stride for 60fps!)
    const nBlue = this.blueUnits.length;
    for (let i = 0; i < nBlue; i++) {
      if (removeBlue.has(i)) continue;
      const a = this.blueUnits[i];
      const checks = Math.min(8, nBlue);
      for (let k = 1; k <= checks; k++) {
        const j = (i + k * 3) % nBlue;
        if (j === i || removeBlue.has(j)) continue;
        const b = this.blueUnits[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < 0.44) {
          const d = Math.sqrt(dSq);
          const push = (0.66 - d) * 0.24;
          const nx = dx / d;
          const nz = dz / d;
          a.x += nx * push;
          a.z += nz * push;
          b.x -= nx * push;
          b.z -= nz * push;
        }
      }
    }

    // 6. Red Enemy AI & Base Reinforcements
    if (!this.baseDestroyed && this.swarmCenterZ < -this.levelConfig.length + 28) {
      this.baseSpawnAccum += this.levelConfig.baseSpawnRate * dt;
      while (this.baseSpawnAccum >= 1 && this.redUnits.length < this.levelConfig.baseSpawnCap) {
        this.baseSpawnAccum -= 1;
        this.redUnits.push({
          x: (Math.random() - 0.5) * 3.4,
          z: -this.levelConfig.length + 4.8,
          vx: 0,
          vz: 0,
          phase: Math.random() * Math.PI * 2,
          scalePop: 0.2,
          hp: 1,
          maxHp: 1,
          alerted: true,
        });
      }
    }

    const removeRed = new Set<number>();
    for (let r = 0; r < this.redUnits.length; r++) {
      const e = this.redUnits[r];
      e.phase += dt * 10;
      e.scalePop = THREE.MathUtils.damp(e.scalePop, 1, 9, dt);

      const distZ = e.z - this.swarmCenterZ;
      if (distZ > -18 && distZ < 10) {
        e.alerted = true;
      }

      if (e.alerted && this.blueUnits.length > 0) {
        const dx = this.swarmCenterX - e.x;
        const dz = this.swarmCenterZ - e.z;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const spd = 4.9;
        e.x = THREE.MathUtils.clamp(e.x + (dx / len) * spd * dt, -halfBridge, halfBridge);
        e.z += (dz / len) * spd * dt;
      }

      // Check collision against blue units
      for (let i = 0; i < this.blueUnits.length; i++) {
        if (removeBlue.has(i)) continue;
        const b = this.blueUnits[i];
        const dx = b.x - e.x;
        const dz = b.z - e.z;
        if (dx * dx + dz * dz < 0.72) {
          removeBlue.add(i);
          e.hp -= fx.damageMultiplier;
          if (e.hp <= 0) {
            removeRed.add(r);
            this.enemiesDefeated += 1;
            const coinGain = Math.max(1, Math.round(2 * fx.coinMultiplier));
            this.levelCoinsEarned += coinGain;
            this.save.coins += coinGain;
            this.save.totalEnemiesDefeated += 1;
            this.sound.playClashPop(false);
            this.emitParticles(e.x, 0.9, e.z, 5, 0xef4444, 6.2, 0.78, 16);
            this.emitParticles(b.x, 0.9, b.z, 4, 0x3b82f6, 5.2, 0.68, 16);
            if (this.enemiesDefeated % 6 === 0) {
              this.sound.playCoin();
              this.emitParticles(e.x, 1.4, e.z, 3, 0xfacc15, 7, 0.85, 14);
            }
          }
          break;
        }
      }
    }

    // 7. Giant Red Brutes (Boss Defenders)
    for (let bi = this.brutes.length - 1; bi >= 0; bi--) {
      const br = this.brutes[bi];
      br.phase += dt * 5;
      br.hitFlash = Math.max(0, br.hitFlash - dt * 5);
      br.smashTimer += dt * 2.5;

      // Subtle breathing & telegraph ring pulse
      const pulse = 1 + Math.sin(br.smashTimer) * 0.08;
      br.ringMesh.scale.set(pulse, pulse, 1);

      const distToSwarm = Math.abs(br.z - this.swarmCenterZ);
      if (distToSwarm < 20) br.alerted = true;
      if (br.alerted && this.blueUnits.length > 0) {
        const dx = this.swarmCenterX - br.x;
        const dz = this.swarmCenterZ - br.z;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        br.x = THREE.MathUtils.clamp(br.x + (dx / len) * 2.2 * dt, -halfBridge + 1, halfBridge - 1);
        br.z += (dz / len) * 2.2 * dt;
      }

      br.group.position.set(br.x, Math.abs(Math.sin(br.phase)) * 0.16, br.z);
      const frac = Math.max(0.01, br.hp / br.maxHp);
      br.hpFill.scale.x = frac;
      br.hpFill.position.x = -(1 - frac) * 0.9;

      // Collision vs Blue units
      for (let i = 0; i < this.blueUnits.length; i++) {
        if (removeBlue.has(i)) continue;
        const b = this.blueUnits[i];
        const dx = b.x - br.x;
        const dz = b.z - br.z;
        if (dx * dx + dz * dz < 1.95) {
          removeBlue.add(i);
          br.hp -= fx.damageMultiplier;
          br.hitFlash = 1;
          this.sound.playClashPop(false);
          this.emitParticles(b.x, 1.4, b.z, 5, 0xf97316, 6.5, 0.85, 16);
          if (br.hp <= 0) {
            this.levelGroup.remove(br.group);
            this.brutes.splice(bi, 1);
            this.enemiesDefeated += 5;
            const bonus = Math.round(25 * fx.coinMultiplier);
            this.levelCoinsEarned += bonus;
            this.save.coins += bonus;
            this.save.totalEnemiesDefeated += 5;
            this.hitstopTimer = 0.045;
            this.cameraShake = 0.38;
            this.sound.playClashPop(true);
            this.sound.playCoin();
            this.emitParticles(br.x, 1.6, br.z, 26, 0xef4444, 10, 1.15, 15);
            this.emitParticles(br.x, 2.0, br.z, 12, 0xfacc15, 9, 1.0, 14);
            break;
          }
        }
      }
    }

    // Apply removals safely
    if (removeBlue.size > 0) {
      this.blueUnits = this.blueUnits.filter((_, idx) => !removeBlue.has(idx));
    }
    if (removeRed.size > 0) {
      this.redUnits = this.redUnits.filter((_, idx) => !removeRed.has(idx));
    }

    // Spawn clones queued from ×2 / ×3 / ×5 gates
    for (let s = 0; s < pendingSpawns.length; s++) {
      const sp = pendingSpawns[s];
      this.spawnBlueUnit(sp.x, sp.z, 0.25, sp.passed);
    }

    const totalBlue = this.getTotalBlueCount();
    if (totalBlue > this.peakBlueCount) this.peakBlueCount = totalBlue;

    // Base shake / hit flash decay
    if (this.baseHitFlash > 0) {
      this.baseHitFlash = Math.max(0, this.baseHitFlash - dt * 5);
      if (this.baseKeepMat) {
        this.baseKeepMat.emissive.setHex(0xff6b2b);
        this.baseKeepMat.emissiveIntensity = this.baseHitFlash * 0.65;
      }
    } else if (this.baseKeepMat && this.baseKeepMat.emissiveIntensity > 0) {
      this.baseKeepMat.emissiveIntensity = 0;
    }
    if (this.baseShake > 0) {
      this.baseShake = Math.max(0, this.baseShake - dt * 2.4);
      this.baseGroup.position.x = (Math.random() - 0.5) * this.baseShake;
      this.baseGroup.position.z = -this.levelConfig.length + (Math.random() - 0.5) * this.baseShake * 0.5;
    } else {
      this.baseGroup.position.x = 0;
      this.baseGroup.position.z = -this.levelConfig.length;
    }

    // Check Victory / Defeat transitions
    if (this.baseDestroyed) {
      this.victoryDelayTimer += dt;
      if (this.victoryDelayTimer >= 0.85) {
        this.phase = 'victory';
        this.pushHud(true);
      }
    } else if (totalBlue <= 0) {
      this.defeatDelayTimer += dt;
      if (this.defeatDelayTimer >= 0.55) {
        this.phase = 'defeat';
        saveSaveData(this.save);
        this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
        this.sound.playDefeat();
        this.pushHud(true);
      }
    }
  }

  private triggerBaseExplosion(): void {
    this.baseDestroyed = true;
    this.baseHp = 0;
    this.hitstopTimer = 0.065;
    this.cameraShake = 0.85;
    this.sound.playVictory();

    const bz = -this.levelConfig.length;
    this.emitParticles(0, 4.0, bz + 2, 50, 0xef4444, 14, 1.4, 14);
    this.emitParticles(0, 5.0, bz + 2, 34, 0xfacc15, 13, 1.35, 12);
    this.emitParticles(0, 3.5, bz + 2, 28, 0x3b82f6, 12, 1.2, 12);

    this.baseGroup.visible = false;

    const fx = computeUpgradeEffects(this.save.upgrades);
    const survivorBonus = Math.min(80, this.getTotalBlueCount());
    const reward = Math.round((this.levelConfig.rewardCoins + survivorBonus) * fx.coinMultiplier);
    this.levelCoinsEarned += reward;
    this.save.coins += reward;
    this.save.bestCrowd = Math.max(this.save.bestCrowd, this.peakBlueCount);
    this.save.level = Math.max(this.save.level, this.levelConfig.level + 1);
    saveSaveData(this.save);
    this.onSaveUpdate({ ...this.save, upgrades: { ...this.save.upgrades }, unlockedSkins: [...this.save.unlockedSkins] });
  }

  private updateCamera(dt: number): void {
    let targetX = 0;
    let targetY = 14.5;
    let targetZ = 14;
    let lookX = 0;
    let lookY = 1.2;
    let lookZ = -18;

    if (this.phase === 'title') {
      // Sweeping sunlit panorama framing the bridge, blue crowd, ×2/×3/×5 gates & citadel
      targetX = Math.sin(this.elapsed * 0.28) * 6.5;
      targetY = 12.2 + Math.sin(this.elapsed * 0.4) * 1.1;
      targetZ = 15.5;
      lookX = 0;
      lookY = 2.0;
      lookZ = -22;
    } else {
      // Chase camera glides smoothly behind the rushing blue swarm
      const crowdSpread = Math.min(1, this.getTotalBlueCount() / 120);
      targetX = this.swarmCenterX * 0.28;
      targetY = 14.2 + crowdSpread * 4.2;
      targetZ = this.swarmCenterZ + 18.5 + crowdSpread * 4.5;
      lookX = this.swarmCenterX * 0.18;
      lookY = 1.1;
      lookZ = Math.max(-this.levelConfig.length, this.swarmCenterZ - 14.5);

      // Keep directional key light shadow frustum centered around the active swarm
      this.keyLight.position.set(16 + targetX, 28, this.swarmCenterZ + 12);
      this.keyLight.target.position.set(targetX, 0, this.swarmCenterZ - 8);
    }

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetX, 4.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetY, 4.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetZ, 4.5, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, lookX, 5.5, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, lookY, 5.5, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, lookZ, 5.5, dt);

    const shakeX = this.cameraShake > 0 ? (Math.random() - 0.5) * this.cameraShake * 0.9 : 0;
    const shakeY = this.cameraShake > 0 ? (Math.random() - 0.5) * this.cameraShake * 0.9 : 0;

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private syncInstancedMeshes(): void {
    // Blue composite crowd
    const bn = Math.min(this.blueUnits.length, MAX_BLUE);
    this.blueBodyInst.count = bn;
    this.blueHeadInst.count = bn;
    this.blueVisorInst.count = bn;
    this.blueCrestInst.count = bn;

    for (let i = 0; i < bn; i++) {
      const u = this.blueUnits[i];
      const bob = Math.abs(Math.sin(u.phase)) * 0.22;
      const sway = Math.sin(u.phase) * 0.14;
      const pop = u.scalePop;
      const sx = pop * (1 + (1 - Math.min(1, pop)) * 0.25);
      const sy = pop;
      _pos.set(u.x, bob, u.z);
      _quat.setFromEuler(_euler.set(0.12, -this.playerTilt * 0.5, sway));
      _scale.set(sx, sy, sx);
      _mat4.compose(_pos, _quat, _scale);

      this.blueBodyInst.setMatrixAt(i, _mat4);
      this.blueHeadInst.setMatrixAt(i, _mat4);
      this.blueVisorInst.setMatrixAt(i, _mat4);
      this.blueCrestInst.setMatrixAt(i, _mat4);
    }
    this.blueBodyInst.instanceMatrix.needsUpdate = true;
    this.blueHeadInst.instanceMatrix.needsUpdate = true;
    this.blueVisorInst.instanceMatrix.needsUpdate = true;
    this.blueCrestInst.instanceMatrix.needsUpdate = true;

    // Red composite crowd (facing toward player +Z)
    const rn = Math.min(this.redUnits.length, MAX_RED);
    this.redBodyInst.count = rn;
    this.redHeadInst.count = rn;
    this.redVisorInst.count = rn;
    this.redCrestInst.count = rn;

    for (let i = 0; i < rn; i++) {
      const e = this.redUnits[i];
      const bob = e.alerted ? Math.abs(Math.sin(e.phase)) * 0.2 : Math.abs(Math.sin(e.phase * 0.5)) * 0.08;
      const sway = Math.sin(e.phase) * (e.alerted ? 0.12 : 0.05);
      const s = e.scalePop;
      _pos.set(e.x, bob, e.z);
      _quat.setFromEuler(_euler.set(e.alerted ? 0.1 : 0, Math.PI, sway));
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);

      this.redBodyInst.setMatrixAt(i, _mat4);
      this.redHeadInst.setMatrixAt(i, _mat4);
      this.redVisorInst.setMatrixAt(i, _mat4);
      this.redCrestInst.setMatrixAt(i, _mat4);
    }
    this.redBodyInst.instanceMatrix.needsUpdate = true;
    this.redHeadInst.instanceMatrix.needsUpdate = true;
    this.redVisorInst.instanceMatrix.needsUpdate = true;
    this.redCrestInst.instanceMatrix.needsUpdate = true;
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 70) return;
    this.lastHudPush = now;

    const progress = THREE.MathUtils.clamp(-this.swarmCenterZ / Math.max(1, this.levelConfig.length - 4), 0, 1);

    this.onHudUpdate({
      phase: this.phase,
      level: this.levelConfig.level,
      biomeNameHi: BIOMES[this.levelConfig.biomeIndex].nameHi,
      blueCount: this.getTotalBlueCount(),
      peakBlueCount: this.peakBlueCount,
      redRemaining: this.redUnits.length + this.brutes.length * 5,
      baseHp: Math.ceil(this.baseHp),
      baseMaxHp: this.baseMaxHp,
      progress,
      coins: this.save.coins,
      levelCoinsEarned: this.levelCoinsEarned,
      enemiesDefeated: this.enemiesDefeated,
      gateMultiplierHits: this.gateMultiplierHits,
      muted: this.sound.isMuted(),
      hasDragged: this.hasDragged,
      damageFlash: this.damageFlash,
      lastGateText: this.lastGateText,
      lastGateSeq: this.lastGateSeq,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.sound.dispose();

    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
    Object.values(this.blueMaterials).forEach((m) => m.dispose());

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
