import * as THREE from 'three';
import { createRockGeometry, heightAt, seededRandom } from './terrain.js';
import { createRockTexture } from './textures.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

const FORMATION_SITES = [
  { x: -72, z: -18, radius: 4.8, height: 8.5 },
  { x: 82, z: 12, radius: 5.5, height: 10 },
  { x: -112, z: -92, radius: 7, height: 14, landmark: 'west-sentinel' },
  { x: 112, z: -104, radius: 6.5, height: 16, landmark: 'east-sentinel' },
  { x: 0, z: -142, radius: 5.5, height: 13, landmark: 'north-sentinel' },
  { x: -125, z: 105, radius: 5, height: 9 },
  { x: 120, z: 115, radius: 6, height: 11 },
];

function makeRockMaterial(textures) {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.map ?? null,
    bumpMap: textures.bumpMap ?? null,
    bumpScale: 0.24,
    roughness: 0.94,
    metalness: 0,
  });
}

function addClusteredRocks(group, geometry, material) {
  const random = seededRandom(2201);
  const centers = [
    [-42, -28], [38, -42], [-78, 18], [72, 34],
    [-20, 82], [105, -92], [-120, -70], [15, -125],
    [125, 85], [-135, 105], [55, 125], [-55, -135],
  ];
  const transforms = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (const [centerX, centerZ] of centers) {
    const count = 9 + Math.floor(random() * 7);
    for (let index = 0; index < count; index += 1) {
      const angle = random() * TAU;
      const distance = Math.sqrt(random()) * (3.5 + random() * 4.5);
      const x = centerX + Math.cos(angle) * distance;
      const z = centerZ + Math.sin(angle) * distance;
      const scale = (0.55 + random() * 2.4) * (index === 0 ? 1.45 : 1);
      const scaleY = scale * (0.55 + random() * 0.65);
      dummy.position.set(x, heightAt(x, z) + scaleY * 0.28, z);
      dummy.scale.set(scale, scaleY, scale * (0.75 + random() * 0.45));
      dummy.rotation.set(random() * 1.4, random() * TAU, random() * 1.4);
      dummy.updateMatrix();
      transforms.push({ matrix: dummy.matrix.clone(), color: color.setHSL(
        0.07 + random() * 0.025,
        0.18 + random() * 0.18,
        0.38 + random() * 0.22,
      ).clone() });
    }
  }

  const rocks = new THREE.InstancedMesh(geometry, material, transforms.length);
  rocks.name = 'clustered-rocks';
  rocks.userData.clusterCount = centers.length;
  transforms.forEach((transform, index) => {
    rocks.setMatrixAt(index, transform.matrix);
    rocks.setColorAt(index, transform.color);
  });
  rocks.instanceMatrix.needsUpdate = true;
  rocks.instanceColor.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);
}

function addBuriedRocks(group, geometry, material) {
  const random = seededRandom(2202);
  const count = 44;
  const rocks = new THREE.InstancedMesh(geometry, material, count);
  rocks.name = 'buried-rocks';
  const dummy = new THREE.Object3D();
  for (let index = 0; index < count; index += 1) {
    const z = (random() - 0.5) * 350;
    const channelX = 48 + Math.sin(z * 0.017) * 14 + z * 0.06;
    const x = channelX + (random() - 0.5) * 10;
    const scale = 1.1 + random() * 3.2;
    const scaleY = scale * (0.25 + random() * 0.3);
    dummy.position.set(x, heightAt(x, z) - scaleY * 0.42, z);
    dummy.scale.set(scale, scaleY, scale * (0.8 + random() * 0.5));
    dummy.rotation.set(random() * 0.5, random() * TAU, random() * 0.5);
    dummy.updateMatrix();
    rocks.setMatrixAt(index, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);
}

function addStratifiedFormations(group, rockTextures) {
  const random = seededRandom(2203);
  const formations = new THREE.Group();
  formations.name = 'stratified-formations';
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 7, 1, false);
  const layerColors = [0x6f4938, 0x9a6548, 0x765042, 0xb07a55, 0x805544, 0x9b6a4e];
  const layers = layerColors.length;
  const dummy = new THREE.Object3D();

  for (let layer = 0; layer < layers; layer += 1) {
    const material = new THREE.MeshStandardMaterial({
      color: layerColors[layer],
      map: rockTextures.map ?? null,
      bumpMap: rockTextures.bumpMap ?? null,
      bumpScale: 0.18,
      roughness: 0.96,
      flatShading: true,
    });
    const instances = new THREE.InstancedMesh(geometry, material, FORMATION_SITES.length);
    instances.name = `strata-layer-${layer}`;
    FORMATION_SITES.forEach((site, index) => {
      const t = layer / (layers - 1);
      const layerHeight = site.height / layers;
      const radius = site.radius * (1 - t * 0.52) * (0.92 + random() * 0.16);
      const offsetX = (random() - 0.5) * site.radius * 0.16;
      const offsetZ = (random() - 0.5) * site.radius * 0.16;
      dummy.position.set(
        site.x + offsetX,
        heightAt(site.x, site.z) + (layer + 0.5) * layerHeight,
        site.z + offsetZ,
      );
      dummy.scale.set(radius, layerHeight * 1.04, radius * (0.82 + random() * 0.12));
      dummy.rotation.set(0, random() * TAU, 0);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
    });
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = true;
    instances.receiveShadow = true;
    formations.add(instances);
  }

  const landmarks = FORMATION_SITES.filter((site) => site.landmark);
  const spireGeometry = new THREE.CylinderGeometry(0.16, 0.48, 1, 6);
  const spireMaterial = new THREE.MeshStandardMaterial({ color: 0x4b352e, roughness: 0.9, flatShading: true });
  const spires = new THREE.InstancedMesh(spireGeometry, spireMaterial, landmarks.length);
  spires.name = 'navigational-landmarks';
  spires.userData.landmarkIds = landmarks.map((site) => site.landmark);
  landmarks.forEach((site, index) => {
    const height = 5 + index * 1.5;
    dummy.position.set(site.x, heightAt(site.x, site.z) + site.height + height / 2, site.z);
    dummy.scale.set(1, height, 1);
    dummy.rotation.set(0, index * 1.7, 0);
    dummy.updateMatrix();
    spires.setMatrixAt(index, dummy.matrix);
  });
  spires.instanceMatrix.needsUpdate = true;
  spires.castShadow = true;
  formations.add(spires);
  group.add(formations);
}

