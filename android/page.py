import re
old=open('index_v12.html').read()
style=old[old.index('<style>')+7:old.index('</style>')]
# keep the base look and the brand overrides, drop the old timeline rules
style=re.sub(r'#tl[^{}]*\{[^{}]*\}|#head\{[^{}]*\}|#list[^{}]*\{[^{}]*\}|\.in[^{}a-z-]*\{[^{}]*\}|\.in\.sel\{[^{}]*\}|\.out\{[^{}]*\}','',style)
style+='''
[hidden]{display:none!important}
#stage{position:relative}#view{max-width:100%;max-height:100%;touch-action:none}
#pool{position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:.01;pointer-events:none}#pool video{width:2px;height:2px}
#bar{padding:2px 10px}#bar button:disabled{opacity:.3}
#tlwrap{position:relative;flex:none;background:#000;border-block:1px solid var(--line)}
#tl{overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding:6px 0;height:134px;overflow-y:auto}#tl::-webkit-scrollbar{display:none}
#cursor{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--tx);pointer-events:none;z-index:4}
#track{position:relative}.row{position:relative;margin-bottom:4px}
.row.video{display:flex;height:56px}
.clip{position:relative;flex:none;height:56px;box-shadow:inset 0 0 0 1px #000;background:var(--s2)}
.clip .strip{display:flex;height:100%;overflow:hidden}.clip .strip span{flex:1;background:center/cover}
.clip small{position:absolute;left:4px;bottom:2px;font-size:10px;background:#000a;padding:0 3px;pointer-events:none}
.clip u{position:absolute;top:0;width:3px;height:14px;margin-left:-1px;background:var(--ac);pointer-events:none}
.clip.sel,.tblock.sel{outline:2px solid var(--tx);outline-offset:-2px;z-index:2}
.grip{position:absolute;top:0;bottom:0;width:18px;background:var(--tx);touch-action:none;z-index:3}.grip::after{content:"";position:absolute;left:8px;top:35%;bottom:35%;width:2px;background:#000}
.grip.l{left:0}.grip.r{right:0}
.row.texts{height:28px}.tblock{position:absolute;top:0;height:28px;background:#8a2be2;background:#2f5d8a;font-size:12px;padding:5px 8px;overflow:hidden;white-space:nowrap;border-radius:3px}
.tblock .grip{width:14px}.tblock .grip::after{left:6px}
.row.audio{height:20px;background:#1f4d3a;font-size:11px;padding:2px 8px;overflow:hidden;white-space:nowrap}
.panel{max-height:44vh}.done{float:right;background:var(--ac);color:#fff;padding:6px 14px}
.panel h3{margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.08em}
.chips{display:flex;flex-wrap:wrap;gap:6px}.wide{width:100%}
#box{display:none;position:fixed;inset:0;z-index:8;background:#000;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:8px}
#box canvas{max-width:100%;max-height:75vh;touch-action:none}#boxmark{position:fixed;display:none;border:2px solid var(--ac);background:#ff3b3026;pointer-events:none}
#smooth{margin-left:auto;margin-right:8px;text-transform:uppercase;font-size:12px}#smoothbox{display:none;position:fixed;inset:0;z-index:7;background:#000;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:8px}#player{max-width:100%;max-height:82vh}
#news{display:none;position:fixed;inset:0;z-index:9;background:#000b;align-items:flex-end;justify-content:center}
#news .sheet{width:100%;max-width:480px;max-height:86vh;display:flex;flex-direction:column;background:#151518;border-radius:18px 18px 0 0;overflow:hidden;animation:rise .28s cubic-bezier(.2,.8,.2,1)}
@keyframes rise{from{transform:translateY(100%)}to{transform:none}}
#news .shead{padding:22px 20px 16px;background:repeating-linear-gradient(135deg,#ff3b30 0 14px,#f2352b 14px 28px);color:#fff}
#news small{text-transform:uppercase;letter-spacing:.14em;font-size:11px;opacity:.85}#news h2{margin:6px 0 0;font-size:26px;line-height:1.1;text-transform:uppercase}
#news .scroll{overflow:auto;padding:6px 20px 4px}#news ul{list-style:none;margin:0;padding:0}
#news li{display:flex;gap:12px;align-items:flex-start;padding:14px 0;border-bottom:1px solid #ffffff14}
#news li i{flex:none;width:54px;margin-top:2px;text-align:center;font:700 10px/1 sans-serif;font-style:normal;text-transform:uppercase;letter-spacing:.08em;padding:5px 0;border:1px solid;border-radius:3px}
#news i.new{color:#46e06a}#news i.fixed{color:#ffc93c}#news i.better{color:#35d0ff}
#news b{font-size:15px}#news p{margin:3px 0 0;font-size:13px;line-height:1.45;color:#a6a6ad}
#news h4{margin:18px 0 0;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#a6a6ad}
#newsmore{background:none;width:100%;padding:14px;font-size:12px;color:#a6a6ad;text-decoration:underline}
#newsok{margin:8px 20px 20px;background:var(--ac);color:#fff;padding:15px;border-radius:8px;font-weight:700;text-transform:uppercase;letter-spacing:.1em}
#home{padding:0;position:relative;overflow:hidden}
#splash,#hub{flex:1;min-height:0;display:flex;flex-direction:column;position:relative;padding:22px 20px 14px}
#hub{overflow:auto;animation:in .3s ease-out}@keyframes in{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.bigscope{position:absolute;width:520px;height:520px;right:-190px;top:-60px;pointer-events:none;animation:lock .9s cubic-bezier(.2,.8,.2,1);transition:transform .34s cubic-bezier(.5,0,.8,.4),opacity .34s}
@keyframes lock{from{opacity:0;transform:scale(1.5) rotate(-35deg)}to{opacity:1;transform:none}}
#splash.go .bigscope{transform:translate(-190px,120px) scale(2.6) rotate(45deg);opacity:0}
#splash .mark{position:relative;margin-top:auto;margin-bottom:56px;padding-left:2px}
#splash h1{margin:0;font-size:clamp(64px,23vw,92px);line-height:.86;font-weight:900;letter-spacing:-.03em}
#splash p{margin:14px 0 0;color:#99969f;font-size:15px}
#startbtn{position:relative;display:flex;flex:none;align-items:center;justify-content:space-between;height:62px;padding:0 22px;background:var(--tx);color:#0d0d0f;border-radius:4px;font-weight:800;font-size:17px;margin-bottom:12px;transition:transform .12s}
#startbtn b{font-size:24px;transition:transform .2s}#startbtn:active{transform:scale(.97)}#startbtn:active b{transform:translateX(8px)}
#home .foot{margin-top:auto;padding-top:8px;flex:none}#splash .foot{margin-top:22px}
.brand{justify-content:flex-start;padding:0;background:none;border:0;display:flex;flex:none;align-items:center;gap:8px;font-weight:800;font-size:19px}.mini{width:26px;height:26px}
#home #new{display:flex;flex:none;align-items:center;justify-content:center;gap:12px;height:96px;margin-top:22px;border-radius:14px;clip-path:none;background:var(--ac);text-transform:none;letter-spacing:0;font-size:17px;transition:transform .12s}
#new .plus{flex:none;width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;transform-origin:50% 50%;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
#home #new:active{transform:scale(.96)}#new:active .plus{transform:rotate(90deg) scale(1.3)}
.card{position:relative;flex:none;margin-top:14px;background:#1a1a1e;border-radius:14px;overflow:hidden}
.card .pic{height:104px;background:#22262b center/cover}
.card .info{display:flex;align-items:center;justify-content:space-between;padding:12px 14px}
.card small{display:block;color:var(--ac);font-weight:700;letter-spacing:.1em;font-size:11px;margin-bottom:4px}
#hub b{display:block;font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#hub em{display:block;font-style:normal;font-size:12px;color:#77757d;margin-top:2px}
.sec{flex:none;margin:18px 0 8px;font-size:15px}#games{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:10px}
#hub .game{display:flex;align-items:center;gap:10px;min-width:0;background:#1a1a1e;border-radius:14px;padding:12px;text-align:left}
.gicon{flex:none;width:52px;height:52px;border-radius:12px;background:#2a2a31 center/cover;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:17px;color:#99969f}
.game b{font-size:14px}.game .words{overflow:hidden}
#recenth{flex:none;margin:24px 0 2px;font-size:15px}
.row-p{display:flex;gap:12px;align-items:center;padding:10px 0}.row-p .pic{flex:none;width:96px;height:54px;border-radius:6px;background:#22262b center/cover}
.words{flex:1;min-width:0}.drop{flex:none;background:none;color:#77757d;font-size:18px;padding:10px 6px}.drop.sure{color:var(--ac);font-size:12px;font-weight:700}
.card .drop{position:absolute;right:6px;top:6px;background:#000a;border-radius:6px;color:#fff;padding:4px 10px}
#export-row{display:flex;gap:16px}
'''
I={k:v for k,v in re.findall(r'<button (?:id|data-p)=(\w+)><svg viewBox="0 0 24 24">(.*?)</svg>',old)}
I.update({
 'add':'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 9v6M9 12h6"/>',
 'edit':'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.5 20 18M8.5 16.5 20 6"/>',
 'sticker':'<path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6"/>',
 'dup':'<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
 'back':'<path d="M15 5l-7 7 7 7"/>',
 'keep':'<path d="M6 3v18M18 3v18M9 8h6M9 16h6"/>',
 'volume':'<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6"/>'})
