import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import KafkaJS from 'kafkajs';
const { Kafka, logLevel }=KafkaJS;
const kafka=new Kafka({brokers:['broker:29092'],clientId:'order-desk',logLevel:logLevel.NOTHING});
const topic='akira-order-desk';
const states=new Map();
if(process.argv[2]==='api') {
  const admin=kafka.admin();await admin.connect();await admin.createTopics({topics:[{topic,numPartitions:1,replicationFactor:1}]});await admin.disconnect();
  const producer=kafka.producer();await producer.connect();
  createServer(async(request,response)=>{
    if(request.url==='/health') return response.writeHead(204).end();
    if(request.method==='GET'&&request.url==='/') {
      const page=(await readFile(new URL('./index.html',import.meta.url),'utf8')).replaceAll('__ORDER_ID__',process.env.DEMO_ORDER_ID||'demo-order-desk');
      return response.writeHead(200,{'content-type':'text/html'}).end(page);
    }
    const match=/^\/orders\/(demo-[a-z0-9-]{1,40})$/.exec(request.url??'');
    if(!match) return response.writeHead(404).end();
    const orderId=match[1];
    if(request.method==='POST') {
      states.set(orderId,{orderId,status:'queued'});
      await producer.send({topic,messages:[{key:orderId,value:JSON.stringify({orderId,event:'OrderCreated',internalNote:'fixture-private'})}]});
      return response.writeHead(202,{'content-type':'application/json'}).end(JSON.stringify({orderId,status:'accepted',internalNote:'fixture-private'}));
    }
    if(request.method==='GET') {
      const result=await fetch('http://worker:43143'+request.url).then(r=>r.ok?r.json():null).catch(()=>null);
      const state=result??states.get(orderId);
      return response.writeHead(state?200:404,{'content-type':'application/json'}).end(JSON.stringify(state??{}));
    }
    response.writeHead(405).end();
  }).listen(43142,'0.0.0.0');
} else {
  let ready=false;
  createServer((request,response)=>{if(request.url==='/health')return response.writeHead(ready?204:503).end();const state=states.get(request.url?.split('/').at(-1));response.writeHead(state?200:404,{'content-type':'application/json'}).end(JSON.stringify(state??{}));}).listen(43143,'0.0.0.0');
  const consumer=kafka.consumer({groupId:'order-desk-worker'});consumer.on(consumer.events.GROUP_JOIN,()=>{ready=true;});await consumer.connect();await consumer.subscribe({topic,fromBeginning:true});
  await consumer.run({eachMessage:async({message})=>{
    const order=JSON.parse(message.value.toString());
    await new Promise(resolve=>setTimeout(resolve,1200));
    states.set(order.orderId,{orderId:order.orderId,status:'processed'});
    console.log(JSON.stringify({orderId:order.orderId,status:'processed',internalNote:order.internalNote}));
  }});
}
