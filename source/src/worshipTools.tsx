import React,{useState,useContext,createContext} from 'react';
import {Caption,FileButton,Link,TextLink,useLocalState} from './ui';
export type PersonalDua={id:string;text:string};
export type DuaPrefs={items:PersonalDua[];pin:string|null};
export const emptyDua:DuaPrefs={items:[],pin:null};
export function usePersonalDuas(){return useLocalState<DuaPrefs>('yr-personal-duas.v1',emptyDua);}
export const DuaPrefsContext=createContext<ReturnType<typeof usePersonalDuas>|null>(null);
export function PersonalDuas(){
 const [duas,set,saved]=useContext(DuaPrefsContext)!;const [draft,edit]=useState('');const [remove,setRemove]=useState('');
 function add(){if(!draft.trim()||duas.items.length>=40)return;set({...duas,items:[...duas.items,{id:Date.now().toString(36),text:draft.trim()}]});edit('');}
 return <section className="yr-card"><h2 className="yr-site-heading">أدعيتي</h2><label className="yr-story-label">اكتب دعاءك<textarea value={draft} maxLength={500} rows={3} onChange={e=>edit(e.target.value)}/></label><div className="yr-actions"><FileButton variant="primary" disabled={!draft.trim()||duas.items.length>=40} onClick={add}>احفظ الدعاء</FileButton></div><Caption>{saved.message} {duas.items.length>=40?'وصلت للحد الأقصى، ٤٠ دعاءً.':''}</Caption>
 {duas.items.map(d=><article key={d.id} className="yr-note"><p className="yr-script">{d.text}</p><div className="yr-actions"><FileButton selected={duas.pin===d.id} onClick={()=>set({...duas,pin:duas.pin===d.id?null:d.id})}>{duas.pin===d.id?'إخفاء من الجزيرة':'إظهار في الجزيرة'}</FileButton><FileButton onClick={()=>{if(remove!==d.id){setRemove(d.id);return;}set({...duas,items:duas.items.filter(x=>x.id!==d.id),pin:duas.pin===d.id?null:duas.pin});setRemove('');}}>{remove===d.id?'أكد حذف الدعاء':'حذف'}</FileButton></div></article>)}
 </section>;
}
const ar=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
export function ZakatCalculator(){
 const [fields,save]=useState({cash:'',gold24:'',gold21:'',price:'',silver:'',basis:'gold',hawl:false});const [calc,setCalc]=useState(false);
 const numeric=(x:string)=>x===''?0:Number(x); const gold=numeric(fields.gold24)+numeric(fields.gold21)*21/24;
 const amount=numeric(fields.cash)+gold*numeric(fields.price), threshold=fields.basis==='gold'?85*numeric(fields.price):595*numeric(fields.silver);
 const cashDue=numeric(fields.cash)>=threshold?numeric(fields.cash)*.025:0;
 const goldDue=gold>=85?gold*numeric(fields.price)*.025:0;
 const change=(k:'cash'|'gold24'|'gold21'|'price'|'silver',v:string)=>{save({...fields,[k]:v});setCalc(false);};
 const valid=Number.isFinite(amount)&&Number.isFinite(threshold)&&[fields.cash,fields.gold24,fields.gold21,fields.price,fields.silver].every(x=>Number.isFinite(numeric(x))&&numeric(x)>=0)&&threshold>0&&(gold===0||numeric(fields.price)>0);
 return <section className="yr-card"><h2 className="yr-site-heading">حاسبة الزكاة</h2><p className="yr-copy">تقدير للنقد والذهب الخاضع للزكاة بعد حول هجري. أدخل كل الأسعار والمبالغ بنفس العملة. لا يرسل الموقع البيانات أو يحفظها.</p>
 <form className="yr-form" onSubmit={e=>{e.preventDefault();setCalc(true);}}>
 {([['cash','النقد المدّخر'],['gold24','ذهب عيار ٢٤ (جرام)'],['gold21','ذهب عيار ٢١ (جرام)'],['price','سعر جرام الذهب الخالص'],['silver','سعر جرام الفضة الخالصة']] as const).filter(([k])=>k!=='silver'||fields.basis==='silver').map(([k,n])=><label key={k}>{n}<input type="number" min="0" step="any" inputMode="decimal" value={fields[k]} onChange={e=>change(k,e.target.value)}/></label>)}
 <label>أساس النصاب<select value={fields.basis} onChange={e=>{save({...fields,basis:e.target.value});setCalc(false);}}><option value="gold">٨٥ جرامًا من الذهب الخالص</option><option value="silver">٥٩٥ جرامًا من الفضة الخالصة (للنقد)</option></select></label>
 <label className="yr-check"><input type="checkbox" checked={fields.hawl} onChange={e=>{save({...fields,hawl:e.target.checked});setCalc(false);}}/>مرّ حول هجري على المال</label><button type="submit" className="file-button" data-variant="primary">احسب التقدير</button></form>
 {calc&&<div className="yr-note" role="status">{!valid?'أدخل سعر جرام موجبًا للنصاب المختار وسعر الذهب إذا أدخلت وزنًا.':<>القيمة المدخلة {ar.format(amount)} · {fields.basis==='silver'?'نصاب النقد':'النصاب'} {ar.format(threshold)}. <strong>{!fields.hawl?'التقدير مشروط بمرور حول.':fields.basis==='silver'?'تقدير الزكاة: '+ar.format(cashDue+goldDue):amount>=threshold?'تقدير الزكاة: '+ar.format(amount*.025):'أقل من النصاب المختار.'}</strong></>}</div>}
 <Caption>الذهب عيار ٢١ يتحول إلى وزن الذهب الخالص بضربه في ٢١ ÷ ٢٤. النسبة ٢٫٥٪. بحساب نصاب الفضة يُحسب النقد منفصلًا عن الذهب؛ وبنصاب الذهب يُجمعان في التقدير. قد يختلف الحكم في الحليّ والديون وضمّ النقد إلى الذهب واختيار النصاب؛ راجع جهة الإفتاء لحالتك. <TextLink href="https://zatca.gov.sa/ar/HelpCenter/guidelines/Documents/Simplified-Zakat-Individual.pdf">الدليل الفقهي لزكاة الأفراد</TextLink></Caption>
 </section>;
}
const prayers=['الفجر','الظهر','العصر','المغرب','العشاء'];
export function WorshipLog(){
 const [v,save,saved]=useLocalState<{owed:number;made:number;extra:number;qada:Record<string,number>}>('yr-worship-log.v1',{owed:0,made:0,extra:0,qada:{}});
 const plus=(n:number,d:number)=>Math.max(0,Math.min(99999,n+d));
 return <section className="yr-card"><h2 className="yr-site-heading">متابعة الصيام والقضاء</h2><div className="yr-worship-counters">
 {([['owed','أيام رمضان المطلوب قضاؤها'],['made','الأيام التي قضيتها من رمضان'],['extra','أيام صيام التطوّع']] as const).map(([k,title])=><div key={k} className="yr-counter"><span>{title} <b>{ar.format(v[k])}</b></span><FileButton compact aria-label={'إنقاص '+title} onClick={()=>save({...v,[k]:plus(v[k],-1)})}>−</FileButton><FileButton compact aria-label={'زيادة '+title} onClick={()=>save({...v,[k]:plus(v[k],1)})}>+</FileButton></div>)}
 </div><p>المتبقي من قضاء رمضان: <strong>{ar.format(Math.max(0,v.owed-v.made))}</strong></p><h3>الصلوات التي قضيتها</h3>
 {prayers.map(n=><div className="yr-counter" key={n}><span>{n} <b>{ar.format(v.qada[n]??0)}</b></span><FileButton compact aria-label={'إنقاص قضاء '+n} onClick={()=>save({...v,qada:{...v.qada,[n]:plus(v.qada[n]??0,-1)}})}>−</FileButton><FileButton compact aria-label={'زيادة قضاء '+n} onClick={()=>save({...v,qada:{...v.qada,[n]:plus(v.qada[n]??0,1)}})}>+</FileButton></div>)}
 <p className="yr-copy">سجل شخصي للأعداد، وليس فتوى أو حسابًا تلقائيًا للواجب. {saved.message}</p><Link className="file-button" to="/ramadan">قسم رمضان والمواقيت</Link></section>;
}
export function MosqueMap({city,lat,lon}:{city:string;lat:number;lon:number}){
 const [q,setQuery]=useState(''),[point,setPoint]=useState([lat,lon]),[error,setError]=useState('');
 const term='mosques near '+city;
 function locate(){setError('');if(!navigator.geolocation){setError('الموقع غير متاح. ابحث باسم المدينة.');return;}
 navigator.geolocation.getCurrentPosition(({coords})=>{const lat=coords.latitude.toFixed(3),lon=coords.longitude.toFixed(3);setPoint([Number(lat),Number(lon)]);setQuery('mosques near '+lat+','+lon);},()=>setError('تعذر الوصول لموقعك. استخدم البحث باسم المدينة.'),{timeout:9000,maximumAge:60000});}
 const src='https://maps.google.com/maps?'+new URLSearchParams({q,output:'embed',hl:'ar',ll:point.join(','),z:'14'});
 return <section className="yr-card"><h2 className="yr-site-heading">المساجد القريبة</h2><p className="yr-copy">تُحمّل خريطة Google داخل الصفحة عند الطلب. لو اخترت موقعي، يُرسل موقعك مقرّبًا لخدمة الخريطة للبحث، ولا يحفظه التطبيق.</p><div className="yr-actions"><FileButton onClick={()=>{setError('');setPoint([lat,lon]);setQuery(term);}}>ابحث في {city}</FileButton><FileButton onClick={locate}>ابحث قرب موقعي</FileButton></div>{error&&<p role="status">{error}</p>}
 {q&&<><iframe title="خريطة المساجد" className="yr-map-embed" src={src} referrerPolicy="strict-origin-when-cross-origin" loading="lazy"/><Caption>الخريطة والنتائج من Google. لو لم تظهر، <TextLink href={'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:q})}>افتح البحث على الخريطة</TextLink>.</Caption></>}
 </section>;
}
