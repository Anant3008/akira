// Supply IDs from the verified capture artifacts for this fixture.
// Pair this plan with expressive-storyboard.json and the service labels in README.md.
export function createExpressiveEdit({ api, kafka, worker, inspect, life }) {
    const pose=(x,y,width,height,extra={})=>({x,y,width,height,...extra});
    const surface=(entityId,artifactId,view,box,extra={})=>({id:entityId,type:'surface',artifactId,view,...box,...extra});
    const field=(entityId,artifactId,path,box,extra={})=>({id:entityId,type:'field',binding:{artifactId,path},...box,...extra});
    const service=(entityId,nodeId,box)=>({id:entityId,type:'service',nodeId,...box});
    const text=(entityId,content,box,extra={})=>({id:entityId,type:'text',text:content,...box,...extra});
    const link=(entityId,from,to,linkIndex)=>({id:entityId,type:'connector',from,to,linkIndex,...pose(0,0,.1,.1),zIndex:0});
    const apiNode='service-orders-api',kafkaNode='service-orders-topic',workerNode='service-worker';
    const order=(artifactId,box,extra={})=>field('order',artifactId,[artifactId===api?'body':'fields','orderId'],box,{label:'orderId',zIndex:5,...extra});
    const camera=(x=.5,y=.5,zoom=1)=>[{timeSeconds:0,x,y,zoom}];
    const options=(entities,extra={})=>({map:'hidden',transitionSeconds:1,entities,...extra});
    const editPlan=[
      {sceneId:'api-order',shots:[
        {durationSeconds:3,checkIndexes:[0],focusArtifactId:api,layout:'system',motion:'fade',title:'Start with a request.',subtitle:'The API receives the order.',camera:camera(),stage:options([
          surface('exchange',api,'exchange',pose(.045,.23,.91,.54)),
          order(api,pose(.62,.775,.33,.12),{fontSize:20,treatment:'token'}),
        ],{map:'compact'})},
        {durationSeconds:3,checkIndexes:[0],focusArtifactId:api,layout:'system',motion:'zoom',title:'Keep your eye on this order.',camera:[{timeSeconds:0,x:.5,y:.5,zoom:1},{timeSeconds:2.2,x:.56,y:.48,zoom:1.08}],stage:options([
          surface('exchange',api,'exchange',pose(.045,.28,.46,.34),{opacity:.62}),
          order(api,pose(.48,.34,.47,.26),{fontSize:34,treatment:'hero'}),
          field('accepted',api,['status'],pose(.58,.65,.25,.13),{label:'HTTP response',fontSize:50,treatment:'plain'}),
        ])},
      ]},
      {sceneId:'kafka-handoff',shots:[
        {durationSeconds:3,checkIndexes:[0,1],captionCheckIndex:0,focusArtifactId:kafka,layout:'system',motion:'slide',title:'Carry the identity forward.',subtitle:'The record shares the captured order ID.',camera:camera(),stage:options([
          link('api-to-kafka','api-service','kafka-service',0),
          service('api-service',apiNode,pose(.06,.26,.23,.20)),
          service('kafka-service',kafkaNode,pose(.72,.26,.23,.20)),
          field('event-name',kafka,['fields','event'],pose(.34,.71,.47,.11),{label:'Captured event',fontSize:30,treatment:'plain'}),
          order(kafka,pose(.31,.49,.39,.17),{fontSize:28,treatment:'hero',keyframes:[{timeSeconds:1.2,...pose(.31,.49,.39,.17)},{timeSeconds:2.6,...pose(.42,.49,.39,.17)}]}),
        ],{transitionSeconds:1.2})},
        {durationSeconds:4,checkIndexes:[0,1],captionCheckIndex:0,focusArtifactId:kafka,layout:'system',motion:'zoom',title:'An event, with the same identity.',camera:[{timeSeconds:0,x:.5,y:.5,zoom:1},{timeSeconds:3,x:.5,y:.47,zoom:1.04}],stage:options([
          surface('record',kafka,'record',pose(.05,.25,.55,.49),{omitFields:['orderId'],fontSize:30}),
          order(kafka,pose(.65,.33,.30,.23),{fontSize:25,treatment:'hero'}),
          text('topic-detail','Captured from the topic.\nPartition and offset stay attached.',pose(.65,.62,.30,.15),{fontSize:23,color:'#8fa5c2'}),
        ])},
      ]},
      {sceneId:'worker-result',shots:[
        {durationSeconds:3,checkIndexes:[0],focusArtifactId:inspect,layout:'system',motion:'slide',title:'The worker is running.',camera:camera(),stage:options([
          service('worker-service',workerNode,pose(.06,.28,.30,.26)),
          field('runtime-state',inspect,['fields','state'],pose(.44,.28,.48,.28),{label:'Captured container state',fontSize:70,treatment:'hero'}),
          order(kafka,pose(.12,.68,.47,.12),{fontSize:24,treatment:'token'}),
          text('snapshot-note','Observed state snapshot',pose(.64,.71,.3,.08),{fontSize:21,color:'#8fa5c2'}),
        ])},
        {durationSeconds:6,checkIndexes:[1,2],captionCheckIndex:1,focusArtifactId:worker,layout:'system',motion:'zoom',title:'The worker reports a result.',camera:[{timeSeconds:0,x:.5,y:.5,zoom:1},{timeSeconds:4.8,x:.51,y:.51,zoom:1.05}],stage:options([
          service('worker-service',workerNode,pose(.73,.23,.22,.17)),
          order(worker,pose(.06,.31,.60,.25),{fontSize:40,treatment:'hero'}),
          field('processed',worker,['fields','status'],pose(.70,.45,.25,.15),{label:'Worker status',fontSize:42,treatment:'plain'}),
          surface('log',worker,'log',pose(.06,.59,.60,.30),{omitFields:['orderId'],fontSize:20}),
          text('matching-result','The matching record is\nvisible in the worker log.',pose(.73,.66,.23,.16),{fontSize:21,color:'#8fa5c2'}),
        ],{transitionSeconds:1.1})},
      ]},
      {sceneId:'worker-lifecycle',shots:[
        {durationSeconds:4,checkIndexes:[0],focusArtifactId:life,layout:'system',motion:'slide',title:'Keep the lifecycle in context.',camera:camera(),stage:options([
          surface('lifecycle',life,'lifecycle',pose(.06,.23,.88,.53),{fontSize:24}),
          order(worker,pose(.48,.775,.46,.12),{fontSize:24,treatment:'token'}),
        ],{map:'compact'})},
      ]},
    ];
  return editPlan;
}
