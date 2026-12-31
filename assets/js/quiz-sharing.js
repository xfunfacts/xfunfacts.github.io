/* Shared result sharing for Quiz and Daily Quiz Challenge. Loaded on demand. */
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(title,id,primary=false)=>'<button type="button" id="'+id+'" class="ff-btn '+(primary?'ff-btn--primary':'ff-btn--tint')+'">'+esc(title)+'</button>';
async function copy(text){
 // Invoke clipboard immediately from the user's click, before opening another tab.
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true}}catch{}
 try{let t=document.createElement('textarea');t.value=text;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.focus();t.select();let ok=document.execCommand('copy');t.remove();return ok}catch{return false}
}
function shareLinks(text,url){
 const msg=text+' '+url,e=encodeURIComponent;
 return [['X','https://twitter.com/intent/tweet?text='+e(text)+'&url='+e(url)],['Threads','https://www.threads.com/intent/post?text='+e(msg)],['WhatsApp','https://wa.me/?text='+e(msg)],['Telegram','https://t.me/share/url?url='+e(url)+'&text='+e(text)]];
}
function emailLinks(msg,title){const e=encodeURIComponent,s=e(title),b=e(msg);return [['Gmail','https://mail.google.com/mail/?view=cm&fs=1&su='+s+'&body='+b],['Outlook','https://outlook.live.com/mail/0/deeplink/compose?subject='+s+'&body='+b],['Email app','mailto:?subject='+s+'&body='+b]]}
function appleMobileDevice(){
 try{return /iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)}catch{return false}
}
function mobileDevice(){
 try{return !/Windows/i.test(navigator.userAgent||'')&&(/Android/i.test(navigator.userAgent||'')||appleMobileDevice()||navigator.userAgentData?.mobile===true)}catch{return false}
}
function mobileShare(){return mobileDevice()&&typeof navigator.share==='function'}
function shareAnchor(name,url,id=''){
 return '<a class="ff-btn ff-btn--tint" '+(id?'id="'+id+'" ':'')+(url.startsWith('mailto:')?'':'target="_blank" rel="noopener noreferrer" ')+'href="'+esc(url)+'">'+esc(name)+'</a>'
}
function achievementImage(c,right,count,score,badge,title,path){
 if(!c)return;
 const ink='#14193a',cream='#fff8ec',white='#ffffff',yellow='#ffd23f',blue='#2659ec';
 function box(x,y,w,h,r,color){c.fillStyle=color;if(typeof c.roundRect==='function'){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}else c.fillRect(x,y,w,h)}
 c.fillStyle=cream;c.fillRect(0,0,1080,630);
 box(40,43,1004,554,30,ink);box(28,31,1004,554,30,ink);box(34,37,992,542,24,white);
 box(61,64,938,83,18,ink);c.fillStyle=white;c.textAlign='left';c.font='bold 43px "DM Sans",sans-serif';c.fillText(title,91,119,880);
 box(62,175,416,340,18,yellow);
 c.textAlign='center';c.font='106px "Apple Color Emoji","Segoe UI Emoji",sans-serif';c.fillStyle=ink;c.fillText(badge.icon,270,305);
 c.font='bold 46px "DM Sans",sans-serif';c.fillText(badge.name,270,388,370);
 c.font='bold 27px "DM Sans",sans-serif';c.fillText(Math.floor(right/count*100)+'% accuracy',270,445);
 c.fillStyle=ink;c.font='bold 100px "DM Sans",sans-serif';c.fillText(String(score),744,320,470);
 c.font='bold 31px "DM Sans",sans-serif';c.fillText('POINTS / '+count*10,744,367,455);
 box(532,401,420,78,15,blue);c.fillStyle=white;c.font='bold 35px "DM Sans",sans-serif';c.fillText(right+' / '+count+' correct',742,452,390);
 c.fillStyle=ink;c.font='29px "DM Sans",sans-serif';c.fillText('xfunfacts.github.io'+path,530,557,920);
}
export function renderQuizShare(target,{isChallenge=false,right,count,score,label,badge,url,text,title='xFunFacts Quiz',path='/quiz/',onClose}){
 const $=id=>target.querySelector('#'+id);
 const msg=text+' '+url,linkHtml=shareLinks(text,url).map(([name,href])=>shareAnchor(name,href)).join(''),onMobile=mobileDevice(),isMobile=mobileShare(),onIOS=appleMobileDevice();
 const facebook='https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url);
 const emailHtml=emailLinks(msg,title).map(([name,href])=>shareAnchor(name,href)).join('');
 const messenger=onMobile?btn('Messenger','quiz-messenger'):shareAnchor('Messenger','https://www.messenger.com/','quiz-messenger');
 target.innerHTML='<section class="quiz-share-panel"><div class="quiz-section-heading"><h3>'+(isChallenge?'Challenge Friends':'Share Score')+'</h3><button type="button" class="quiz-close" id="quiz-close-share" aria-label="Close sharing">×</button></div><p class="quiz-share-summary">'+esc(label)+' · '+score+' pts · '+right+'/'+count+' correct'+(isChallenge?' · Challenge link ready.':'.')+'</p><div class="quiz-actions quiz-share-primary">'+(isMobile?btn('Share to apps','quiz-native',true):'')+btn('Copy text & link','quiz-copy',!isMobile)+'</div><div class="quiz-share-group"><h4>Social & messaging</h4><div class="quiz-share-grid">'+shareAnchor('Facebook',facebook,'quiz-facebook')+messenger+linkHtml+btn('Email','quiz-email')+'</div><p class="quiz-share-hint">'+(onMobile?(isMobile?'Messenger: choose Messenger in your phone’s share menu. ':'Messenger: copy the message, then open the app. '):'Messenger: choose a chat and paste the copied message. ')+'Facebook: paste the copied score into your post.</p><div id="quiz-email-options" class="quiz-email-options" hidden><p>Choose your email service:</p><div class="quiz-share-grid">'+emailHtml+'</div><p class="quiz-note">If your service opens the inbox, paste the copied message into a new email.</p></div><p id="quiz-share-status" class="quiz-share-status" role="status"></p></div><div class="quiz-share-group"><h4>Achievement image</h4><canvas id="quiz-canvas" class="quiz-share-card" width="1080" height="630" aria-label="Quiz achievement image"></canvas><img id="quiz-png-preview" class="quiz-share-card" width="1080" height="630" alt="Quiz achievement image" hidden><div class="quiz-image-actions">'+btn(onIOS?'Save image':'Download PNG','quiz-image')+'<button type="button" id="quiz-copy-image" class="ff-btn ff-btn--tint" hidden>Copy image</button><button type="button" id="quiz-native-image" class="ff-btn ff-btn--tint" hidden>Share image</button></div><p id="quiz-image-status" class="quiz-share-status" role="status"></p></div><details id="quiz-share-message" class="quiz-message"><summary>View share text & link</summary><textarea id="quiz-share-text" aria-label="Ready-to-share text and link" readonly rows="3">'+esc(msg)+'</textarea></details><p class="quiz-share-hint quiz-share-disclaimer">Scores are not server-verified.</p></section>';
 const canvas=$('quiz-canvas'),c=canvas.getContext('2d');
 achievementImage(c,right,count,score,badge,title,path);
 // Capture the current panel. A stale async callback must never update a later round's UI.
 const statusNode=$('quiz-share-status'),status=v=>{if(statusNode)statusNode.textContent=v},imageStatusNode=$('quiz-image-status'),imageStatus=v=>{if(imageStatusNode)imageStatusNode.textContent=v},messageDetails=$('quiz-share-message');
 const revealMessage=()=>{if(messageDetails)messageDetails.open=true};
 const copyMsg=async()=>{const ok=await copy(msg);if(!ok)revealMessage();status(ok?'Copied. Paste into your preferred app.':'Select and copy the prepared text from View share text & link.');return ok};
 $('quiz-copy').onclick=copyMsg;
 $('quiz-close-share').onclick=()=>{target.replaceChildren();onClose?.()};
 $('quiz-share-text').onclick=()=>$('quiz-share-text').select();
 $('quiz-facebook').onclick=()=>{copy(text).then(ok=>{if(!ok)revealMessage();status(ok?'Score copied. Paste it into your Facebook post. The link is attached.':'Facebook opens with the link. Copy the prepared text and paste it into your post.')})};
 $('quiz-email').onclick=()=>{const e=$('quiz-email-options');e.hidden=!e.hidden};
 const imageButton=$('quiz-native-image'),copyImageButton=$('quiz-copy-image'),saveButton=$('quiz-image'),preview=$('quiz-png-preview');
 const filename=path==='/daily-challenge/'?'xfunfacts-daily-challenge.png':'xfunfacts-quiz-score.png';let file=null,blob=null,pngData='';
 // Prepare everything before the tap so the iOS share sheet retains user activation.
 try{
   pngData=canvas.toDataURL('image/png');
   if(!pngData.startsWith('data:image/png;base64,'))throw Error('PNG not available');
   preview.src=pngData;preview.hidden=false;canvas.hidden=true;
   const bytes=Uint8Array.from(atob(pngData.split(',')[1]),c=>c.charCodeAt(0));
   blob=new Blob([bytes],{type:'image/png'});
   try{file=new File([blob],filename,{type:'image/png'})}catch{}
 }catch{}
 const canShareFile=()=>{try{return !!(isMobile&&file&&navigator.canShare?.({files:[file]}))}catch{return false}};
 if(canShareFile())imageButton.hidden=false;
 try{if(blob&&navigator.clipboard?.write&&typeof ClipboardItem==='function')copyImageButton.hidden=false}catch{}
 const downloadPng=()=>{
   let objectUrl=null,a=null;
   try{
     if(!pngData.startsWith('data:image/png;base64,'))throw Error('PNG unavailable');
     if(blob&&typeof URL.createObjectURL==='function')try{objectUrl=URL.createObjectURL(blob)}catch{}
     a=document.createElement('a');a.download=filename;a.href=objectUrl||pngData;
     document.body.append(a);a.click();
     imageStatus(onMobile?'Download requested. Check your browser’s Downloads or Files. You can also touch and hold the image above.':'Download requested. Check your browser’s Downloads.');
   }catch{imageStatus(onMobile?'Touch and hold the image above to save it, or use Share image.':'Image download unavailable. Try Copy image.')}
   finally{if(a)a.remove();if(objectUrl)setTimeout(()=>URL.revokeObjectURL(objectUrl),60000)}
 };
 const manualSave=()=>{if(!pngData.startsWith('data:image/png;base64,')){imageStatus('Image unavailable. Open Share Score again to regenerate it.');return}imageStatus('Touch and hold the image above, then choose Save Image or Save to Photos.')};
 saveButton.onclick=async()=>{
   if(!onIOS){downloadPng();return}
   if(!canShareFile()){manualSave();return}
   try{
     // Share only the PNG file: including score text or a URL can hide Save Image.
     imageStatus('Choose Save Image or Save to Files in the menu.');
     await navigator.share({files:[file]});
     imageStatus('Returned from the save menu. If you saved the image, look in Photos or Files.');
   }catch(e){if(e.name==='AbortError'){imageStatus('Save canceled. Tap Save image to try again.')}else manualSave()}
 };
 copyImageButton.onclick=async()=>{try{if(!blob)throw Error();await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);imageStatus('Image copied. Paste into a message or post that accepts images.')}catch{imageStatus('Copy image is not supported here. Use '+(onIOS?'Save image.':'Download PNG.'))}};
 const messengerFallback=async()=>{const ok=await copy(msg);if(!ok)revealMessage();status(ok?'Message copied. Open the Messenger app, choose a chat and paste it.':'Open Messenger manually and paste the text from View share text & link.')};
 const native=async(withImage=false,messengerOnly=false)=>{const report=withImage?imageStatus:status;try{
   if(!isMobile){status('Use the social links or download the image on desktop.');return}
   // Supply both text and a recognized URL so mobile sharing extensions can
   // accept the link. The OS chooses the available apps and what each receives.
   const payload={title,text,url};
   if(withImage){if(!canShareFile()){report('Image sharing is unavailable. Use '+(onIOS?'Save image.':'Download PNG.'));return}payload.files=[file]}
   await navigator.share(payload);report('Returned from the share menu. You can share again.')
 }catch(e){if(e.name!=='AbortError'){if(messengerOnly)await messengerFallback();else report(withImage?'Image sharing was unavailable. Use '+(onIOS?'Save image.':'Download PNG.'):'Sharing unavailable. Use Copy text & link or the social buttons.')}}};
 $('quiz-messenger').onclick=()=>{if(onMobile)return isMobile?native(false,true):messengerFallback();return copy(msg).then(ok=>{if(!ok)revealMessage();status(ok?'Message copied. In Messenger choose a chat and paste it.':'Copy the prepared text and paste it into Messenger.')})};
 if(isMobile)$('quiz-native').onclick=()=>native(false);imageButton.onclick=()=>native(true);
}
