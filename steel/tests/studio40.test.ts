import {it,expect} from 'vitest';
import * as T from 'three';
import {detailPresets,buildDetail,findSite} from '../src/geometry/detail';
import {newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {piercedPlate,plateHoles} from '../src/ui/studioBores';
import {separation} from '../src/ui/studioFinish';
const model=generate(newProject()),site=findSite(model.members,model.byId.get('PL.L.07')!,'x:F1')!;
const r=buildDetail(site,detailPresets().find(p=>p.id==='preset-cleat-plate')!),g=r.plates.get('P1')!;
it('drilled plate: 180 x 110 x 8, two through bores on 60 pitch',()=>{
 const holes=plateHoles(g,r);
 expect(holes).toHaveLength(2);
 expect(holes.map(h=>Math.abs(h!.y))).toEqual([30,30]);
 expect(holes.every(h=>Math.abs(h!.x)<1e-6&&h!.r===7)).toBe(true);
 const mesh=piercedPlate(g,r)!;
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(mesh.tris,3));
 const obj=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
 const n=new T.Vector3().copy(g.Z);
 const hits=(y:number)=>new T.Raycaster(new T.Vector3().copy(g.center).addScaledVector(n,50).addScaledVector(new T.Vector3().copy(g.Y),y),n.clone().negate()).intersectObject(obj);
 expect(hits(30)).toHaveLength(0);expect(hits(-30)).toHaveLength(0);expect(hits(0).length).toBeGreaterThan(0);
 const v=(i:number)=>new T.Vector3().fromArray(mesh.tris,i).sub(g.center);
 let volume=0;for(let i=0;i<mesh.tris.length;i+=9)volume+=v(i).dot(v(i+3).cross(v(i+6)))/6;
 expect(Math.abs(Math.abs(volume)-(180*110-2*Math.PI*49)*8)).toBeLessThan(10);
});
it('explosion moves complete fastener sets without mutations',()=>{
 const bolt=r.conn.bolts[0], before=JSON.stringify(r.conn);
 expect(separation(r,bolt.id,'B1',70)).toEqual(separation(r,bolt.id+'.N','B1',70));
 expect(separation(r,bolt.id,'B1',70).length()).toBeGreaterThan(100);
 expect(separation(r,g.memberId,'P1',0).length()).toBe(0);
 expect(JSON.stringify(r.conn)).toBe(before);
});
it('two coincident bores cannot silently produce a broken plate',()=>{
 const b=r.conn.bolts[0];
 expect(()=>piercedPlate(g,{...r,conn:{...r.conn,bolts:[b,b]}})).toThrow();
});
