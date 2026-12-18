import * as T from 'three';
import type {DetailResult} from '../geometry/detail';
import type {Vec3} from '../core/vec';
export const modes={steel:'ריאליסטי',cad:'הנדסי',ray:'שקוף',split:'פירוק',ink:'קווי מתאר'};
export type Finish=keyof typeof modes;
export type Quality='eco'|'fine';
export function readPref(name:string,fallback:string){
 try{return localStorage.getItem('k4.'+name)??fallback}catch{return fallback}
}
export function rememberPref(name:string,value:string){
 try{localStorage.setItem('k4.'+name,value)}catch{/* local storage may be disabled */}
}

// Analytical contact darkening using oriented plate envelopes and fastener axes.
// Used only in the presentation shader. Never fed back to picking or fabrication.
export function finishMetal(m:T.MeshStandardMaterial, result:DetailResult, contact:boolean){
 const plates=[...result.plates.values()].filter(p=>p.poly.length===4).slice(0,4);
 const bolts=result.conn.bolts.slice(0,8);
 const vec=(p:Vec3)=>new T.Vector3(p.x,p.y,p.z);
 const plateSet=plates.map(p=>({o:vec(p.center),x:vec(p.X),y:vec(p.Y),z:vec(p.Z),halfBox:new T.Vector3(p.w/2,p.h/2,p.t/2)}));
 const boltSet=bolts.map(b=>({o:vec(b.p),v:vec(b.axis),r:b.d*.83,l:b.grip}));
 const pc=contact?plateSet.length:0,bc=contact?boltSet.length:0;
 m.customProgramCacheKey=()=>'k4:'+pc+':'+bc;
 m.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 kWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n kWorld=(modelMatrix*vec4(position,1.)).xyz;');
  shader.uniforms.kPl={value:plateSet};shader.uniforms.kBol={value:boltSet};
  shader.fragmentShader=`
  varying vec3 kWorld;
  struct KPlate {vec3 o;vec3 x;vec3 y;vec3 z;vec3 halfBox;};
  struct KBolt {vec3 o;vec3 v;float r;float l;};
  ${pc?'uniform KPlate kPl['+pc+'];':''}
  ${bc?'uniform KBolt kBol['+bc+'];':''}
  float kHash(vec3 p){
    p=fract(p*vec3(.1031,.11369,.13787));
    p+=dot(p,p.yzx+19.19);
    return fract((p.x+p.y)*p.z);
  }
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    vec3 V=normalize(cameraPosition-kWorld);
    vec3 R=reflect(-V,N);
    float fres=pow(1.-clamp(dot(V,N),0.,1.),3.);
    float band=exp(-pow(abs((R.z+.38*R.x-.32)*3.4),2.));
    float rim=exp(-pow(abs((R.z-.27*R.y+.24)*8.),2.));
    float fine=kHash(floor(kWorld*1.4))-.5;
    float brush=kHash(floor(kWorld*vec3(.14,.18,2.3)))-.5;
    float occlusion=1.;
    ${pc?`for(int i=0;i<${pc};i++){
      KPlate p=kPl[i];vec3 delta=kWorld-p.o;
      vec3 q=abs(vec3(dot(delta,p.x),dot(delta,p.y),dot(delta,p.z)))-p.halfBox;
      float d=length(max(q,vec3(0.)));
      if(d>.08)occlusion=min(occlusion,1.-.55*exp(-d*.175));
    }`:''}
    ${bc?`for(int i=0;i<${bc};i++){
      KBolt b=kBol[i];vec3 delta=kWorld-b.o;
      float t=dot(delta,b.v);
      float d=length(delta-t*b.v)-b.r;
      if(d>-.1&&t>-2.&&t<b.l+2.)occlusion=min(occlusion,1.-.65*exp(-max(0.,d)*.34));
    }`:''}
    outgoingLight=(outgoingLight*(.87+.35*band+.11*rim+.115*fine+.065*brush)
       +vec3(.74,.87,1.)*(.14*fres+.035*rim+.012*band))*occlusion;
    #include <opaque_fragment>
  `);
 };
}

// Presentation-only separation. Preserve bolt assemblies, including nuts and washers.
export function separation(res:DetailResult,id:string,op:string,amount:number){
 const D=new T.Vector3();
 if(!amount)return D;
 const b=res.conn.bolts.find(b=>id===b.id||id.startsWith(b.id+'.'));
 if(b)return D.copy(b.axis).multiplyScalar(-amount*2.35);
 const p=res.plates.get(op);
 if(!p)return D;
 const index=[...res.plates.keys()].indexOf(op);
 const fastener=res.conn.bolts.find(item=>item.holesIn.includes(p.memberId));
 if(fastener)return D.copy(fastener.axis).multiplyScalar(-amount*(1+.2*index)).addScaledVector(new T.Vector3(0,0,1),amount*.28);
 return D.copy(p.Z).multiplyScalar(amount*(1+.36*index)).addScaledVector(new T.Vector3(0,0,1),amount*(.22+.48*index));
}
