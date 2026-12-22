"use client";

import { useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { rubikCubies, type RubikMove } from "./rubik";
import { stepCircleSpin, undoRubikMove } from "./rubikGesture";
import { useRoom } from "./roomStore";

const SPACING = 0.0187;
const AXIS = { x: new THREE.Vector3(1,0,0), y: new THREE.Vector3(0,1,0), z: new THREE.Vector3(0,0,1) };
const FACE = new THREE.Vector3(0,0,1);
const TEMP = new THREE.Object3D();
const POS = new THREE.Vector3();
const NORMAL = new THREE.Vector3();
const TURN = new THREE.Quaternion();
const COLOR = new THREE.Color();
const WARM = ["#fff2bf","#ffd666","#ffac31","#ffe299"];
const COLORS = ["#e9bcff","#f8d35e","#77e8fd","#f15ca1","#79e98f","#f6f6f8"];
const idx = { x:0,y:1,z:2 } as const;
const noopRaycast = () => {};

/** Two instanced draws: a real 27-cubie prop and its 54 individual stickers. */
export function RoomRubik({ reduced }: { reduced: boolean }) {
  const visual=useRef<THREE.Group>(null);
  const light=useRef<THREE.PointLight>(null);
  const motion=useRef({ angle:0,velocity:0,reset:useRoom.getState().resetAt });
  const pullTarget=useRef(new THREE.Vector3());
  const worldPosition=useRef(new THREE.Vector3());
  const inverseParent=useRef(new THREE.Quaternion());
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
  useFrame(({camera}, delta) => {
    const state=useRoom.getState(), clock=timer.current, spin=motion.current;
    const dt=Math.min(delta,0.08);
    const group=visual.current;
    if (spin.reset!==state.resetAt) {
      spin.reset=state.resetAt;spin.angle=0;spin.velocity=0;
      if(group){group.position.set(0,0,0);group.rotation.set(0,0,0);group.scale.setScalar(1);}
    }
    const target=state.rubikHeld && performance.now()-state.rubikSpinAt<600?state.rubikSpinTarget:0;
    spin.velocity=reduced?0:stepCircleSpin(spin.velocity,target,state.rubikHeld,state.rubikMagic,dt);
    spin.angle=(spin.angle+spin.velocity*dt)%(Math.PI*2);
    if(group){
      const focus=!reduced&&state.rubikMagic;
      const goal=pullTarget.current.set(0,0,0);
      if(focus&&group.parent){
        group.parent.getWorldPosition(worldPosition.current);
        group.parent.getWorldQuaternion(inverseParent.current).invert();
        goal.copy(camera.position).sub(worldPosition.current).normalize().multiplyScalar(0.20)
          .add(new THREE.Vector3(0,0.035,0)).applyQuaternion(inverseParent.current);
      }
      const alpha=1-Math.exp(-dt*8);
      group.position.lerp(goal,alpha);
      const scale=group.scale.x+((focus?1.22:1)-group.scale.x)*alpha;
      group.scale.setScalar(scale);
      group.rotation.set(Math.sin(spin.angle)*0.18,spin.angle,Math.sin(spin.angle*0.7)*0.13);
      group.userData.angle=spin.angle;group.userData.velocity=spin.velocity;
    }
    if (light.current) light.current.intensity=reduced?0:Math.min(0.6,Math.abs(spin.velocity)*0.03+(state.rubikMagic?0.25:0));

    if (!state.rubikMagic) {
      clock.active=false; clock.elapsed=0;
      if (sparks.current) sparks.current.count=0;
      if (last.current!==state.rubikMoves) refresh(state.rubikMoves);
      return;
    }
    if (reduced) { state.finishRubikMagic(); refresh([]); return; }
    const firstSolveFrame = !clock.active;
    if (firstSolveFrame) {
      clock.active=true; clock.elapsed=0; clock.sparkAge=0;
      clock.interval=Math.min(0.24,2.5/Math.max(1,state.rubikMoves.length));
    }
    // The legal reversal is presentation, not physics. Let it catch up on slow
    // frames without fast-forwarding the first visible twist or a tab-resume gap.
    clock.elapsed += firstSolveFrame ? dt : Math.min(delta, 0.25);
    clock.sparkAge += dt;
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
        mesh.setColorAt(i,COLOR.set(WARM[i%WARM.length]));
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  });
  return (
    <group ref={visual} name="rubik-visual">
      <instancedMesh ref={bodies} args={[undefined,undefined,27]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.0176,0.0176,0.0176]} />
        <meshStandardMaterial color="#121218" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={stickers} args={[undefined,undefined,54]} frustumCulled={false}>
        <planeGeometry args={[0.0148,0.0148]} />
        <meshStandardMaterial color="#ffffff" roughness={0.35} side={THREE.DoubleSide}/>
      </instancedMesh>
      <mesh>
        <sphereGeometry args={[0.063,12,8]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0}/>
      </mesh>
      <pointLight ref={light} color="#ffcf75" intensity={0} distance={0.42} decay={2}/>
      <instancedMesh ref={sparks} args={[undefined,undefined,16]} frustumCulled={false} raycast={noopRaycast}>
        <octahedronGeometry args={[0.006,0]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false}/>
      </instancedMesh>
    </group>
  );
}