svg=lambda k:f'<svg viewBox="0 0 24 24">{I[k]}</svg>'
tool=lambda i,k,t:f'<button id={i}>{svg(k)}{t}</button>'
tab=lambda p,k,t:f'<button data-p={p}>{svg(k)}{t}</button>'
home=old[old.index('<div id=home>'):old.index('<p id=status>')].replace('accept="video/*">','accept="video/*" multiple>')
def panel(name,title,body): return f'<div class="panel ed" id=p-{name}><button class=done>Done</button><h3 id={name}title>{title}</h3>{body}</div>\n'
opts=lambda o:''.join(f'<option value="{v}">{t}</option>' for v,t in o)
panels=(panel('speed','Clip speed','<select id=speed class=wide>'+opts([(v,v+'×') for v in ['0.25','0.5','0.75','1','1.25','1.5','2','3']])+'</select>')
+panel('volume','Clip volume','<input type=range id=vol min=0 max=200><p class=hint>0 mutes the clip. Above 100% is heard only in the export.</p>')
+panel('text','Text','<input type=text id=ttext maxlength=120 class=wide placeholder="Type your text"><label>Size <input type=range id=tsize min=4 max=22></label><label>Colour <select id=tcolor>'+opts([('#ffffff','White'),('#ffe14a','Yellow'),('#ff3b30','Red'),('#35d0ff','Blue'),('#46e06a','Green')])+'</select> Style <select id=tstyle>'+opts([('outline','Outline'),('box','Box'),('plain','Plain')])+'</select></label><label><input type=checkbox id=tanim>Pop in</label><button id=wholething>Show for whole video</button><p class=hint>Drag text on the video; set its length on the timeline.</p>')
+panel('sticker','Stickers','<div class=chips>'+''.join(f'<button data-sticker="{k}">{t}</button>' for k,t in [('KILL','KILL'),('HEADSHOT','HEADSHOT'),('DOUBLE KILL','DOUBLE KILL'),('ACE','ACE'),('CLUTCH','CLUTCH'),('GG','GG'),('arrow','Arrow'),('circle','Circle'),('cross','Crosshair')])+'</div><label>Your image or logo <input type=file id=imgf accept="image/*"></label>')
+panel('audio','Music','<label>Choose a song <input type=file id=mf accept="audio/*"></label><label>Music volume <input type=range id=mvol min=0 max=150></label><label>Start song at (s) <input type=number id=mstart min=0 step=1></label><label><input type=checkbox id=duck>Lower music on kills</label><label><input type=checkbox id=mfade>Fade out at end</label><label>Lead-in before kill <select id=beats><option value=4>short (4 beats)<option value=6 selected>medium (6)<option value=8>long (8)</select></label><div class=chips><button id=sync>Sync cuts to beat</button><button id=nomusic>Remove music</button></div>')
+panel('kill','Kills','<p class=hint>1. Move the playhead to where the kill banner or icon shows. 2. Add an example. 3. Search all videos.</p><div class=chips><button id=pick>Add example</button><button id=find>Search</button><button id=forget>Clear examples</button></div><div id=examples></div><label>Before kill <select id=pre><option>3<option selected>5<option>8<option>12</select> s &nbsp; after <select id=post><option>2<option selected>3<option>5<option>8</select> s</label><label>Sensitivity <select id=sens>'+opts([('0.7','Strict'),('0.55','Normal'),('0.4','Loose')]).replace('value="0.55"','value="0.55" selected')+'</select></label>')
+panel('fx','Effects','<label>Transition <select id=trans>'+opts([('none','None'),('fade','Fade'),('flash','Flash'),('zoom','Zoom'),('slide','Slide')])+'</select></label><label><input type=checkbox id=zoom>Zoom on kill</label><label><input type=checkbox id=slow>Slow motion on kill</label><label><input type=checkbox id=shake>Shake on kill</label><label><input type=checkbox id=ramp>Speed ramp (fast, then slow on kill)</label><label><input type=checkbox id=freeze>Freeze frame on kill</label><label><input type=checkbox id=flash>Flash on kill</label><label>Kill sound <select id=sfx>'+opts([('none','None'),('hit','Hit'),('boom','Bass drop'),('ding','Ding')])+'</select></label>')
+panel('look','Filters','<select id=look class=wide>'+opts([('none','Original'),('vivid','Vivid'),('warm','Warm'),('cold','Cold'),('dark','Dark'),('bw','B&W')])+'</select><label>Brightness <input type=range id=bright min=60 max=150></label><label>Saturation <input type=range id=sat min=0 max=200></label><label>Contrast <input type=range id=sharp min=60 max=160></label>')
+panel('format','Format','<select id=format class=wide>'+opts([('orig','Original'),('v_blur','9:16 blurred background'),('v_crop','9:16 cropped'),('h','16:9'),('s','1:1')])+'</select><label>9:16 crop position (left–right) <input type=range id=panx min=0 max=100></label><p class=hint>Enlarge the kill feed or facecam and show it on top or bottom.</p><div class=chips><button id=inset>Circle area</button><button id=noinset>Remove</button><select id=insetPos><option value=top>Top<option value=bottom>Bottom</select></div>')
+panel('export','Export','<label>Quality <select id=res><option value=720>720p<option value=1080 selected>1080p</select> &nbsp; Frames per second <select id=fps><option selected>30<option>60</select></label><label><input type=checkbox id=each>Each clip as its own video</label><button id=start class=wide>Roll the reel</button>'))
navs=('<nav class=ed id=nav-main>'+f'<label class=navfile>{svg("add")}Add<input type=file id=more accept="video/*" multiple hidden></label>'
 +tool('montage','auto','Montage')+tool('edit','edit','Edit')+tool('split','split','Split')+'<hr>'+tab('kill','kill','Kills')+tool('mark','mark','Mark')+tool('keep','keep','Keep')+tool('auto','auto','Auto')+'<hr>'
 +tool('addtext','text','Text')+tab('sticker','sticker','Stickers')+tab('audio','audio','Music')+tab('fx','fx','Effects')+tab('look','look','Filters')+tab('format','format','Format')+'</nav>\n'
 '<nav class=ed id=nav-clip hidden>'+tool('back','back','Back')+'<hr>'+tool('split2','split','Split')+tool('del','del','Delete')+tool('dup','dup','Copy')+tab('speed','speed','Speed')+tab('volume','volume','Volume')+tool('left','left','Earlier')+tool('right','right','Later')+'</nav>\n'
 '<nav class=ed id=nav-text hidden>'+tool('back2','back','Back')+'<hr>'+tool('tedit','text','Edit')+tool('tdup','dup','Copy')+tool('tdel','del','Delete')+'</nav>\n')
