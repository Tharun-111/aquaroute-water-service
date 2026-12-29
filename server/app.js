import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {sites,types,crews,transitions,initial,summarize,report,changeStatus,DomainError} from './domain.js';
const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
export function createApp(store){
 const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"});next();});
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
 app.use('/api',express.json({limit:'8kb'}));
 const token=req=>req.get('x-workshop-token');
 const limit=new Map();
 app.get('/health',(req,res)=>res.json({ok:true,mode:'synthetic-demo',storage:store.mode}));
 app.post('/api/workshop',async(req,res)=>{const now=Date.now();for(const [k,v] of limit)if(now-v.start>60000)limit.delete(k);const key=req.ip;let v=limit.get(key);if(!v)v={start:now,count:0};if(++v.count>20)throw new DomainError('Too many new sessions. Wait a minute.',429);limit.set(key,v);res.status(201).json({token:await store.create(),expiresIn:3600,mode:store.mode});});
 app.get('/api/config',(req,res)=>res.json({sites,types,crews,transitions,mode:store.mode}));
 app.get('/api/dashboard',async(req,res)=>res.json(summarize(await store.read(token(req)))));
 app.post('/api/reports',async(req,res)=>{const result=await store.mutate(token(req),s=>report(s,req.body));res.status(result.merged||result.replayed?200:201).json(result);});
 app.patch('/api/incidents/:id',async(req,res)=>res.json(await store.mutate(token(req),s=>changeStatus(s,req.params.id,req.body))));
 app.post('/api/reset',async(req,res)=>{await store.mutate(token(req),s=>Object.assign(s,initial()));res.json({ok:true});});
 app.use('/api',(req,res)=>res.status(404).json({error:'Unknown API endpoint.'}));
 app.use(express.static(dist));
 app.get('/',(req,res)=>res.sendFile(path.join(dist,'index.html')));
 app.use((err,req,res,next)=>{if(err instanceof DomainError)return res.status(err.status).json({error:err.message});if(err.type==='entity.too.large')return res.status(413).json({error:'Request too large.'});if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'});console.error('Request failed',err.name);res.status(500).json({error:'Unexpected server error.'});});
 return app;
}
