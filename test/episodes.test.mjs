/* Трекер серий: отметки, «что дальше», готовая запись */
import a from 'node:assert/strict'; import '../docs/episodes.js'; const E = globalThis.WMEps;
a.equal(E.pack(E.unpack('1-5,7')),'1-5,7');a.equal(E.unpack('').size,0);
const D={status:'Returning Series',number_of_seasons:3,seasons:[{season_number:0,episode_count:4},{season_number:1,episode_count:8,air_date:'2020-01-01'},{season_number:2,episode_count:8,air_date:'2021-01-01'},{season_number:3,episode_count:8,air_date:'2022-01-01'}],last_episode_to_air:{season_number:3,episode_number:4},next_episode_to_air:{air_date:'2030-01-01'}};
let S=E.seasons(D);a.deepEqual(S.map(s=>s.c),[8,8,4]);
let M=E.marks({status:'seen',st:'now',sn:2,added:1},D);a.deepEqual(E.next(M,S),[2,1]);
E.set(M,S[1],1,true);let p=E.patch({},D,M,'2030-01-01',5);a.deepEqual(p.ep,{1:'*',2:'1'});a.deepEqual(p.nx,[2,2]);a.equal(p.wn,9);a.equal(p.en,20);
E.upto(M,S,S[2],4);p=E.patch({},D,M,'x',5);a.equal(p.nx,null);a.equal(p.st,'now');a.equal(p.air,'2030-01-01');
p=E.patch({},{...D,status:'Ended'},M,'x',5);a.equal(p.st,null);a.equal(p.date,'x');
M=E.marks({status:'seen',added:Date.parse('2021-06-01')},D);a.deepEqual(E.next(M,S),[3,1]);
E.set(M,S[0],3,false);a.equal(E.cnt(M,S[0]),7);
S=E.seasons({...D,last_episode_to_air:{season_number:3,episode_number:30}});a.deepEqual(E.nums(S[2]).slice(0,1),[23]);
const e=(n,d)=>({episode_number:n,air_date:d,name:'N'+n}),C=E.calendar([{f:{id:-1},seasons:[{n:2,eps:[e(0,'2030-01-02'),e(1,'2030-01-02'),e(2,'2030-01-02'),e(3,'2030-01-09'),e(4,null)]}]},{f:{id:-2},seasons:[{n:1,eps:[e(5,'2030-01-02'),e(6,'2029-01-01')]}]}],'2030-01-01','2030-01-31');
a.deepEqual(C.map(([d,L])=>[d,L.map(y=>[y.f.id,y.s,y.a,y.b,y.first])]),[['2030-01-02',[[-1,2,1,2,true],[-2,1,5,5,true]]],['2030-01-09',[[-1,2,3,3,false]]]]);
console.log('Трекер серий: всё сошлось');