type TrailParticle={p:THREE.Vector3;v:THREE.Vector3;age:number;life:number;color:string};

/** World-space warm embers linger behind the moving cube, not attached to its spinning mesh. */
export function RubikRoomTrail({reduced}:{reduced:boolean}){
  const mesh=useRef<THREE.InstancedMesh>(null);
  const trail=useRef<TrailParticle[]>([]);
  const cursor=useRef({elapsed:0,serial:0,reset:useRoom.getState().resetAt});
  const pos=useRef(new THREE.Vector3());
  useLayoutEffect(()=>{if(mesh.current)mesh.current.count=0;},[]);
  useFrame(({scene},delta)=>{
    const m=mesh.current;if(!m)return;
    const state=useRoom.getState(),clock=cursor.current;
    if(reduced||clock.reset!==state.resetAt){clock.reset=state.resetAt;trail.current=[];m.count=0;return;}
    if(!state.rubikMagic&&!state.rubikHeld&&!trail.current.length){m.count=0;return;}
    const visual=scene.getObjectByName("rubik-visual");
    const active=!!visual&&(state.rubikMagic||(state.rubikHeld&&Math.abs(visual.userData.velocity??0)>0.35));
    const dt=Math.min(delta,0.08);
    if(active){
      clock.elapsed+=dt;
      visual!.getWorldPosition(pos.current);
      while(clock.elapsed>=0.035){
        clock.elapsed-=0.035;const id=clock.serial++,a=id*2.399;
        if(trail.current.length>=48)trail.current.shift();
        const r=0.025+0.035*Math.abs(Math.sin(id*1.3));
        trail.current.push({p:pos.current.clone().add(new THREE.Vector3(Math.cos(a)*r,Math.sin(a*1.6)*r,Math.sin(a)*r)),
          v:new THREE.Vector3(Math.cos(a)*0.11,0.03+0.06*Math.sin(a),Math.sin(a)*0.11),
          age:0,life:0.58+0.26*Math.abs(Math.cos(a)),color:WARM[id%WARM.length]});
      }
    }else clock.elapsed=0;
    trail.current=trail.current.filter(p=>(p.age+=dt)<p.life);
    m.count=trail.current.length;
    for(const [i,p] of trail.current.entries()){
      p.p.addScaledVector(p.v,dt);TEMP.position.copy(p.p);TEMP.quaternion.identity();
      TEMP.scale.setScalar((1-p.age/p.life)*(0.6+0.4*Math.sin(p.age*12)));TEMP.updateMatrix();
      m.setMatrixAt(i,TEMP.matrix);m.setColorAt(i,COLOR.set(p.color));
    }
    m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
  });
  return <instancedMesh ref={mesh} name="rubik-room-trail" args={[undefined,undefined,48]} frustumCulled={false} raycast={noopRaycast}>
    <octahedronGeometry args={[0.012,0]}/>
    <meshBasicMaterial color="#ffffff" toneMapped={false}/>
  </instancedMesh>;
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