style+='#bar #zin,#bar #zout{font-size:24px;line-height:1;padding:4px 10px}\nnav .navfile{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:66px;font-size:11px;padding:8px 4px;text-transform:uppercase;letter-spacing:.04em}'
home=re.sub(r'version \d+','version 25',home)
home=home.replace('<span>version 25</span>','<span id=ver>version 25</span>')
big='<svg class=bigscope viewBox="0 0 100 100"><g fill="none" stroke="#ff3b30" stroke-width="1.2"><circle cx="50" cy="50" r="34"/><path d="M50 4v30M50 66v30M4 50h30M66 50h30"/></g><circle cx="50" cy="50" r="3" fill="#ff3b30"/></svg>'
mini=big.replace('class=bigscope','class=mini').replace('stroke-width="1.2"','stroke-width="7"')
foot='<div class=foot><span class=ver>version 25</span><button class=upd>Check for updates</button></div>'
home=('<div id=home><section id=splash>'+big+'<div class=mark><h1>KILL<br><em>REEL</em></h1><p>Frag movies, made on your phone.</p></div>'
 '<button id=startbtn><span>Start editing</span><b>→</b></button>'+foot+'</section>'
 '<section id=hub hidden><header class=brand>'+mini+'<span>KillReel</span></header>'
 '<label id=new><svg class=plus viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/></svg><span>New project</span><input type=file id=file accept="video/*" multiple></label>'
 '<h3 class=sec>Your games</h3><div id=games></div><div id=cont></div><h3 id=recenth>Recent</h3><div id=recent></div>'+foot+'</section></div>')
