/* Original procedural audio. Music and effects have independent buses. */
'use strict';
window.PPAudio=(()=>{
  let ctx=null,master=null,musicBus=null,sfxBus=null,duckBus=null,musicTimer=null,musicStarting=false,musicStep=0,hardMode=false,unlocked=false,introActive=false;
  const introVoices=new Set(),musicVoices=new Set();
  let nextMusicTime=null,musicGeneration=0;
  const musicLookahead=.6,musicPollMs=50;
  let settings={sound:true,music:true,muteAll:false,soundVolume:100,musicVolume:100};
  // Original “Paradox Adventure” melody, bass and harmony from the approved preview.
  const midi=[76,79,81,79,76,74,72,0,74,76,79,81,84,81,79,0,69,72,76,79,76,72,74,0,76,79,81,79,76,74,72,0,72,0,76,79,81,79,76,0,74,77,81,84,81,77,74,0,76,79,81,84,86,84,81,79,77,79,76,74,72,74,72,0];
  const bassMidi=[48,48,55,55,45,45,53,55,45,45,53,53,48,48,43,43];
  const harmonyMidi=[60,64,67,64,57,60,65,67,57,60,65,60,60,64,55,59];
  const trackIds=Object.freeze(['adventure','groove','breakbeat','focus']);
  const randomTrack=trackIds[Math.floor(Math.random()*trackIds.length)];
  let activeTrack=randomTrack;

  // Four-bar original phrases. Each array step is a sixteenth note.
  const newTracks={
    groove:{
      bpm:94,hardBpm:118, lead:'pulse',
      bass:[[38,0,38,41,45,0,43,45],[36,0,36,40,43,0,46,43],[34,0,34,38,41,0,45,41],[33,0,33,37,40,0,43,45]],
      melody:[
        [0,0,69,0,72,0,0,67,0,0,65,67,0,74,0,0],
        [0,0,67,70,0,0,64,0,0,65,0,64,0,60,0,0],
        [0,0,65,0,69,0,72,0,0,0,65,67,0,62,0,0],
        [0,0,64,0,67,69,0,0,73,0,0,69,0,0,0,0]
      ],
      chords:[[53,57,60],[52,55,58],[53,57,62],[55,57,61]]
    },
    breakbeat:{
      bpm:174,hardBpm:194,lead:'square',
      bass:[[41,41,0,53,44,0,41,39],[40,0,40,52,47,0,40,44],[37,37,0,49,44,0,37,39],[39,0,39,51,46,39,0,40]],
      melody:[
        [77,0,0,80,0,0,84,0,82,0,0,75,0,77,73,0],
        [76,0,83,0,0,80,0,76,0,0,0,71,0,0,72,0],
        [73,0,0,77,0,0,80,0,85,0,0,84,0,80,77,0],
        [75,0,0,82,0,0,79,78,0,0,74,0,0,0,0,0]
      ],
      chords:[[53,56,60],[52,56,59],[49,53,56],[51,55,58]]
    },
    focus:{
      bpm:76,hardBpm:95,lead:'sine',
      bass:[[45,0,0,0,52,0,0,0],[41,0,0,0,48,0,0,0],[48,0,0,0,55,0,0,0],[43,0,0,0,50,0,0,0]],
      melody:[
        [69,0,0,0,72,0,0,76,0,0,74,0,72,0,0,0],
        [65,0,0,0,69,0,0,72,0,0,76,0,74,0,0,0],
        [67,0,0,0,72,0,0,74,0,0,76,0,79,0,0,0],
        [74,0,0,0,71,0,0,67,0,0,69,0,0,0,0,0]
      ],
      chords:[[57,60,64],[53,57,60],[55,60,64],[55,59,62]]
    }
  };
  const frequency=n=>440*2**((n-69)/12);
  let pulseWave=null,noiseBuffer=null;
  function volume(value){const n=Math.max(0,Math.min(100,Number(value)))/100;return Number.isFinite(n)?n*n:1}
  function applyMix(){if(!ctx)return;musicBus.gain.value=settings.music&&!settings.muteAll?volume(settings.musicVolume):0;sfxBus.gain.value=settings.sound&&!settings.muteAll?volume(settings.soundVolume):0}
  function initAudio(){
    if(ctx)return;const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
    ctx=new C();master=ctx.createGain();musicBus=ctx.createGain();sfxBus=ctx.createGain();duckBus=ctx.createGain();
    master.gain.value=.22;duckBus.gain.value=1;musicBus.connect(duckBus);duckBus.connect(master);sfxBus.connect(master);master.connect(ctx.destination);applyMix();
  }
  function tone(freq,duration=.09,kind='sine',level=.12,bus=sfxBus){
    if(!ctx||ctx.state!=='running'||document.hidden)return;
    const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type=kind;o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(Math.max(.0001,level),t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(bus);o.start(t);o.stop(t+duration+.02);
  }
  // Use a quarter-duty pulse and a short noise hit like the approved audition.
  function musicTone(freq,duration,kind,level,duty=.5,when=ctx.currentTime){
    if(!ctx||ctx.state!=='running'||document.hidden)return;
    const t=when,o=ctx.createOscillator(),g=ctx.createGain();
    if(kind==='pulse'&&duty===.25&&ctx.createPeriodicWave&&o.setPeriodicWave){
      if(!pulseWave){const real=new Float32Array(33),imag=new Float32Array(33);for(let n=1;n<33;n++){real[n]=2*Math.sin(2*Math.PI*n*duty)/(Math.PI*n);imag[n]=2*(1-Math.cos(2*Math.PI*n*duty))/(Math.PI*n)}pulseWave=ctx.createPeriodicWave(real,imag)}
      o.setPeriodicWave(pulseWave);
    }else o.type=kind==='pulse'?'square':kind;
    o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(level,t+.008);
    g.gain.exponentialRampToValueAtTime(Math.max(.0001,level*Math.exp(-2.7*Math.max(.009,duration-.035))),t+Math.max(.009,duration-.035));
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(musicBus);trackMusicVoice(o,g);o.start(t);o.stop(t+duration+.02);
  }
  function musicNoise(when,level=.011){
    if(!ctx||ctx.state!=='running'||document.hidden)return;
    if(!ctx.createBuffer||!ctx.createBufferSource){musicTone(2200,.018,'square',.008,.5,when);return}
    if(!noiseBuffer){noiseBuffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.035),ctx.sampleRate);let seed=4815;const samples=noiseBuffer.getChannelData(0);for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=seed/2147483648-1}}
    const t=when,source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=noiseBuffer;gain.gain.setValueAtTime(level,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.035);source.connect(gain);gain.connect(musicBus);trackMusicVoice(source,gain);source.start(t);source.stop(t+.035);
  }
  function duck(){
    const t=ctx.currentTime,g=duckBus.gain;g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);g.linearRampToValueAtTime(.3,t+.05);g.setValueAtTime(.3,t+.5);g.linearRampToValueAtTime(1,t+1.1);
  }
  function sound(name,progress=0){
    if(!unlocked||!settings.sound||settings.muteAll||document.hidden)return;initAudio();if(!ctx)return;
    ctx.resume().then(()=>{
      if(!settings.sound||settings.muteAll||document.hidden)return;
      if(name==='tap')tone(480,.06,'sine',.08);
      else if(name==='move'){tone(620,.1,'triangle',.12);setTimeout(()=>tone(840,.08,'sine',.07),65)}
      else if(name==='match'){const notes=[523,587,659,698,784,880],i=Math.max(0,Math.min(notes.length-1,Math.floor(Number(progress)||1)-1)),note=notes[i];tone(note,.16,'triangle',.1);tone(note*2,.11,'sine',.025)}
      else if(name==='win'){duck();[523,659,784,1046].forEach((n,i)=>setTimeout(()=>tone(n,.25,'triangle',.15),i*100))}
      else if(name==='error')tone(190,.16,'sawtooth',.045);
    }).catch(()=>{});
  }
  // Original oscillator-only ident cues; no samples, recordings, or external assets.
  const introNotes={
    logo_power_on:[[180,420,.28,'sine',.10],[540,820,.18,'sine',.025]],
    rex_settle:[[150,92,.16,'triangle',.065]],
    wordmark_pet_es:[[523,590,.12,'sine',.055]],
    wordmark_paradox:[[659,740,.14,'sine',.055]],
    wordmark_games:[[784,880,.18,'triangle',.045]],
    final_pulse:[[440,660,.30,'sine',.055],[660,990,.24,'sine',.025]]
  };
  function beginIntro(){
    introActive=true;stopMusic();
    if(!settings.sound||settings.muteAll||document.hidden)return;
    initAudio();if(!ctx)return;
    // Autoplay may be blocked; never queue late cues after a subsequent gesture.
    try{const resumed=ctx.resume();resumed?.catch(()=>{})}catch(_){}
  }
  function introCue(name){
    if(!introActive||!ctx||ctx.state!=='running'||!settings.sound||settings.muteAll||document.hidden)return;
    for(const [from,to,duration,kind,level] of introNotes[name]||[]){
      const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();
      o.type=kind;o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(to,t+duration);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(level,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
      o.connect(g);g.connect(sfxBus);introVoices.add(o);o.onended=()=>{introVoices.delete(o);o.disconnect();g.disconnect()};o.start(t);o.stop(t+duration+.02);
    }
  }
  function endIntro(){
    if(!introActive)return;introActive=false;
    for(const o of introVoices){try{o.stop()}catch(_){}}introVoices.clear();
    if(unlocked&&settings.music&&!settings.muteAll)startMusic();
  }
  function trackMusicVoice(source,gain){
    musicVoices.add(source);source.onended=()=>{musicVoices.delete(source);source.disconnect?.();gain.disconnect?.()};
  }
  function scheduleAdventure(step,duration,at){
    const note=midi[step];
    if(note)musicTone(frequency(note),duration*.82,'pulse',.05,.25,at);
    if(step%2===0)musicTone(frequency(bassMidi[Math.floor(step/4)]),duration*1.55,'triangle',.06,.5,at);
    if(step%4===1)musicTone(frequency(harmonyMidi[Math.floor(step/4)]),duration*.48,'pulse',.014,.5,at);
    if(step%4===0)musicTone(90,.075,'triangle',.03,.5,at);
    if(step%4===2)musicNoise(at);
  }
  function scheduleNewTrack(id,step,duration,at){
    const track=newTracks[id],bar=Math.floor(step/16),beat=step%16;
    const note=track.melody[bar][beat],bass=beat%2===0?track.bass[bar][beat/2]:0;
    if(id==='groove'&&beat%2===1)at+=duration*.16;
    if(note)musicTone(frequency(note),duration*(id==='focus'?3.1:1.1),track.lead,id==='focus'?.058:.045,.25,at);
    if(bass)musicTone(frequency(bass),duration*(id==='focus'?6:1.65),'triangle',.065,.5,at);
    if(id==='focus'){
      if(beat===0)for(const pitch of track.chords[bar])musicTone(frequency(pitch),duration*14,'triangle',.013,.5,at);
      if(note)musicTone(frequency(note+12),duration*3.5,'sine',.012,.5,at+duration*1.5);
    }else if(id==='groove'){
      if(beat===2||beat===10)for(const pitch of track.chords[bar])musicTone(frequency(pitch),duration*1.8,'pulse',.009,.25,at);
      if([0,7,8,14].includes(beat))musicTone(57,.11,'sine',.085,.5,at);
      if(beat===4||beat===12)musicNoise(at,.041);
      if(beat%2===0)musicNoise(at,.01);
    }else{
      if([0,7,10].includes(beat))musicTone(62,.105,'sine',.11,.5,at);
      if(beat===4||beat===12){musicNoise(at,.09);musicTone(162,.064,'triangle',.035,.5,at)}
      else if([2,6,9,14,15].includes(beat))musicNoise(at,.024);
      if(beat===0||beat===8)for(const pitch of track.chords[bar])musicTone(frequency(pitch),duration*1.6,'pulse',.012,.25,at);
    }
  }
  function scheduleMusic(){
    if(!ctx||ctx.state!=='running'||document.hidden||!settings.music||settings.muteAll||introActive)return;
    const classic=activeTrack==='adventure';
    const track=newTracks[activeTrack];
    const duration=classic?60/(hardMode?178:132)/2:60/(hardMode?track.hardBpm:track.bpm)/4;
    const now=ctx.currentTime;
    if(nextMusicTime===null)nextMusicTime=now+.025;
    // A long interruption cannot be recovered by replaying old notes in a burst.
    if(nextMusicTime<now){const missed=Math.ceil((now-nextMusicTime)/duration);musicStep+=missed;nextMusicTime+=missed*duration}
    while(nextMusicTime<now+musicLookahead){
      const step=musicStep%64;
      if(classic)scheduleAdventure(step,duration,nextMusicTime);
      else scheduleNewTrack(activeTrack,step,duration,nextMusicTime);
      musicStep++;nextMusicTime+=duration;
    }
  }
  function startMusic(){
    if(introActive||!unlocked||!settings.music||settings.muteAll||musicTimer||musicStarting||document.hidden)return;
    initAudio();if(!ctx)return;musicStarting=true;const generation=++musicGeneration;
    ctx.resume().then(()=>{if(generation!==musicGeneration)return;musicStarting=false;if(introActive||!settings.music||settings.muteAll||document.hidden||musicTimer)return;
      nextMusicTime=null;musicTimer=setInterval(scheduleMusic,musicPollMs);
    }).catch(()=>{if(generation===musicGeneration)musicStarting=false});
  }
  function stopMusic(){
    musicGeneration++;musicStarting=false;if(musicTimer){clearInterval(musicTimer);musicTimer=null}nextMusicTime=null;
    for(const voice of musicVoices){try{voice.stop()}catch(_){}}musicVoices.clear();
  }
  function setMusicMode(hard){
    if(hard===hardMode)return;
    hardMode=hard;
    if(musicTimer){stopMusic();startMusic()}
  }
  function update(preferences){
    settings={...settings,...preferences};
    const next=trackIds.includes(settings.musicTrack)?settings.musicTrack:randomTrack;
    if(next!==activeTrack){stopMusic();activeTrack=next;musicStep=0}
    applyMix();
    if(settings.music&&!settings.muteAll)startMusic();
    else stopMusic();
  }
  function unlockAudio(){unlocked=true;initAudio();if(introActive&&ctx){try{ctx.resume()?.catch(()=>{})}catch(_){}}if(settings.music&&!settings.muteAll)startMusic()}
  document.addEventListener('pointerdown',unlockAudio,{once:true});document.addEventListener('keydown',unlockAudio,{once:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMusic();else if(unlocked&&settings.music&&!settings.muteAll)startMusic()});
  return {update,sound,startMusic,stopMusic,setMusicMode,unlock:unlockAudio,beginIntro,introCue,endIntro};
})();