function addDryVegetation(group) {
  const random = seededRandom(2204);
  const branches = [];
  const dummy = new THREE.Object3D();
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const direction = new THREE.Vector3();

  function addBranch(from, to, thickness) {
    branches.push({ from: from.clone(), to: to.clone(), thickness });
  }

  for (let plant = 0; plant < 58; plant += 1) {
    let x;
    let z;
    if (plant < 24) {
      z = (random() - 0.5) * 330;
      x = 48 + Math.sin(z * 0.017) * 14 + z * 0.06 + (random() - 0.5) * 13;
    } else {
      x = (random() - 0.5) * 370;
      z = (random() - 0.5) * 370;
    }
    if (Math.hypot(x, z - 18) < 11) continue;

    const ground = heightAt(x, z);
    const length = 1.1 + random() * 1.8;
    start.set(x, ground, z);
    end.set(x + (random() - 0.5) * 0.8, ground + length, z + (random() - 0.5) * 0.8);
    addBranch(start, end, 0.8 + random() * 0.5);

    const branchCount = 5 + Math.floor(random() * 4);
    for (let branch = 0; branch < branchCount; branch += 1) {
      const t = 0.35 + random() * 0.5;
      const from = start.clone().lerp(end, t);
      const angle = random() * TAU;
      const branchLength = length * (0.35 + random() * 0.35);
      const to = from.clone().add(new THREE.Vector3(
        Math.cos(angle) * branchLength * 0.75,
        branchLength * (0.35 + random() * 0.35),
        Math.sin(angle) * branchLength * 0.75,
      ));
      addBranch(from, to, 0.45 + random() * 0.35);
      if (branch < 2) {
        const twig = to.clone().add(new THREE.Vector3(
          Math.cos(angle + 0.8) * branchLength * 0.35,
          branchLength * 0.25,
          Math.sin(angle + 0.8) * branchLength * 0.35,
        ));
        addBranch(to, twig, 0.3 + random() * 0.2);
      }
    }
  }

  const geometry = new THREE.CylinderGeometry(0.04, 0.075, 1, 5);
  const material = new THREE.MeshStandardMaterial({ color: 0x574333, roughness: 1, flatShading: true });
  const vegetation = new THREE.InstancedMesh(geometry, material, branches.length);
  vegetation.name = 'dry-branching-vegetation';
  branches.forEach((branch, index) => {
    direction.subVectors(branch.to, branch.from);
    const branchLength = direction.length();
    dummy.position.copy(branch.from).add(branch.to).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(UP, direction.normalize());
    dummy.scale.set(branch.thickness, branchLength, branch.thickness);
    dummy.updateMatrix();
    vegetation.setMatrixAt(index, dummy.matrix);
  });
  vegetation.instanceMatrix.needsUpdate = true;
  vegetation.castShadow = true;
  vegetation.receiveShadow = true;
  group.add(vegetation);
}

export function createEnvironment({ rockTextures = createRockTexture() } = {}) {
  const group = new THREE.Group();
  group.name = 'composed-environment';
  const rockGeometry = createRockGeometry();
  const rockMaterial = makeRockMaterial(rockTextures);
  addClusteredRocks(group, rockGeometry, rockMaterial);
  addBuriedRocks(group, rockGeometry, rockMaterial);
  addStratifiedFormations(group, rockTextures);
  addDryVegetation(group);
  return group;
}
