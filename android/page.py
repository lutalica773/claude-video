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
def panel(name,title,body): return f'<div class="panel ed" id=p-{name}><button class=done>Končano</button><h3>{title}</h3>{body}</div>\n'
opts=lambda o:''.join(f'<option value="{v}">{t}</option>' for v,t in o)
panels=(panel('speed','Hitrost odseka','<select id=speed class=wide>'+opts([(v,v+'×') for v in ['0.25','0.5','0.75','1','1.25','1.5','2','3']])+'</select>')
+panel('volume','Glasnost odseka','<input type=range id=vol min=0 max=200><p class=hint>0 utiša odsek. Nad 100 % se sliši šele v izvozu.</p>')
+panel('text','Besedilo','<input type=text id=ttext maxlength=120 class=wide placeholder="Vpiši besedilo"><label>Velikost <input type=range id=tsize min=4 max=22></label><label>Barva <select id=tcolor>'+opts([('#ffffff','Bela'),('#ffe14a','Rumena'),('#ff3b30','Rdeča'),('#35d0ff','Modra'),('#46e06a','Zelena')])+'</select> Slog <select id=tstyle>'+opts([('outline','Obroba'),('box','Okvir'),('plain','Navadno')])+'</select></label><label><input type=checkbox id=tanim>Poskoči ob prikazu</label><button id=wholething>Prikaži čez cel video</button><p class=hint>Besedilo premakneš s prstom po videu, trajanje pa na časovnici.</p>')
+panel('sticker','Nalepke','<div class=chips>'+''.join(f'<button data-sticker="{k}">{t}</button>' for k,t in [('KILL','KILL'),('HEADSHOT','HEADSHOT'),('DOUBLE KILL','DOUBLE KILL'),('ACE','ACE'),('CLUTCH','CLUTCH'),('GG','GG'),('arrow','Puščica'),('circle','Krog'),('cross','Merek')])+'</div><label>Svoja slika ali logotip <input type=file id=imgf accept="image/*"></label>')
+panel('audio','Glasba','<label>Izberi pesem <input type=file id=mf accept="audio/*"></label><label>Glasnost glasbe <input type=range id=mvol min=0 max=150></label><label>Pesem začni pri (s) <input type=number id=mstart min=0 step=1></label><label><input type=checkbox id=duck>Utišaj glasbo ob killu</label><label><input type=checkbox id=mfade>Izzven na koncu</label><label>Dolžina pred killom <select id=beats><option value=4>kratko (4 udarci)<option value=6 selected>srednje (6)<option value=8>dolgo (8)</select></label><div class=chips><button id=sync>Uskladi reze na ritem</button><button id=nomusic>Odstrani glasbo</button></div>')
+panel('kill','Kili','<p class=hint>1. Postavi črto na trenutek, ko je viden napis ali ikona za kill. 2. Označi primer. 3. Išči po vseh posnetkih.</p><div class=chips><button id=pick>Označi primer</button><button id=find>Išči</button><button id=forget>Izbriši primere</button></div><div id=examples></div><label>Pred killom <select id=pre><option>3<option selected>5<option>8<option>12</select> s &nbsp; po njem <select id=post><option>2<option selected>3<option>5<option>8</select> s</label><label>Občutljivost <select id=sens>'+opts([('0.7','Strogo'),('0.55','Normalno'),('0.4','Ohlapno')]).replace('value="0.55"','value="0.55" selected')+'</select></label>')
+panel('fx','Učinki','<label>Prehod med odseki <select id=trans>'+opts([('none','Brez'),('fade','Zatemnitev'),('flash','Blisk'),('zoom','Povečava'),('slide','Zdrs')])+'</select></label><label><input type=checkbox id=zoom>Zoom ob killu</label><label><input type=checkbox id=slow>Počasni posnetek ob killu</label><label><input type=checkbox id=shake>Tresenje ob killu</label><label><input type=checkbox id=ramp>Hitrostna rampa (hitro, nato počasi ob killu)</label><label><input type=checkbox id=freeze>Zamrzni sliko ob killu</label><label><input type=checkbox id=flash>Blisk ob killu</label><label>Zvok ob killu <select id=sfx>'+opts([('none','Brez'),('hit','Zadetek'),('boom','Bas udarec'),('ding','Ding')])+'</select></label>')
+panel('look','Filtri','<select id=look class=wide>'+opts([('none','Original'),('vivid','Živahno'),('warm','Toplo'),('cold','Hladno'),('dark','Temno'),('bw','Črno-belo')])+'</select><label>Svetlost <input type=range id=bright min=60 max=150></label><label>Nasičenost <input type=range id=sat min=0 max=200></label><label>Kontrast <input type=range id=sharp min=60 max=160></label>')
+panel('format','Format','<select id=format class=wide>'+opts([('orig','Original'),('v_blur','9:16 z zamegljenim ozadjem'),('v_crop','9:16 obrezano'),('h','16:9'),('s','1:1')])+'</select><label>Položaj 9:16 izreza (levo–desno) <input type=range id=panx min=0 max=100></label><p class=hint>Povečaj kill feed ali kamero in jo prikaži zgoraj ali spodaj.</p><div class=chips><button id=inset>Obkroži del</button><button id=noinset>Odstrani</button><select id=insetPos><option value=top>Zgoraj<option value=bottom>Spodaj</select></div>')
+panel('export','Izvoz','<label>Kakovost <select id=res><option value=720>720p<option value=1080 selected>1080p</select> &nbsp; Slike na sekundo <select id=fps><option selected>30<option>60</select></label><label><input type=checkbox id=each>Vsak odsek kot svoj video</label><button id=start class=wide>Zavrti reel</button>'))
navs=('<nav class=ed id=nav-main>'+f'<label class=navfile>{svg("add")}Dodaj<input type=file id=more accept="video/*" multiple hidden></label>'
 +tool('montage','auto','Montaža')+tool('edit','edit','Uredi')+tool('split','split','Razreži')+'<hr>'+tab('kill','kill','Kili')+tool('mark','mark','Trenutek')+tool('keep','keep','Obdrži')+tool('auto','auto','Samodejno')+'<hr>'
 +tool('addtext','text','Besedilo')+tab('sticker','sticker','Nalepke')+tab('audio','audio','Glasba')+tab('fx','fx','Učinki')+tab('look','look','Filtri')+tab('format','format','Format')+'</nav>\n'
 '<nav class=ed id=nav-clip hidden>'+tool('back','back','Nazaj')+'<hr>'+tool('split2','split','Razreži')+tool('del','del','Izbriši')+tool('dup','dup','Podvoji')+tab('speed','speed','Hitrost')+tab('volume','volume','Glasnost')+tool('left','left','Prej')+tool('right','right','Kasneje')+'</nav>\n'
 '<nav class=ed id=nav-text hidden>'+tool('back2','back','Nazaj')+'<hr>'+tool('tedit','text','Uredi')+tool('tdup','dup','Podvoji')+tool('tdel','del','Izbriši')+'</nav>\n')
