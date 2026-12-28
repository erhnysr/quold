#version 300 es
// The key and its slot, ray marched once at full quality. render.py turns this into the four pictures the page moves around.
// U.x where the key is, U.y how far the light is on, U.z how high the key floats. M: 0 everything, 1 the slot alone, 2 the key alone with a clear ground.
precision highp float;
uniform vec2 R,J,E;uniform vec3 U;uniform float S;uniform int M;out vec4 O;
const float Ez=6.2;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float rb2(vec2 q,vec2 b,float r){vec2 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float rb3(vec3 q,vec3 b,float r){vec3 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.)-r;}
const vec3 LP=vec3(-2.5,3.3,4.6),VI=vec3(.4784,.3608,1.);
// what the metal sees: a wide lamp up and to the left, a strip lamp on the right, a dark floor line, violet below it
vec3 room(vec3 r,vec3 q){vec2 u=r.xy/(1.12+max(r.z,-.98))+q.xy*.15;float y=u.y+.075*sin(u.x*4.2+1.1)+.018*sin(u.x*11.);
 vec3 c=mix(vec3(.20,.17,.36),vec3(.93,.91,1.05),smoothstep(-.14,.50,y));
 c=mix(c,vec3(.010,.008,.028),smoothstep(-.10,-.215,y));
 c=mix(c,mix(vec3(.17,.10,.80),vec3(.52,.42,1.10),smoothstep(-.55,-.85,y)),smoothstep(-.44,-.56,y));
 vec2 w=u-vec2(-.27,.40);w.x+=w.y*.16;c=mix(c,vec3(3.2)*(.72+.28*smoothstep(-.12,.12,w.y)),smoothstep(.034,-.030,rb2(w,vec2(.185,.120),.050)));
 return mix(c,vec3(2.2,2.15,2.4),smoothstep(.022,-.018,rb2(u-vec2(.56,.10),vec2(.034,.36),.034)));}
float hole(vec2 p){return smin(rb2(p-vec2(-.13,0.),vec2(1.17,.475),.16),rb2(p-vec2(1.10,0.),vec2(.245,.180),.075),.035);}
float wallD(vec3 p){float h=hole(p.xy),lip=.013*exp(-(h-.050)*(h-.050)*620.);return smax(p.z-lip,-smax(h,-(p.z+.30),.07),.05);}
float keyD(vec3 p){if(M==1)return 9.;vec3 q=p-vec3(U.x,0.,U.z),u=q,w=q-vec3(.525,0.,-.015);float up=smoothstep(-.10,.12,q.z);u.z+=.36*dot(q.xy,q.xy)*up;w.z+=(.25*w.x*w.x+1.5*w.y*w.y)*up;
 return smin(rb3(u,vec3(.440,.428,.250),.200),rb3(w,vec3(.235,.150,.165),.085),.085);}
