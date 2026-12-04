const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const {serve}=await import('../tools/serve.mjs'),{lessons}=await import('../web/course.js'),{labs}=await import('../web/lesson-presentation.js'),{server,url}=await serve();
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const labID=process.argv.includes('--lab')?process.argv[process.argv.indexOf('--lab')+1]:null,lab=labs.find(entry=>entry.id===labID);if(labID&&!lab)throw new Error('Unknown lab '+labID);
 let page;
 try{
  const context=await browser.newContext({acceptDownloads:true}),testPage=await context.newPage(),blocked=[],failed=[],errors=[],checks=[];
  page=testPage;await fs.mkdir('test-results',{recursive:true});
  const badge=async(state,filename)=>{const control=page.locator('#runner-open');await control.locator(`[data-badge="${state}"]`).waitFor();assert.equal((await control.innerText()).trim(),'Code runner');assert.equal(await control.getAttribute('aria-describedby'),'runner-state');assert.equal(await page.locator('#runner-state').getAttribute('role'),'status');if(filename)await page.locator('header').screenshot({path:'test-results/header-'+filename+'.png'});};
  await page.addInitScript(()=>{window.bridgeEvents=[];addEventListener('message',event=>{if(event.data?.channel==='foundry-linux'){const {type,id,phase,busy,message}=event.data;bridgeEvents.push({type,id,phase,busy,message});if(bridgeEvents.length>50)bridgeEvents.shift();}});});
  await context.route('**/*',route=>{if(!route.request().url().startsWith(url)){blocked.push(route.request().url());return route.abort();}return route.continue();});
  let expectedFailure=false;context.on('response',response=>{if(response.status()>=400&&!(expectedFailure&&response.status()===503&&response.url().endsWith('/runtime/parts.json')))failed.push([response.status(),response.url()]);});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url+'first-programs/#first-program');await page.waitForFunction(()=>document.querySelector('#source-file').options.length>0);await badge('neutral',process.argv.includes('--runner-only')?'neutral':null);
  if(process.argv.includes('--runner-only')){
   expectedFailure=true;
   const path='**/linux/releases/**/runtime/parts.json';await page.route(path,async route=>{await new Promise(resolve=>setTimeout(resolve,1000));return route.fulfill({status:503,body:'Unavailable'});});
   await page.locator('#run-source').click();await badge('busy','initialising');if(await page.locator('#runner-intro').evaluate(node=>node.open))await page.locator('#runner-intro-dismiss').click();
   await badge('unavailable','failure');
   assert.match(await page.locator('#feedback').textContent(),/retry/i);
   await page.unroute(path);expectedFailure=false;
  }
  async function navigate(id){await page.evaluate(id=>location.hash=id,id);await page.waitForFunction(id=>document.querySelector('#outline a[aria-current]')?.hash==='#'+id,id);}
  async function run(expected,{timeout=300000,error=false}={}){
   await page.locator('#run-source').click();if(await page.locator('#runner-intro').evaluate(node=>node.open))await page.locator('#runner-intro-dismiss').click();await page.waitForFunction(()=>!document.querySelector('#run-source').disabled,null,{timeout});
   const status=await page.locator('#job-status').textContent(),output=await page.locator('#job-output').textContent();
   assert.match(status,error?/failed/:/Finished\. Exit code 0\./,status+'\n'+output);if(expected)assert(output.includes(expected),expected+'\n'+output);
   assert.match(await page.locator('#workspace-status').textContent(),/saved in this browser/);await badge('ready');return output;
  }
  // Every starter runs through the real hidden VM and actual Go compiler.
  for(const lesson of ((process.argv.includes('--runner-only')||process.argv.includes('--persistence-only'))?[]:lessons.filter(entry=>!lab||lab.lessons.includes(entry.id)))){await navigate(lesson.id);const output=await run(lesson.reference);assert(await page.locator('#terminal-region').evaluate(element=>element.inert));checks.push({lesson:lesson.id,status:'passed',output});console.log('PASS real guest starter '+lesson.id);}
  if(process.argv.includes('--examples-only')){assert.deepEqual(blocked,[]);assert.deepEqual(failed,[]);assert.deepEqual(errors,[]);await fs.mkdir('test-results',{recursive:true});await fs.writeFile('test-results/go-starters-'+labID+'.json',JSON.stringify({date:new Date().toISOString(),lab:labID,checks,blocked,failed,errors},null,2));await context.close();return;}
  if(!process.argv.includes('--persistence-only')){await navigate('first-program');const source=await page.locator('#source').inputValue();
  await page.locator('#source').fill(source.replace('Hello, Go!','Hello, saved Go!')+'\n// café 漢字 $(touch /tmp/SHOULD_NOT_EXIST)\n');await page.locator('#source').dispatchEvent('input');await run('Hello, saved Go!');await badge('ready','recovered');assert(await page.locator('#feedback').isHidden(),'resolved runtime failure must not contradict the ready badge');
  if(process.argv.includes('--runner-only')){
   // An unrelated storage warning must not disappear just because the guest runs.
   await page.evaluate(()=>{window.originalFeedbackSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(String(key).includes('notes/'))throw Error('Test storage unavailable');return window.originalFeedbackSet.call(this,key,value);};});
   await page.locator('#prediction').fill('This prediction cannot be stored.');
   const feedback=page.locator('#feedback');assert.match(await feedback.textContent(),/observations are kept in this tab only/);
   await page.evaluate(()=>Storage.prototype.setItem=window.originalFeedbackSet);
   await run('Hello, saved Go!');assert(await feedback.isVisible());assert.match(await feedback.textContent(),/observations are kept in this tab only/);await page.keyboard.press('Escape');
  }
  await page.evaluate(()=>window.savedHubFrame=document.querySelector('#terminal iframe'));await page.locator('#series-home').click();await page.waitForFunction(()=>!document.querySelector('#home-view').hidden);await page.locator('#start-course').click();await page.waitForFunction(()=>document.querySelector('#breadcrumb').textContent==='Print a greeting');assert(await page.evaluate(()=>document.querySelector('#terminal iframe')===window.savedHubFrame));assert.match(await page.locator('#source').inputValue(),/Hello, saved Go!/);assert.match(await page.locator('#job-output').textContent(),/Hello, saved Go!/);console.log('PASS direct hub resume preserves the same live guest, editor draft and result');

  await page.locator('#source').fill('package main\nfunc main() { this is not Go }');await page.locator('#source').dispatchEvent('input');await run('main.go:',{error:true});await badge('ready','compile-error');
  await page.locator('#source').fill('package main\nimport "fmt"\nfunc main(){fmt.Println("loop started");for {}}');await page.locator('#source').dispatchEvent('input');await page.locator('#run-source').click();await page.waitForFunction(()=>document.querySelector('#job-output').textContent.includes('loop started'),null,{timeout:180000});await badge('busy','executing');await page.locator('#series-home').click();await page.waitForFunction(()=>!document.querySelector('#home-view').hidden);await page.locator('#home-outline .lab-open').first().click();await page.locator('#lab-outline h3 a').filter({hasText:'Chapter 2:'}).click();await page.locator('#lab-outline [data-lesson-id="types"]').click();await page.locator('#active-job-note').waitFor();assert.equal(await page.locator('#terminal iframe').count(),1);await page.locator('#active-job-note a').click();await page.waitForFunction(()=>document.querySelector('#breadcrumb').textContent==='Print a greeting');await page.locator('#stop-run').click();await page.waitForFunction(()=>document.querySelector('#job-status').textContent==='Run stopped.',null,{timeout:60000});await badge('ready','cancelled-warm');
  await page.evaluate(()=>document.querySelector('#terminal iframe').contentWindow.postMessage({channel:'foundry-linux',type:'command',command:'if ps -o comm | grep -qx hello; then echo CANCELLED_PROCESS_STILL_RUNNING; else echo CANCELLED_PROCESS_GONE; fi'},location.origin));
  const guest=await page.locator('#terminal iframe').elementHandle().then(element=>element.contentFrame());await guest.waitForFunction(()=>/^CANCELLED_PROCESS_GONE\r?$/m.test(foundryLinux.getTranscript()),null,{timeout:30000});
  await page.locator('#source').fill(source.replace('Hello, Go!','Hello, after stop!'));await page.locator('#source').dispatchEvent('input');await run('Hello, after stop!');console.log('PASS edited source, real compiler error, cancellation and rerun in the same guest');}
  await navigate('unit-tests');const assertion=await page.locator('#source').inputValue();await page.locator('#source').fill(assertion.replace('want := 6','want := 7'));await page.locator('#source').dispatchEvent('input');await run('got 6 want 7',{error:true});assert.match(await page.locator('#job-status').textContent(),/^Go tests failed/);
  await page.locator('#source').fill(assertion);await page.locator('#source').dispatchEvent('input');await run('PASS');
  await navigate('database');await run('7 | Ada | 42');
  await navigate('db-persistence');const capstone=await page.locator('#source').inputValue();await page.locator('#source').fill(capstone.replace('desiredScore := 42','desiredScore := 73'));await page.locator('#source').dispatchEvent('input');await run('saved name Ada score 73');
  await page.locator('#prediction').fill('My database should survive stopping Linux.');await page.locator('#complete').check();
  await page.locator('#runner-tools').evaluate(element=>element.open=true);const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download-saved').click()]);await fs.mkdir('test-results',{recursive:true});await download.saveAs('test-results/go-saved-project.tar.gz');assert((await fs.stat('test-results/go-saved-project.tar.gz')).size>100);
  await page.locator('#runner-open').click();await page.locator('#runner-dialog [data-stop]').click();await page.locator('#confirm-stop').click();await page.waitForFunction(()=>document.querySelector('#runner-state').textContent==='Stopped',null,{timeout:90000});assert.equal(await page.locator('#terminal iframe').count(),0);await badge('neutral','stopped');
  await page.reload();await page.waitForFunction(()=>document.querySelector('#source-file').options.length>0);assert.equal(await page.locator('#prediction').inputValue(),'My database should survive stopping Linux.');assert(await page.locator('#complete').isChecked());await run('reopened before 73',{timeout:360000});assert.match(await page.locator('#job-output').textContent(),/saved name Ada score 73/);await navigate('database');await run('7 | Ada | 42');console.log('PASS committed IndexedDB archive, manual save/stop, full page reload, fresh VM restoration and database reopen');
  // The VM is real; only the parent's idle clock is advanced. No simulated guest
  // output substitutes for tar creation, bridge reads or IndexedDB completion.
  await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+31*60*1000;document.dispatchEvent(new Event('visibilitychange'));});await page.waitForFunction(()=>document.querySelector('#runner-state').textContent==='Stopped',null,{timeout:90000});console.log('PASS automatic idle checkpoint and shutdown');
  assert.deepEqual(blocked,[]);assert.deepEqual(failed,[]);assert.deepEqual(errors,[]);
  await fs.writeFile('test-results/'+(process.argv.includes('--persistence-only')?'go-persistence-browser.json':process.argv.includes('--runner-only')?'go-runner-browser.json':'go-course-browser.json'),JSON.stringify({scope:process.argv.includes('--persistence-only')?'persistence':process.argv.includes('--runner-only')?'runner-and-persistence':'full-course',date:new Date().toISOString(),checks,edited:!process.argv.includes('--persistence-only'),compilerError:!process.argv.includes('--persistence-only'),cancelAndRerun:!process.argv.includes('--persistence-only'),indexedDBRestore:true,idleStop:true,blocked,failed,errors},null,2));
  await context.close();
 }catch(error){if(page){console.error(await page.evaluate(()=>({header:document.querySelector('#runner-state')?.textContent,status:document.querySelector('#job-status')?.textContent,feedback:document.querySelector('#feedback')?.textContent,events:window.bridgeEvents})));await page.screenshot({path:'test-results/guest-failure.png'}).catch(()=>{});}throw error;}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
