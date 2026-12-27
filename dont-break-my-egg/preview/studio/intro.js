'use strict';
window.PPStudioIntro = (() => {
  let active=null;
  const markers={logo_power_on:.45,ring_energy:.45,rex_settle:1.2,wordmark_pet_es:2,wordmark_paradox:2.1,wordmark_games:2.2,final_pulse:2.75};
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  function createArtwork({portrait,landscape},mount,label,skipLabel){
    if(!portrait||!landscape)throw new TypeError('Both portrait and landscape artwork URLs are required');
    const element=document.createElement('div');element.id='studioSplash';element.className='studio-splash';element.setAttribute('role','status');element.setAttribute('aria-label',label);
    const picture=document.createElement('picture'),source=document.createElement('source'),img=document.createElement('img');
    source.media='(orientation: portrait)';source.srcset=portrait;img.className='studio-splash-art';img.src=landscape;img.alt=label;picture.append(source,img);
    const button=document.createElement('button');button.id='skipSplash';button.className='skip-splash';button.type='button';button.textContent=skipLabel;element.append(picture,button);mount.append(element);return element;
  }
  function cleanup(c){if(active!==c)return;active=null;clearTimeout(c.timer);clearTimeout(c.removal);(c.markerTimers||[]).forEach(clearTimeout);if(c.raf)cancelAnimationFrame(c.raf);c.button?.removeEventListener('click',c.finish);c.element.remove();if(c.background){c.background.inert=c.wasInert;if(!c.wasInert&&c.previousFocus?.isConnected)c.previousFocus.focus()}c.resolve()}
  function dispose(){if(active)cleanup(active)}
  function skip(){active?.finish()}
  function show({orientation='auto',reduceMotion=false,skippable=true,onComplete,onMarker,artwork,mount=document.body,background,label='Pete’s Paradox Games',skipLabel='SKIP INTRO',duration=4,holdDuration=.65,logoScale=1,bounceIntensity=1,purpleGlowIntensity=0,greenPulseIntensity=.08,audioEnabled=false}={}){
    if(active)return active.promise;
    let element=document.getElementById('studioSplash');if(!element&&artwork)element=createArtwork(artwork,mount,label,skipLabel);
    if(!element){onComplete?.();return Promise.resolve()}
    const button=element.querySelector('#skipSplash'),source=element.querySelector('source'),img=element.querySelector('img');
    if(orientation==='landscape'&&source)source.media='not all';if(orientation==='portrait'&&source)source.media='all';if(button)button.hidden=!skippable;
    duration=Math.max(.1,Number(duration)||4);holdDuration=Math.max(0,Math.min(duration-.01,Number(holdDuration)||0));
    let resolve;const promise=new Promise(done=>{resolve=done});const c={element,button,resolve,promise,background,previousFocus:document.activeElement,markerTimers:[]};
    if(background){c.wasInert=background.inert;background.inert=true}
    c.finish=()=>{if(c.finished)return;c.finished=true;clearTimeout(c.timer);c.markerTimers.forEach(clearTimeout);if(c.raf)cancelAnimationFrame(c.raf);button?.removeEventListener('click',c.finish);element.classList.add('hidden-intro');c.removal=setTimeout(()=>cleanup(c),reduceMotion?0:500);onComplete?.()};
    active=c;button?.addEventListener('click',c.finish);if(skippable)button?.focus();
    if(img && typeof document.createElement==='function'){
      const canvas=document.createElement('canvas');canvas.className='studio-splash-canvas';canvas.setAttribute('aria-hidden','true');element.insertBefore(canvas,button);element.classList.add('canvas-intro');
      const ctx=canvas.getContext('2d'),begin=performance.now(),end=duration-holdDuration;
      function draw(now){
        if(!img.complete||!img.naturalWidth){c.raf=requestAnimationFrame(draw);return}
        const w=img.naturalWidth,h=img.naturalHeight;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
        const elapsed=reduceMotion?duration:(now-begin)/1000,t=Math.min(elapsed/end*3.35,3.35);ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
        if(t>=3.35&&logoScale===1){ctx.drawImage(img,0,0,w,h)}else{
          const ox=(w-1920)/2,oy=(h-1080)/2,boxes=[[770,255,1135,590],[675,610,910,695],[920,610,1245,695],[825,720,1095,801]],starts=[.45,2,2.1,2.2],pulse=1+.015*Math.sin(Math.PI*Math.max(0,Math.min(1,(t-2.75)/.6)));
          boxes.forEach(([x1,y1,x2,y2],i)=>{const p=smooth((t-starts[i])/(i===0?.45:.3));if(!p)return;const z=(i===0?.94+.06*p+.025*bounceIntensity*Math.sin(Math.PI*p)*(1-p):1)*pulse*logoScale;const ww=(x2-x1)*z,hh=(y2-y1)*z,dy=i===0?0:(1-p)*13*bounceIntensity-3*bounceIntensity*Math.sin(Math.PI*p)*(1-p),cx=w/2+((x1+x2)/2+ox-w/2)*pulse*logoScale,cy=h/2+((y1+y2)/2+oy-h/2)*pulse*logoScale,life=t>1.2&&t<2?Math.sin(Math.PI*(t-1.2)/.8):0,flash=t>2.75&&t<3.35?Math.sin(Math.PI*(t-2.75)/.6):0;ctx.globalAlpha=p;ctx.filter=i===0?`brightness(${1+greenPulseIntensity*(life+flash)})`:'none';ctx.drawImage(img,x1+ox,y1+oy,x2-x1,y2-y1,cx-ww/2,cy-hh/2+dy,ww,hh);ctx.globalAlpha=1;ctx.filter='none'});
        }if(!c.finished)c.raf=requestAnimationFrame(draw);
      }c.raf=requestAnimationFrame(draw);
    }
    if(audioEnabled&&typeof onMarker==='function'&&!reduceMotion)for(const [name,time] of Object.entries(markers))c.markerTimers.push(setTimeout(()=>onMarker(name),time/3.35*(duration-holdDuration)*1000));
    c.timer=setTimeout(c.finish,reduceMotion?300:duration*1000);return promise;
  }
  return {version:'2.0.0',show,skip,dispose,markers};
})();
