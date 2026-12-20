import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";
const vertex = `
varying vec3 pos;
void main(){pos=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const fragment = `
varying vec3 pos;
uniform float t;
uniform vec2 tilt;
mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
float wave(vec3 p,float f){
float y=p.y+.29*sin(4.*p.x+1.8*p.z+t*f)+.16*sin(-3.3*p.z+2.5*p.x-t*.6)+.08*cos(p.y*6.+t);
float h=y+.20*sin(3.*p.x+3.*p.y+p.z+t*.57);
float strands=.5+.5*cos(152.*h);
float fine=pow(strands,4.)*(1.-smoothstep(.012,.046,fwidth(h)));
return exp(-abs(y)*5.)*(.6+1.1*fine)+.37*exp(-abs(h+.11)*10.)+fine*.3;
}
void main(){
vec3 p=normalize(pos);
float edge=1.-max(0.,p.z);
p.xz=rot(.24*sin(t*.67)+tilt.x)*p.xz;
p.yz=rot(.12*cos(t*.54)+tilt.y)*p.yz;
p.xy=rot(-.52)*p.xy;
float a=wave(p,1.);
vec3 q=p;q.xy=rot(1.4)*q.xy;
float b=wave(q,-.75);
vec3 blue=vec3(.08,.49,1.0),violet=vec3(.48,.13,1.),pink=vec3(1.,.29,.95);
vec3 col=vec3(.026,.025,.19)+.13*violet+.08*blue;
col+=mix(blue,pink,smoothstep(-.76,.94,pos.x))*(a+.29*wave(-p,-.58));
col+=mix(blue,violet,.5+.5*pos.y)*b*.76;
col+=vec3(.31,.48,1.)*pow(edge,2.)+.46*vec3(.76,.85,1.)*pow(edge,7.);
col+=vec3(.69,.88,1.)*pow(max(dot(normalize(pos),normalize(vec3(-.7,.52,.4))),0.),30.)*.76;
gl_FragColor=vec4(col,1.);
}`;
function OrbMesh() {
  const uniforms = useMemo(
    () => ({ t: { value: 0 }, tilt: { value: new THREE.Vector2() } }),
    [],
  );
  const pointer = useRef(new THREE.Vector2());
  useEffect(() => {
    const move = (e: PointerEvent) =>
      pointer.current.set(
        (e.clientX / innerWidth - 0.65) * 0.85,
        (e.clientY / innerHeight - 0.5) * 0.64,
      );
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  useFrame((_, delta) => {
    uniforms.t.value += Math.min(0.08, delta) * 0.34;
    uniforms.tilt.value.lerp(pointer.current, 0.085);
  });
  return (
    <mesh>
      <sphereGeometry args={[1, 80, 64]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertex}
        fragmentShader={fragment}
      />
    </mesh>
  );
}
export function FloatingElements() {
  return (
    <Float speed={1.4} rotationIntensity={1.1} floatIntensity={0.42}>
      {[
        [-1.19, 0.55, 0.2],
        [0.95, -0.69, 0.55],
        [0.77, 0.93, -0.22],
        [-1.31, -0.38, 0.1],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <octahedronGeometry args={[i % 2 ? 0.045 : 0.068, i % 2 ? 2 : 0]} />
          <meshStandardMaterial
            color={i % 2 ? "#6597ff" : "#b49aff"}
            roughness={0.21}
            metalness={0.31}
          />
        </mesh>
      ))}
    </Float>
  );
}
function Clock({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) invalidate();
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [active, invalidate]);
  return null;
}
export default function HeroScene({
  active,
  lost,
}: {
  active: boolean;
  lost: () => void;
}) {
  return (
    <Canvas
      orthographic
      camera={{ position: [0, 0, 5], zoom: 1 }}
      onCreated={({ gl, camera, size }) => {
        camera.zoom = size.width / 3;
        camera.updateProjectionMatrix();
        gl.domElement.addEventListener("webglcontextlost", lost, {
          once: true,
        });
      }}
      frameloop="demand"
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
    >
      <Scale />
      <Clock active={active} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[-3, 5, 3]} intensity={3} />
      <OrbMesh />
      <FloatingElements />
    </Canvas>
  );
}
function Scale() {
  const { size, camera } = useThree();
  useEffect(() => {
    camera.zoom = size.width / 3;
    camera.updateProjectionMatrix();
  }, [size, camera]);
  return null;
}