style+='#bar #zin,#bar #zout{font-size:24px;line-height:1;padding:4px 10px}\nnav .navfile{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:66px;font-size:11px;padding:8px 4px;text-transform:uppercase;letter-spacing:.04em}'
home=re.sub(r'različica \d+','različica 15',home)
page=('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,user-scalable=no"><title>KillReel</title>\n<style>'+style+'</style>\n'
'<header class=ed><button id=close aria-label="Zapri">'+svg('back')+'</button><button id=go>Izvozi</button></header>\n'+home+
'<p id=status></p>\n<div id=stage class=ed><canvas id=view></canvas></div><div id=pool></div>\n'
'<div id=bar class=ed><span id=time></span><button id=play aria-label="Predvajaj"></button><span><button id=zout aria-label="Pomanjšaj">−</button><button id=zin aria-label="Povečaj">+</button><button id=undo aria-label="Razveljavi"><svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/></svg></button><button id=redo aria-label="Ponovi"><svg viewBox="0 0 24 24"><path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0-6 6"/></svg></button></span></div>\n'
'<div id=tlwrap class=ed><div id=tl><div id=track></div></div><div id=cursor></div></div>\n'+panels+navs+
'<div id=box><p class=hint>S prstom obkroži del slike.</p><canvas id=shot></canvas><button id=boxclose>Prekliči</button></div><div id=boxmark></div>\n'
'<div id=over><div id=prog></div><div id=meter><div id=fill></div></div><div id=eta></div><p>Aplikacijo pusti odprto.</p><button id=cancel>Prekliči</button></div>\n<script src=app.js></script>\n')
open('assets/index.html','w').write(page)
