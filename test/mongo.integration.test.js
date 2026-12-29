import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {MongoStore} from '../server/store.js';
import {report} from '../server/domain.js';
test('optional live MongoDB integration: isolated sessions, concurrent updates, persistence across adapters', {skip:!process.env.TEST_MONGODB_URI},async()=>{
 const client=new MongoClient(process.env.TEST_MONGODB_URI,{serverSelectionTimeoutMS:5000});await client.connect();
 const db=client.db('aquaroute_test_'+randomUUID().replaceAll('-',''));
 try{const c=db.collection('workshops'),a=new MongoStore(c),b=new MongoStore(c);await a.init();const t=await a.create(),other=await b.create();
 await Promise.all([a.mutate(t,s=>report(s,{site:'W01',type:'No supply',households:235,requestId:randomUUID()})),b.mutate(t,s=>report(s,{site:'W01',type:'No supply',households:250,requestId:randomUUID()}))]);
 assert.equal((await b.read(t)).incidents[0].reportCount,3);assert.equal((await b.read(t)).incidents[0].households,250);assert.equal((await b.read(other)).incidents[0].households,124);
 }finally{await db.dropDatabase();await client.close();}
});
