(() => {
  'use strict';
  const $=s=>document.querySelector(s), journey=$('.journey'), film=$('#film'), canvas=$('#cinema'), nav=$('#nav');
  const opening=$('.opening'), studio=$('.studio'), closing=$('.closing'), hero=$('.hero-copy'), foot=$('.hero-foot');
  const mobile=matchMedia('(max-width: 700px)'), reduced=matchMedia('(prefers-reduced-motion: reduce)'), fine=matchMedia('(pointer:fine)');
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)), smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
  const set=(el,k,v)=>el.style.setProperty(k,String(v));
  let gl,program,uniform={},textures=[],loaded=false,webgl=false,raf=0,gen=0,px=0,py=0,tx=0,ty=0,openImage,closeImage;
  const vertex='attribute vec2 aPosition;varying vec2 vUv;void main(){vUv=vec2((aPosition.x+1.0)*0.5,(1.0-aPosition.y)*0.5);gl_Position=vec4(aPosition,0.0,1.0);}';
  // Both views use the original, unmodified photographs. Travel, exposure and contrast
  // are generated in real time, with no synthetic city geometry or additional artwork.
  const fragment=`precision mediump float;
  varying vec2 vUv;
  uniform sampler2D uOpen;uniform sampler2D uEnd;
  uniform vec2 uViewport;uniform vec2 uOpenSize;uniform vec2 uEndSize;uniform vec2 uPointer;
  uniform float uTravel;uniform float uDusk;uniform float uMatte;uniform float uClose;uniform float uMobile;
  vec2 fit(vec2 size){float a=uViewport.x/uViewport.y,b=size.x/size.y;return vec2(min(1.,a/b),min(1.,b/a));}
  vec2 camera(vec2 f,vec2 target,float zoom,vec2 pointer){
    vec2 halfFit=f/(2.*zoom);
    vec2 center=clamp(target,halfFit,1.-halfFit);
    vec2 uv=center+(vUv-.5)*f/zoom;
    float foreground=smoothstep(.51,.93,uv.x)*.65+smoothstep(.7,.99,uv.y)*.2;
    float edge=smoothstep(0.,.04,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
    return clamp(uv+pointer*(.2+foreground)*.009*edge,vec2(.001),vec2(.999));
  }
  vec3 nightGrade(vec3 c,vec2 uv,float phone){
    float luma=dot(c,vec3(.2126,.7152,.0722));
    // The sign alone keeps its warm emission; the city and sky fall into a cool dusk.
    float zone=smoothstep(.61,.78,uv.x)*smoothstep(mix(.27,.57,phone),mix(.39,.63,phone),uv.y)*(1.-smoothstep(mix(.61,.73,phone),mix(.70,.81,phone),uv.y));
    float warm=smoothstep(.04,.4,c.r-c.b);
    float neon=zone*warm*smoothstep(.32,.80,luma);
    vec3 base=c*vec3(.23,.25,.31);
    return clamp(mix(base,c*vec3(1.0,.86,.66),neon*.93),0.,1.);
  }
  void main(){
    float cropY=mix(1.,.86,uMobile);
    vec2 f=fit(vec2(uOpenSize.x,uOpenSize.y*cropY));
    vec2 openingCenter=vec2(1.-f.x*.5,.5);
    vec2 target=mix(vec2(.83,.44),vec2(.79,.71),uMobile);
    float zoom=1.+uTravel*mix(.52,.70,uMobile);
    vec2 uv=camera(f,mix(openingCenter,target,uTravel),zoom,uPointer*(1.-uTravel*.8));uv.y*=cropY;
    vec3 day=texture2D(uOpen,uv).rgb;
    vec3 c=mix(day,nightGrade(day,uv,uMobile),uDusk);
    c*=1.-uDusk*(1.-smoothstep(.05,.72,vUv.x))*.24;
    // Different final framing for portrait: fill the frame with the sign without cutting off the lettering.
    vec2 fEnd=fit(uEndSize);
    float endZoom=mix(1.52+uClose*.20,1.025+uClose*.035,uMobile);
    vec2 endCenter=mix(vec2(.76,.454),vec2(.83,.48),uMobile);
    vec2 endUV=camera(fEnd,endCenter,endZoom,vec2(0.));
    vec3 end=nightGrade(texture2D(uEnd,endUV).rgb,endUV,0.);
    // Deliberate exposure falloff protects the invitation, not decorative effects.
    float left=1.-smoothstep(.10,.67,vUv.x);
    float top=1.-smoothstep(.16,.40,vUv.y);
    float contactShade=mix(left,top,uMobile);
    end=mix(end,vec3(.082,.075,.063),contactShade*.87);
    end=mix(end,vec3(.082,.075,.063),smoothstep(.79,1.,vUv.y)*.86);
    c=mix(c,end,smoothstep(.05,.35,uClose));
    c=mix(c,vec3(.08235,.07451,.06275),uMatte);
    gl_FragColor=vec4(c,1.);
  }`;
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  function init(){
    if(reduced.matches||webgl)return;
    try{
      gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power',preserveDrawingBuffer:false});
      if(!gl)return;
      program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const a=gl.getAttribLocation(program,'aPosition');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
      textures=[gl.createTexture(),gl.createTexture()];
      textures.forEach((tex,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);});
      for(const name of ['uOpen','uEnd','uViewport','uOpenSize','uEndSize','uPointer','uTravel','uDusk','uMatte','uClose','uMobile'])uniform[name]=gl.getUniformLocation(program,name);
      gl.uniform1i(uniform.uOpen,0);gl.uniform1i(uniform.uEnd,1);webgl=true;load();
    }catch(err){webgl=false;canvas.classList.remove('ready');console.warn('Austinish: photographic fallback enabled.');}
  }
  function getImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src;});}
  async function load(){
    if(!webgl)return;const version=++gen;loaded=false;canvas.classList.remove('ready');
    try{
      const end=getImage('assets/hero-desktop.webp');
      const [a,b]=await Promise.all([mobile.matches?getImage('assets/hero-mobile.webp'):end,end]);
      if(version!==gen||!webgl)return;
      openImage=a;closeImage=b;
      [a,b].forEach((im,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);});
      loaded=true;queue();
    }catch{loaded=false;canvas.classList.remove('ready');}
  }
  function render(travel,dusk,matte,end){
    if(!webgl||!loaded||reduced.matches)return;
    const dpr=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(1,Math.round(film.clientWidth*dpr)),h=Math.max(1,Math.round(film.clientHeight*dpr));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
    gl.useProgram(program);gl.uniform2f(uniform.uViewport,w,h);gl.uniform2f(uniform.uOpenSize,openImage.naturalWidth,openImage.naturalHeight);gl.uniform2f(uniform.uEndSize,closeImage.naturalWidth,closeImage.naturalHeight);gl.uniform2f(uniform.uPointer,px,py);
    gl.uniform1f(uniform.uTravel,travel);gl.uniform1f(uniform.uDusk,dusk);gl.uniform1f(uniform.uMatte,matte);gl.uniform1f(uniform.uClose,end);gl.uniform1f(uniform.uMobile,mobile.matches?1:0);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);canvas.classList.add('ready');
  }
  function frame(){
    raf=0;
    const h=Math.max(1,film.clientHeight), op=opening.getBoundingClientRect(), st=studio.getBoundingClientRect(), en=closing.getBoundingClientRect();
    if(reduced.matches){nav.classList.toggle('dark-nav',op.bottom<=80);hero.inert=false;foot.inert=false;return;}
    const y=-op.top/h, enter=1-st.top/h, end=clamp(1-en.top/h);
    const travel=smooth(.04,.80,y),dusk=smooth(.12,.88,y);
    const bodyFade=smooth(.48,1.14,y), reopen=smooth(.26,.91,end),matte=bodyFade*(1-reopen);
    const copy=1-smooth(.08,.58,y), line1=smooth(.21,.71,enter),line2=smooth(.30,.78,enter),detail=smooth(.50,.88,enter),contact=smooth(.25,.82,end);
    set(opening,'--heroOpacity',copy.toFixed(3));set(opening,'--heroY',(-smooth(.03,.60,y)*34)+'px');
    set(studio,'--line1Y',((1-line1)*98)+'%');set(studio,'--line1Opacity',line1.toFixed(3));set(studio,'--line2Y',((1-line2)*98)+'%');set(studio,'--line2Opacity',line2.toFixed(3));
    set(studio,'--detailOpacity',detail.toFixed(3));set(studio,'--detailY',((1-detail)*20)+'px');set(closing,'--endOpacity',contact.toFixed(3));set(closing,'--endY',((1-contact)*23)+'px');
    set(film,'--fallbackZoom',1+travel*.58);set(film,'--fallbackLight',1-dusk*.67);set(film,'--fallbackSat',1-dusk*.15);set(film,'--matte',matte.toFixed(3));set(film,'--closeFilm',smooth(.05,.35,end));
    nav.classList.toggle('dark-nav',y>.19);
    hero.inert=copy<.08;foot.inert=copy<.08;
    px+=(tx-px)*.14;py+=(ty-py)*.14;
    if(!document.hidden)render(travel,dusk,matte,end);
    if(!document.hidden&&y<.4&&(Math.abs(tx-px)>.0006||Math.abs(ty-py)>.0006))queue();
  }
  function queue(){if(!raf)raf=requestAnimationFrame(frame);}
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue,{passive:true});
  addEventListener('pointermove',e=>{if(!fine.matches||reduced.matches||scrollY>innerHeight*.5)return;tx=e.clientX/innerWidth-.5;ty=e.clientY/innerHeight-.5;queue();},{passive:true});
  document.addEventListener('pointerleave',()=>{tx=ty=0;queue();});
  document.addEventListener('visibilitychange',queue);
  mobile.addEventListener('change',()=>{if(webgl)load();queue();});
  reduced.addEventListener('change',()=>{if(reduced.matches){canvas.classList.remove('ready');hero.inert=false;foot.inert=false;}else if(!webgl){init();}queue();});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();webgl=false;loaded=false;canvas.classList.remove('ready');});
  canvas.addEventListener('webglcontextrestored',()=>{init();queue();});
  journey.classList.add('enhanced');init();queue();
})();
