import * as THREE from 'three';
import { createRockGeometry, heightAt, seededRandom } from './terrain.js';
import { createRockTexture } from './textures.js';
import { HARVESTER_SITE } from './harvester.js';

const TAU = Math.PI * 2;

const LANDMARK_SITES = [
  { x: -112, z: -92, id: 'west-sentinel' },
  { x: 112, z: -104, id: 'east-sentinel' },
  { x: 0, z: -142, id: 'north-sentinel' },
];

function makeRockMaterial(textures) {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.map ?? null,
    bumpMap: textures.bumpMap ?? null,
    bumpScale: 0.24,
    roughness: 0.94,
    metalness: 0,
    flatShading: true,
  });
}

function makeCollider(dummy, geometry) {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const positions = geometry.attributes.position;
  const vertices = [];
  for (let index = 0; index < positions.count; index += 1) {
    point.fromBufferAttribute(positions, index).applyMatrix4(dummy.matrix);
    box.expandByPoint(point);
    vertices.push(point.x, point.y, point.z);
  }

  // Keep the actual transformed triangles for collision. A world-axis-aligned
  // box adds invisible corners around rotated rocks and rectangular landing
  // areas above their sloping surfaces.
  const triangles = [];
  const index = geometry.index;
  const triangleCount = index ? index.count / 3 : positions.count / 3;
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
      triangles.push(
        vertices[vertex * 3],
        vertices[vertex * 3 + 1],
        vertices[vertex * 3 + 2],
      );
    }
  }

  return {
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z,
    triangles,
  };
}