page=('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,user-scalable=no"><title>KillReel</title>\n<style>'+style+'</style>\n'
'<header class=ed><button id=close aria-label="Close">'+svg('back')+'</button><button id=smooth>▶ Smooth preview</button><button id=go>Export</button></header>\n'+home+
'<p id=status></p>\n<div id=stage class=ed><canvas id=view></canvas></div><div id=pool></div>\n'
'<div id=bar class=ed><span id=time></span><button id=play aria-label="Play"></button><span><button id=zout aria-label="Zoom out">−</button><button id=zin aria-label="Zoom in">+</button><button id=undo aria-label="Undo"><svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/></svg></button><button id=redo aria-label="Redo"><svg viewBox="0 0 24 24"><path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0-6 6"/></svg></button></span></div>\n'
'<div id=tlwrap class=ed><div id=tl><div id=track></div></div><div id=cursor></div></div>\n'+panels+navs+
'<div id=smoothbox><video id=player controls playsinline></video><button id=smoothclose>Back to editing</button></div><div id=news><div class=sheet><div class=shead><small id=newsver></small><h2 id=newstitle></h2></div><div class=scroll><div id=newsbody></div><div id=newsold hidden></div><button id=newsmore></button></div><button id=newsok>Let’s go</button></div></div><div id=box><p class=hint>Circle part of the picture with your finger.</p><canvas id=shot></canvas><button id=boxclose>Cancel</button></div><div id=boxmark></div>\n'
'<div id=over><div id=prog></div><div id=meter><div id=fill></div></div><div id=eta></div><p>Keep the app open.</p><button id=cancel>Cancel</button></div>\n<script src=app.js></script>\n')
open('assets/index.html','w').write(page)