float map(vec3 p){return min(wallD(p),keyD(p));}
float shadow(vec3 o,vec3 d,float k){float res=1.,t=.02,ph=1e9;for(int i=0;i<60;i++){float h=map(o+d*t);if(h<.0003)return 0.;float y=h*h/(2.*ph),e=sqrt(max(h*h-y*y,0.));res=min(res,k*e/max(1e-3,t-y));ph=h;t+=clamp(h*.6,.008,.09);if(t>2.6)break;}res=clamp(res,0.,1.);return res*res*(3.-2.*res);}
float occ(vec3 q,vec3 n){float a=0.,s=1.;for(int i=1;i<=5;i++){float h=.045*float(i);a+=(h-map(q+n*h))*s;s*=.78;}return clamp(1.-1.9*a,0.,1.);}
vec3 nW(vec3 p){vec2 e=vec2(.0016,-.0016);return normalize(e.xyy*wallD(p+e.xyy)+e.yyx*wallD(p+e.yyx)+e.yxy*wallD(p+e.yxy)+e.xxx*wallD(p+e.xxx));}
vec3 nK(vec3 p){vec2 e=vec2(.0035,-.0035);return normalize(e.xyy*keyD(p+e.xyy)+e.yyx*keyD(p+e.yyx)+e.yxy*keyD(p+e.yxy)+e.xxx*keyD(p+e.xxx));}
vec3 skin(vec3 q,vec3 n,vec3 rd,float sh,float ao){float h=hole(q.xy),in_=smoothstep(.026,-.004,h)*smoothstep(-.004,-.030,q.z);
 vec3 a=mix(lin(VI),lin(vec3(.235,.175,.52)),in_),L=normalize(LP-q);float nl=max(dot(n,L),0.),ref=max(L.z,.1);
 vec3 c=a*(vec3(.62,.615,.60)*mix(nl/ref,nl/.775,in_)*mix(vec3(.16,.12,.30),vec3(1.),sh)+vec3(.38,.385,.40)*mix(vec3(.22,.17,.40),vec3(1.),ao));
 float lit=U.y*(.42+.58*exp(-1.0*max(1.25-q.x,0.)));vec3 glow=mix(lin(vec3(.76,.69,1.)),lin(vec3(.97,.955,1.)),smoothstep(.42,.90,lit))*mix(vec3(.74,.66,1.),vec3(1.),ao);
 c+=in_*glow*(.55+1.1*lit)*U.y*(.62+.38*ao)+(1.-in_)*lin(vec3(.72,.62,1.))*exp(-max(h,0.)*7.)*.85*lit*(.4+.6*ao);
 vec3 r=reflect(rd,n);float F=.035+.55*pow(1.-max(dot(n,-rd),0.),4.);c+=in_*F*min(room(r,q),vec3(2.4))*(.35+.65*sh)*smoothstep(.35,.9,n.z)*(1.-.6*U.y);return c;}
void main(){vec2 p=(gl_FragCoord.xy+J-.5*R)/S+(M==2?vec2(U.x,0.):vec2(0.));vec3 ro=vec3(E,Ez),rd=normalize(vec3(p,0.)-ro);float t=(.55-ro.z)/rd.z,a=1.,b=1.;vec3 q;
 for(int i=0;i<110;i++){q=ro+rd*t;a=wallD(q);b=keyD(q);float d=min(a,b);if(d<.0003)break;t+=d*.85;if(t>12.)break;}
 vec3 c;bool metal=b<a;
 if(metal){vec3 n=nK(q);vec2 l=q.xy-vec2(U.x,0.);n=normalize(n+vec3(noise(l*2.6+3.)-.5,noise(l*2.6+7.)-.5,0.)*.075*n.z);vec3 r=reflect(rd,n);c=room(r,q);
  if(r.z<.35){float s=.02;vec3 h=q;bool hit=false;for(int i=0;i<60;i++){h=q+n*.004+r*s;float d=wallD(h);if(d<.0015){hit=true;break;}s+=d*.9;if(s>2.2)break;}
   if(hit){vec3 m=nW(h);float near=clamp(keyD(h+m*.05)*5.,0.,1.);c=skin(h,m,r,.25+.75*near,.25+.75*near)*mix(.42,1.,U.y);}}
  float F=pow(1.-max(dot(n,-rd),0.),5.);c=min(c,vec3(1.35))*mix(vec3(.90,.89,.945),vec3(1.),F);c*=.72+.28*smoothstep(-.02,.22,q.z-U.z+.16);}
 else{vec3 n=nW(q),L=normalize(LP-q);c=skin(q,n,rd,shadow(q+n*.004,L,4.2),occ(q,n));}
 c=clamp(pow(max(c,0.),vec3(1./2.2)),0.,1.);
 if(M==2){O=metal?vec4(c,1.):vec4(0.);return;}
 vec2 b2=.5*R/S;float edge=smoothstep(b2.x,b2.x-.14,abs(p.x))*smoothstep(b2.y,b2.y-.16,abs(p.y));O=vec4(metal?c:mix(VI,c,edge),1.);}