function addRockMeshSet(parent, transforms, geometries, material, name) {
  const set = new THREE.Group();
  set.name = name;
  geometries.forEach((geometry, variant) => {
    const items = transforms[variant];
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = `${name}-type-${variant}`;
    items.forEach((item, index) => {
      mesh.setMatrixAt(index, item.matrix);
      if (item.color) mesh.setColorAt(index, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    set.add(mesh);
  });
  parent.add(set);
  return set;
}

function addClusteredRocks(group, geometries, material, colliders) {
  const random = seededRandom(2201);
  const centers = [
    [-42, -28], [38, -42], [-78, 18], [72, 34],
    [-20, 82], [105, -92], [-120, -70], [15, -125],
    [125, 85], [-135, 105], [55, 125], [-55, -135],
  ];
  const transforms = geometries.map(() => []);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (const [clusterIndex, [centerX, centerZ]] of centers.entries()) {
    const count = 9 + Math.floor(random() * 7);
    for (let index = 0; index < count; index += 1) {
      const angle = random() * TAU;
      const distance = Math.sqrt(random()) * (3.5 + random() * 4.5);
      const x = centerX + Math.cos(angle) * distance;
      const z = centerZ + Math.sin(angle) * distance;
      const scale = (0.55 + random() * 2.4) * (index === 0 ? 1.45 : 1);
      const scaleY = scale * (0.55 + random() * 0.65);
      const scaleZ = scale * (0.75 + random() * 0.45);
      const variant = (clusterIndex + index) % geometries.length;
      dummy.position.set(x, heightAt(x, z) + scaleY * 0.28, z);
      dummy.scale.set(scale, scaleY, scaleZ);
      dummy.rotation.set(random() * 1.4, random() * TAU, random() * 1.4);
      dummy.updateMatrix();
      transforms[variant].push({
        matrix: dummy.matrix.clone(),
        color: color.setHSL(
          0.07 + random() * 0.025,
          0.18 + random() * 0.18,
          0.38 + random() * 0.22,
        ).clone(),
      });
      colliders.push(makeCollider(dummy, geometries[variant]));
    }
  }

  const set = addRockMeshSet(group, transforms, geometries, material, 'clustered-rocks');
  set.userData.clusterCount = centers.length;
}

function addBuriedRocks(group, geometries, material, colliders) {
  const random = seededRandom(2202);
  const count = 44;
  const transforms = geometries.map(() => []);
  const dummy = new THREE.Object3D();
  for (let index = 0; index < count; index += 1) {
    const z = (random() - 0.5) * 350;
    const channelX = 48 + Math.sin(z * 0.017) * 14 + z * 0.06;
    const x = channelX + (random() - 0.5) * 10;
    const scale = 1.1 + random() * 3.2;
    const scaleY = scale * (0.25 + random() * 0.3);
    const variant = index % geometries.length;
    dummy.position.set(x, heightAt(x, z) - scaleY * 0.42, z);
    dummy.scale.set(scale, scaleY, scale * (0.8 + random() * 0.5));
    dummy.rotation.set(random() * 0.5, random() * TAU, random() * 0.5);
    dummy.updateMatrix();
    transforms[variant].push({ matrix: dummy.matrix.clone() });
    colliders.push(makeCollider(dummy, geometries[variant]));
  }
  addRockMeshSet(group, transforms, geometries, material, 'buried-rocks');
}

function addLandmarks(group, geometry, material, colliders) {
  const random = seededRandom(2203);
  const landmarks = new THREE.InstancedMesh(geometry, material, LANDMARK_SITES.length);
  landmarks.name = 'navigational-landmarks';
  landmarks.userData.landmarkIds = LANDMARK_SITES.map((site) => site.id);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  LANDMARK_SITES.forEach((site, index) => {
    const scaleX = 2.2 + random() * 1.2;
    const scaleY = 7 + random() * 3;
    const scaleZ = 1.8 + random() * 1.1;
    dummy.position.set(site.x, heightAt(site.x, site.z) + scaleY * 0.72, site.z);
    dummy.scale.set(scaleX, scaleY, scaleZ);
    dummy.rotation.set(0, random() * TAU, (random() - 0.5) * 0.18);
    dummy.updateMatrix();
    landmarks.setMatrixAt(index, dummy.matrix);
    landmarks.setColorAt(index, color.setHSL(0.07, 0.22, 0.38 + random() * 0.12));
    colliders.push(makeCollider(dummy, geometry));
  });
  landmarks.instanceMatrix.needsUpdate = true;
  landmarks.instanceColor.needsUpdate = true;
  landmarks.castShadow = true;
  landmarks.receiveShadow = true;
  group.add(landmarks);
}

const HARVESTER_APPROACH_STEPS = [
  { x: -62, topOffset: 3.4, radius: 3.8 },
  { x: -53, topOffset: 5.4, radius: 3.8 },
  { x: -44, topOffset: 7.2, radius: 3.8 },
  { x: -35, topOffset: 7.4, radius: 3.8 },
  { x: -29, topOffset: 7.4, radius: 3.8 },
  { x: -23, topOffset: 7.4, radius: 3.0 },
];

function createHarvesterStepGeometry() {
  // Keep the top face flat for reliable landing while varying the sides into
  // a low-poly rock silhouette. The base is embedded slightly in the sand.
  const geometry = new THREE.CylinderGeometry(0.72, 1, 1, 6, 1, false);
  geometry.translate(0, 0.5, 0);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const distortion = 1 + Math.sin(x * 12.7 + z * 17.3) * 0.08;
    positions.setXYZ(index, x * distortion, y, z * distortion);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.name = 'harvester-approach-rock';
  return geometry;
}

function addHarvesterApproach(group, material, colliders) {
  const geometry = createHarvesterStepGeometry();
  const mesh = new THREE.InstancedMesh(geometry, material, HARVESTER_APPROACH_STEPS.length);
  mesh.name = 'harvester-approach-rocks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const harvesterGround = heightAt(HARVESTER_SITE.x, HARVESTER_SITE.z);
  const rotation = new THREE.Matrix4().makeRotationY(HARVESTER_SITE.yaw);

  HARVESTER_APPROACH_STEPS.forEach((step, index) => {
    const offset = new THREE.Vector3(step.x, 0, 0).applyMatrix4(rotation);
    const x = HARVESTER_SITE.x + offset.x;
    const z = HARVESTER_SITE.z + offset.z;
    const base = heightAt(x, z) - 0.35;
    const top = harvesterGround + step.topOffset;
    dummy.position.set(x, base, z);
    dummy.rotation.set(0, HARVESTER_SITE.yaw + index * 0.17, 0);
    dummy.scale.set(step.radius, Math.max(1, top - base), step.radius * 0.9);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    colliders.push(makeCollider(dummy, geometry));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.userData.stepCount = HARVESTER_APPROACH_STEPS.length;
  group.add(mesh);
}

export function createEnvironment({ rockTextures = createRockTexture() } = {}) {
  const group = new THREE.Group();
  group.name = 'composed-environment';
  const geometries = [createRockGeometry(0), createRockGeometry(1), createRockGeometry(2)];
  const rockMaterial = makeRockMaterial(rockTextures);
  const colliders = [];
  addClusteredRocks(group, geometries, rockMaterial, colliders);
  addBuriedRocks(group, geometries, rockMaterial, colliders);
  addLandmarks(group, geometries[2], rockMaterial, colliders);
  addHarvesterApproach(group, rockMaterial, colliders);
  group.userData.rockColliders = colliders;
  return group;
}
