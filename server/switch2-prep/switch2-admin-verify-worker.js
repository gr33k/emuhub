'use strict';
const fs=require('node:fs');
const os=require('node:os');
const {createExtractedAdmission}=require('./switch2-extracted-admission');
const {createReferenceStatus}=require('./switch2-reference-status');
(async()=>{
  const [titleId,sourceRoot,managedRoot,bindingFile]=process.argv.slice(2);
  if(!/^[A-F0-9]{16}$/.test(titleId||'')||sourceRoot!=='/roms/switch2'||
     managedRoot!=='/data/switch2/prepared'||bindingFile!==managedRoot+'/reference-bindings.json')
    throw Error('WORKER_ARGS_UNSAFE');
  try{os.setPriority(process.pid,15);}catch{}
  const pressure=fs.readFileSync('/proc/pressure/io','utf8');
  const full=Number(pressure.match(/full avg10=([0-9.]+)/)?.[1]);
  if(!Number.isFinite(full)||full>15)throw Error('IO_PRESSURE_HIGH');
  const extracted=createExtractedAdmission({sourceRoot,managedRoot});
  const references=createReferenceStatus({sourceRoot,managedRoot,bindingFile,extracted});
  const row=references.verify(titleId);
  process.send?.({ok:true,titleId:row.titleId,receiptSha256:row.receiptSha256,
    state:row.state,verifiedAtUtc:row.verifiedAtUtc,adminReady:true,
    clientLaunchReady:false,publicWheelReady:false});
})().catch(error=>{
  process.send?.({ok:false,code:/^[A-Z0-9_]{3,64}$/.test(error?.code||'')?
    error.code:/^[A-Z0-9_]{3,64}$/.test(error?.message||'')?error.message:'VERIFY_FAILED'});
  process.exitCode=1;
});
