// PGlite-backed browser fixture for the real local A-mart HTTP routes.
// Every instance starts an in-memory database and is reachable only on loopback.
const {spawn}=require('node:child_process');
const {createServer}=require('node:net');
const path=require('node:path');
async function startPreops(){
 const reserve=createServer();
 await new Promise((resolve,reject)=>{reserve.once('error',reject);reserve.listen(0,'127.0.0.1',resolve);});
 const port=reserve.address().port;
 await new Promise(resolve=>reserve.close(resolve));
 const projectRoot=path.resolve(__dirname,'..');
 const child=spawn(process.execPath,['scripts/preops-server.mjs'],{cwd:projectRoot,env:{...process.env,PREOPS_HOST:'127.0.0.1',PREOPS_PORT:String(port)},stdio:['ignore','pipe','pipe']});
 const close=()=>child.kill();
 process.once('exit',close);
 try{
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('preops server timeout')),30000);
   child.stdout.on('data',d=>{if(String(d).includes('preops server')){clearTimeout(timer);resolve();}});
   child.stderr.on('data',d=>process.stderr.write(d));
   child.once('error',e=>{clearTimeout(timer);reject(e);});
   child.once('exit',c=>{clearTimeout(timer);reject(new Error('preops server exited '+c));});
  });
 }catch(error){close();throw error;}
 return {url:'http://127.0.0.1:'+port,close};
}
module.exports={startPreops};
