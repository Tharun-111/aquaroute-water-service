import { randomUUID, createHash } from 'node:crypto';
export const sites = [{id:'W01',name:'Lakeview - North tank',zone:'North'},{id:'W02',name:'Lakeview - School junction',zone:'North'},{id:'W03',name:'Parkside - East pump',zone:'East'},{id:'W04',name:'Parkside - Market standpipe',zone:'East'},{id:'W05',name:'Meadow - South tank',zone:'South'},{id:'W06',name:'Meadow - Clinic junction',zone:'South'}];
export const types = ['No supply','Low pressure','Pipe leak','Pump fault','Water quality concern'];
export const crews = ['Crew A','Crew B','Crew C'];
export const statuses = ['Reported','Assigned','In progress','Resolved','Reopened'];
export const transitions = {'Reported':['Assigned'],'Assigned':['In progress'],'In progress':['Resolved'],'Resolved':['Reopened'],'Reopened':['Assigned']};
const urgency = {'No supply':25,'Low pressure':10,'Pipe leak':18,'Pump fault':20,'Water quality concern':30};
export class DomainError extends Error { constructor(message,status=400){super(message);this.status=status;} }
const requireValue=(ok,message)=>{if(!ok)throw new DomainError(message);};
const uuid=/^[a-f0-9-]{36}$/i;
export const revisionOf=i=>i.revision??createHash('sha256').update(JSON.stringify(i)).digest('hex');
const historyLimit=256;
const event=(state,now,label)=>({state,at:now,label});
export function initial(now = new Date().toISOString()) {
  const old=(h)=>new Date(Date.parse(now)-h*3600000).toISOString();
  const seed=(id,site,type,households,h,status,crew=null)=>({id,revision:randomUUID(),site,type,households,reportCount:1,status,crew,createdAt:old(h),updatedAt:old(h),resolvedAt:status==='Resolved'?old(h-1):null,history:[event('Reported',old(h),'Initial sample report'),...(status==='Reported'?[]:[event('Assigned',old(h),'Assigned to '+crew),...(status==='Assigned'?[]:[event('In progress',old(h),'Repair started'),...(status==='Resolved'?[event('Resolved',old(h-1),'Sample repair completed')]:[])])]) ]});
  return {incidents:[seed('DEMO-101','W01','No supply',124,8,'Reported'),seed('DEMO-102','W03','Pump fault',56,5,'Assigned','Crew A'),seed('DEMO-103','W04','Pipe leak',27,3,'In progress','Crew B'),seed('DEMO-104','W06','Low pressure',18,12,'Resolved','Crew C')],requests:[]};
}
export function score(i,now=Date.now()) {
  if(i.status==='Resolved')return 0;
  const hours=Math.max(0,(now-Date.parse(i.createdAt))/3600000);
  return Math.min(100,urgency[i.type]+Math.min(40, Math.ceil(i.households/5))+Math.min(25,Math.floor(hours*2))+Math.min(5,i.reportCount-1));
}
export function summarize(state,now=Date.now()) {
  const items=state.incidents.map(i=>({...i,revision:revisionOf(i),priority:score(i,now)})).sort((a,b)=>b.priority-a.priority||a.createdAt.localeCompare(b.createdAt));
  const active=items.filter(i=>i.status!=='Resolved');
  return {incidents:items,metrics:{active:active.length,high:active.filter(i=>i.priority>=70).length,householdEstimate:active.reduce((n,i)=>n+i.households,0),resolved:items.length-active.length,byZone:['North','East','South'].map(zone=>({zone,active:active.filter(i=>sites.find(s=>s.id===i.site).zone===zone).length}))}};
}
export function report(state,payload,now=new Date().toISOString()) {
  const {site,type,households,requestId}=payload||{};
  requireValue(sites.some(s=>s.id===site),'Choose a sample service point.');
  requireValue(types.includes(type),'Choose a valid category.');
  requireValue(Number.isInteger(households)&&households>=1&&households<=500,'Households must be a whole number between 1 and 500.');
  requireValue(typeof requestId==='string'&&uuid.test(requestId),'A request identifier is required.');
  const past=state.requests.find(r=>r.requestId===requestId);
  if(past){if(past.site!==site||past.type!==type||past.households!==households)throw new DomainError('Request identifier already used.',409);return {id:past.id,merged:past.merged,replayed:true};}
  requireValue(state.requests.length<200,'Demo report limit reached. Reset this workshop.');
  let i=state.incidents.find(i=>i.site===site&&i.type===type&&i.status!=='Resolved');
  const merged=Boolean(i);
  if(i) {requireValue(i.history.length<historyLimit,'Incident history limit reached. Reset this workshop.');i.revision=randomUUID();i.reportCount++;i.households=Math.max(i.households,households);i.updatedAt=now;i.history.push(event(i.status,now,'Additional report merged; maximum household estimate retained'));}
  else {i={id:randomUUID(),revision:randomUUID(),site,type,households,reportCount:1,status:'Reported',crew:null,createdAt:now,updatedAt:now,resolvedAt:null,history:[event('Reported',now,'New sample report')]};state.incidents.push(i);}
  state.requests.push({requestId,id:i.id,site,type,households,merged});
  return {id:i.id,merged,replayed:false};
}
export function changeStatus(state,id,payload,now=new Date().toISOString()) {
  const i=state.incidents.find(i=>i.id===id);if(!i)throw new DomainError('Incident not found.',404);
  const {status,crew,expectedStatus,expectedRevision}=payload||{};
  if(expectedStatus!==i.status||expectedRevision!==revisionOf(i))throw new DomainError('Incident changed. Refresh before retrying.',409);
  if(!transitions[i.status]?.includes(status))throw new DomainError('Invalid status transition.',409);
  if(status==='Reopened'&&state.incidents.some(other=>other.id!==i.id&&other.site===i.site&&other.type===i.type&&other.status!=='Resolved'))throw new DomainError('A related open incident already exists; use that work order.',409);
  requireValue(i.history.length<historyLimit,'Incident history limit reached. Reset this workshop.');
  if(status==='Assigned'){requireValue(crews.includes(crew),'Choose a sample crew.');i.crew=crew;}
  else if(crew!==undefined)throw new DomainError('Crew changes are allowed only when assigning.');
  i.revision=randomUUID();i.status=status;i.updatedAt=now;i.resolvedAt=status==='Resolved'?now:null;if(status==='Reopened')i.crew=null;
  i.history.push(event(status,now,status==='Assigned'?'Assigned to '+i.crew:status==='Resolved'?'Repair marked resolved in sample workflow':status==='Reopened'?'Reopened for follow-up':'Sample repair started'));
  return i;
}
