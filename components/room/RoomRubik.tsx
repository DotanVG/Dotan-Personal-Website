"use client";

import { useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { rubikCubies, type RubikMove } from "./rubik";
import { undoRubikMove } from "./rubikGesture";
import { useRoom } from "./roomStore";

const SPACING = 0.0187;
const AXIS = { x: new THREE.Vector3(1,0,0), y: new THREE.Vector3(0,1,0), z: new THREE.Vector3(0,0,1) };
const FACE = new THREE.Vector3(0,0,1);
const TEMP = new THREE.Object3D();
const POS = new THREE.Vector3();
const NORMAL = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const COLOR = new THREE.Color();
const COLORS = ["#e9bcff","#f8d35e","#77e8fd","#f15ca1","#79e98f","#f6f6f8"];
const idx = { x:0,y:1,z:2 } as const;
const noopRaycast = () => {};

/** Two instanced draws: a real 27-cubie prop and its 54 individual stickers. */
export function RoomRubik({ reduced }: { reduced: boolean }) {
  const bodies = useRef<THREE.InstancedMesh>(null);
  const stickers = useRef<THREE.InstancedMesh>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const last = useRef<readonly RubikMove[] | null>(null);
  const cubies = useRef(rubikCubies(useRoom.getState().rubikMoves));
  const timer = useRef({ elapsed: 0, interval: 0.2, active: false, sparkAge: 0 });

  function refresh(moves: readonly RubikMove[], moving?: RubikMove, progress = 0) {
    const body = bodies.current, sticker = stickers.current;
    if (!body || !sticker) return;
    if (last.current !== moves) {
      last.current = moves;
      cubies.current = rubikCubies(moves);
    }
    const angle = moving ? moving.direction * Math.PI / 2 * progress : 0;
    if (moving) TURN.setFromAxisAngle(AXIS[moving.axis], angle);
    let k = 0;
    for (const [i,cubie] of cubies.current.entries()) {
      const rotates = !!moving && cubie.position[idx[moving.axis]] === moving.layer;
      POS.set(...cubie.position).multiplyScalar(SPACING);
      if (rotates) POS.applyQuaternion(TURN);
      TEMP.position.copy(POS);
      if (rotates) TEMP.quaternion.copy(TURN); else TEMP.quaternion.identity();
      TEMP.scale.setScalar(1);
      TEMP.updateMatrix();
      body.setMatrixAt(i,TEMP.matrix);
      for (const face of cubie.stickers) {
        NORMAL.set(...face.normal);
        if (rotates) NORMAL.applyQuaternion(TURN);
        TEMP.position.copy(POS).addScaledVector(NORMAL, 0.0093);
        TEMP.quaternion.setFromUnitVectors(FACE,NORMAL);
        TEMP.updateMatrix();
        sticker.setMatrixAt(k,TEMP.matrix);
        sticker.setColorAt(k,COLOR.set(face.color));
        k++;
      }
    }
    body.count = cubies.current.length;
    sticker.count = k;
    body.instanceMatrix.needsUpdate = sticker.instanceMatrix.needsUpdate = true;
    if (sticker.instanceColor) sticker.instanceColor.needsUpdate = true;
  }
  useLayoutEffect(() => {
    refresh(useRoom.getState().rubikMoves);
    if (sparks.current) sparks.current.count = 0;
    // Initial geometry only; state changes and motion are driven by the frame callback.
  }, []);
  useFrame((_, delta) => {
    const state=useRoom.getState(), clock=timer.current;
    if (!state.rubikMagic) {
      clock.active=false; clock.elapsed=0;
      if (sparks.current) sparks.current.count=0;
      if (last.current!==state.rubikMoves) refresh(state.rubikMoves);
      return;
    }
    if (reduced) { state.finishRubikMagic(); refresh([]); return; }
    if (!clock.active) {
      clock.active=true; clock.elapsed=0; clock.sparkAge=0;
      clock.interval=Math.min(0.24,2.5/Math.max(1,state.rubikMoves.length));
    }
    const dt=Math.min(delta,0.08);
    clock.elapsed+=dt; clock.sparkAge+=dt;
    let moves=state.rubikMoves;
    while (clock.elapsed>=clock.interval && moves.length) {
      clock.elapsed-=clock.interval;
      state.turnRubik(undoRubikMove(moves.at(-1)!));
      moves=useRoom.getState().rubikMoves;
    }
    if (!moves.length) { state.finishRubikMagic(); refresh([]); return; }
    const p=clock.elapsed/clock.interval;
    refresh(moves,undoRubikMove(moves.at(-1)!),p*p*(3-2*p));
    const mesh=sparks.current;
    if (mesh) {
      mesh.count=16;
      for(let i=0;i<16;i++){
        const a=clock.sparkAge*(2+i%3)+i*2.399;
        const radius=0.032+((clock.sparkAge*0.7+i*0.17)%1)*0.085;
        TEMP.position.set(Math.sin(a)*radius,Math.sin(a*1.7+i)*radius,Math.cos(a)*radius);
        TEMP.quaternion.identity();
        TEMP.scale.setScalar(0.4+0.8*Math.abs(Math.sin(a*2)));
        TEMP.updateMatrix(); mesh.setMatrixAt(i,TEMP.matrix);
        mesh.setColorAt(i,COLOR.set(COLORS[i%COLORS.length]));
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  });
  return (
    <group>
      <instancedMesh ref={bodies} args={[undefined,undefined,27]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.0176,0.0176,0.0176]} />
        <meshStandardMaterial color="#121218" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={stickers} args={[undefined,undefined,54]} frustumCulled={false}>
        <planeGeometry args={[0.0148,0.0148]} />
        <meshStandardMaterial color="#ffffff" roughness={0.35} side={THREE.DoubleSide}/>
      </instancedMesh>
      <mesh>
        <sphereGeometry args={[0.041,8,6]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0}/>
      </mesh>
      <instancedMesh ref={sparks} args={[undefined,undefined,16]} frustumCulled={false} raycast={noopRaycast}>
        <octahedronGeometry args={[0.006,0]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false}/>
      </instancedMesh>
    </group>
  );
}

type Confetti = { x:number; y:number; z:number; vx:number; vy:number; vz:number; angle:number; spin:number; color:string };

/** One bounded particle batch. Launch near the floor, then settle on the floor/rug briefly. */
export function RubikRoomConfetti({ reduced }: { reduced: boolean }) {
  const mesh=useRef<THREE.InstancedMesh>(null);
  const particles=useRef<Confetti[]>([]);
  const seen=useRef({ celebration:useRoom.getState().rubikCelebration, reset:useRoom.getState().resetAt, age:0 });
  useLayoutEffect(()=>{if(mesh.current)mesh.current.count=0;},[]);
  useFrame((_,delta)=>{
    const m=mesh.current; if(!m)return;
    const state=useRoom.getState(), mark=seen.current;
    if(mark.reset!==state.resetAt){mark.reset=state.resetAt; mark.celebration=state.rubikCelebration; particles.current=[];m.count=0;return;}
    if(mark.celebration!==state.rubikCelebration){
      mark.celebration=state.rubikCelebration; mark.age=0;
      particles.current=reduced?[]:Array.from({length:96},(_,i)=>{
        const r=(n:number)=>{const v=Math.sin((i+1)*127.1+n*311.7)*43758.5453;return v-Math.floor(v);};
        return {x:(i%2?1:-1)*(0.65+r(1)*1.15),y:0.035,z:0.45+r(2)*0.7,
          vx:(r(3)-0.5)*1.2,vy:2.0+r(4)*1.5,vz:-r(5)*0.95,angle:r(6)*6.28,spin:(r(7)-0.5)*5,color:COLORS[i%COLORS.length]};
      });
      for(const [i,p] of particles.current.entries())m.setColorAt(i,COLOR.set(p.color));
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
      m.count=particles.current.length;
    }
    if(reduced||!particles.current.length){m.count=0;return;}
    const dt=Math.min(delta,0.07);mark.age+=dt;
    if(mark.age>7){particles.current=[];m.count=0;return;}
    for(const [i,p] of particles.current.entries()){
      if(p.y>0.014||p.vy>0){
        p.vy-=3.8*dt;p.x=THREE.MathUtils.clamp(p.x+p.vx*dt,-3.35,3.35);
        p.z=THREE.MathUtils.clamp(p.z+p.vz*dt,-2.8,2.8);p.y=Math.max(0.014,p.y+p.vy*dt);p.angle+=dt*p.spin;
        if(p.y===0.014){p.vy=0;p.vx=0;p.vz=0;}
      }
      TEMP.position.set(p.x,p.y,p.z);
      TEMP.rotation.set(p.y===0.014?-Math.PI/2:p.angle*0.8,p.angle*0.7,p.angle);
      TEMP.scale.setScalar(Math.min(1,Math.max(0,7-mark.age)));
      TEMP.updateMatrix(); m.setMatrixAt(i,TEMP.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh name="rubik-room-confetti" ref={mesh} args={[undefined,undefined,96]} frustumCulled={false} raycast={noopRaycast}>
    <planeGeometry args={[0.053,0.026]}/>
    <meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} toneMapped={false}/>
  </instancedMesh>;
}
